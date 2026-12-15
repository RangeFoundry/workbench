import type { ChronoDiagnostic, ChronoFormatId, ChronoImport } from '@rangefoundry/importers'
import { type SessionRecord, userRecord } from '@rangefoundry/schema'
import { deleteRecords, putRecords, storedRecord } from '@/platform/user-store.ts'
import { msg } from '../i18n/translate.ts'
import { WordedError } from './worded-error.ts'

const tooManyStringsMessage = msg('Too many strings: a session holds at most {max} strings.')
const invalidCombinedSessionMessage = msg('The combined session could not be validated.')

/** Metadata kept for each imported file shown on the Session page. */
interface ImportedFileMeta {
  fileName: string
  format: ChronoFormatId
  date?: string | undefined
  device: {
    kind: SessionRecord['data']['device']['kind']
    manufacturerName?: string | undefined
    model?: string | undefined
  }
  muzzleDistance?: { value: number } | undefined
  note?: string | undefined
  velocityUnits: ChronoImport['velocityUnits'][number][]
  warnings: ChronoDiagnostic[]
}

/** A skipped file from a multi-file import with its reader-language error text. */
export interface SkippedFileNote {
  fileName: string
  reason: string
}

/** Active Session page state: one validated user SessionRecord plus file metadata and import notes. */
export interface SessionWorkspace {
  record: SessionRecord
  files: ImportedFileMeta[]
  skipped: SkippedFileNote[]
}

/** Maximum strings permitted by `chronoSession` in `@rangefoundry/schema`. */
export const maxSessionStrings = 500

/** Deterministic v4 UUID for the active Session page record so IndexedDB recovery works even if localStorage fails. */
const sessionWorkspaceRecordId = '00000000-0000-4000-8000-000000005e55'

const storageKey = 'rangefoundry:session-workspace'

function fileMetaOf(fileName: string, data: ChronoImport): ImportedFileMeta {
  const { session } = data
  return {
    fileName,
    format: data.format,
    ...(session.date && { date: session.date }),
    device: {
      kind: session.device.kind,
      ...(session.device.manufacturerName && { manufacturerName: session.device.manufacturerName }),
      ...(session.device.model && { model: session.device.model }),
    },
    ...(session.muzzleDistance && { muzzleDistance: session.muzzleDistance }),
    ...(session.note && { note: session.note }),
    velocityUnits: [...data.velocityUnits],
    warnings: [...data.warnings],
  }
}

function stringsOf(fileName: string, data: ChronoImport): SessionRecord['data']['strings'] {
  const fallbackSource = fileName.slice(0, 260)
  return data.session.strings.map((s, i) => {
    const label = data.stringLabels[i]?.slice(0, 200)
    const sourceFile = (s.sourceFile ?? fallbackSource).slice(0, 260)
    const note = s.note?.slice(0, 2000)
    return {
      ...(label && { label }),
      ...(sourceFile && { sourceFile }),
      ...(s.bulletMass && { bulletMass: { value: s.bulletMass.value } }),
      ...(note && { note }),
      ...(s.conditions && { conditions: s.conditions }),
      shots: s.shots.map((shot) => ({ ...shot })),
    }
  })
}

/** Validates a combined session record against `@rangefoundry/schema` before committing or storing it. */
function validatedRecord(record: SessionRecord): SessionRecord {
  if (record.data.strings.length > maxSessionStrings) {
    throw new WordedError((t) => t(tooManyStringsMessage, { max: maxSessionStrings }))
  }
  const checked = userRecord.safeParse(record)
  if (!checked.success || checked.data.kind !== 'session') {
    throw new WordedError((t) => t(invalidCombinedSessionMessage))
  }
  return checked.data
}

/** Builds one validated SessionWorkspace from one or more imported chronograph files and any skipped files. */
export function buildSessionWorkspace(
  imports: readonly { fileName: string; data: ChronoImport }[],
  skipped: readonly SkippedFileNote[] = [],
  now = new Date(),
  id = sessionWorkspaceRecordId,
): SessionWorkspace {
  const first = imports[0]
  if (!first) throw new Error('buildSessionWorkspace requires at least one imported file')
  const files = imports.map((item) => fileMetaOf(item.fileName, item.data))
  const strings = imports.flatMap((item) => stringsOf(item.fileName, item.data))
  const sources = imports.flatMap((item) =>
    item.data.session.provenance.sources.map((src) => ({ ...src, title: src.title ?? item.fileName })),
  )
  const recordName =
    imports.length === 1 ? first.fileName.slice(0, 200) : `${first.fileName} (+${imports.length - 1})`.slice(0, 200)
  const record = validatedRecord({
    kind: 'session',
    id,
    name: recordName,
    saved: now.toISOString(),
    data: {
      origin: 'user',
      ...(first.data.session.date && { date: first.data.session.date }),
      device: {
        kind: first.data.session.device.kind,
        ...(first.data.session.device.model && { model: first.data.session.device.model }),
      },
      ...(first.data.session.muzzleDistance && { muzzleDistance: first.data.session.muzzleDistance }),
      strings,
      ...(first.data.session.note && { note: first.data.session.note }),
      provenance: {
        kind: 'measured',
        sources: sources.length > 0 ? sources : [{ title: first.fileName }],
      },
    },
  })
  return { record, files, skipped: [...skipped] }
}

/** Appends additional imported files and skipped notes to an existing workspace, keeping prior edits. */
export function appendSessionWorkspace(
  current: SessionWorkspace,
  imports: readonly { fileName: string; data: ChronoImport }[],
  skipped: readonly SkippedFileNote[] = [],
  now = new Date(),
): SessionWorkspace {
  const nextFiles = [...current.files, ...imports.map((item) => fileMetaOf(item.fileName, item.data))]
  const nextStrings = [
    ...current.record.data.strings,
    ...imports.flatMap((item) => stringsOf(item.fileName, item.data)),
  ]
  const extraSources = imports.flatMap((item) =>
    item.data.session.provenance.sources.map((src) => ({ ...src, title: src.title ?? item.fileName })),
  )
  const prevSources = current.record.data.provenance?.sources ?? []
  const record = validatedRecord({
    ...current.record,
    saved: nextSavedIso(current.record.saved, now),
    data: {
      ...current.record.data,
      strings: nextStrings,
      provenance: {
        kind: 'measured',
        sources: [...prevSources, ...extraSources],
      },
    },
  })
  return {
    record,
    files: nextFiles,
    skipped: [...current.skipped, ...skipped],
  }
}

/** Re-parses velocities after a fallback unit change while preserving every series's exclusions, notes and bullet mass. */
export function rereadSessionWorkspace(
  current: SessionWorkspace,
  imports: readonly { fileName: string; data: ChronoImport }[],
  skipped: readonly SkippedFileNote[] = [],
  now = new Date(),
): SessionWorkspace {
  const rebuilt = buildSessionWorkspace(imports, skipped, now, current.record.id)
  const prevStrings = current.record.data.strings
  const mergedStrings = rebuilt.record.data.strings.map((nextStr, si) => {
    const prev = prevStrings[si]
    if (!prev || prev.shots.length !== nextStr.shots.length) return nextStr
    return {
      ...nextStr,
      ...(prev.note !== undefined ? { note: prev.note } : {}),
      ...(prev.bulletMass !== undefined ? { bulletMass: prev.bulletMass } : {}),
      shots: nextStr.shots.map((shot, ni) => {
        const prevShot = prev.shots[ni]
        if (!prevShot) return shot
        const { excluded: _parsedExcluded, ...rest } = shot
        return prevShot.excluded !== undefined ? { ...rest, excluded: prevShot.excluded } : rest
      }),
    }
  })
  return {
    ...rebuilt,
    record: validatedRecord({
      ...rebuilt.record,
      saved: nextSavedIso(current.record.saved, now),
      data: { ...rebuilt.record.data, strings: mergedStrings },
    }),
  }
}

/** Produces a strictly advancing ISO timestamp so rapid in-memory edits within one millisecond stay ordered across localStorage and IndexedDB. */
function nextSavedIso(previous: string, now: Date): string {
  const prevMs = Date.parse(previous)
  const nextMs = Number.isFinite(prevMs) && now.getTime() <= prevMs ? prevMs + 1 : now.getTime()
  return new Date(nextMs).toISOString()
}

/** Updates one shot's exclusion state (undefined restores it, true excludes without custom reason, string sets a reason). */
export function setShotExclusion(
  workspace: SessionWorkspace,
  stringIndex: number,
  shotIndex: number,
  excluded: true | string | undefined,
  now = new Date(),
): SessionWorkspace {
  const cleaned = typeof excluded === 'string' ? (excluded.trim() ? excluded : true) : excluded
  const strings = workspace.record.data.strings.map((s, si) => {
    if (si !== stringIndex) return s
    return {
      ...s,
      shots: s.shots.map((shot, ni) => {
        if (ni !== shotIndex) return shot
        const { excluded: _prev, ...rest } = shot
        return cleaned === undefined ? rest : { ...rest, excluded: cleaned }
      }),
    }
  })
  return {
    ...workspace,
    record: {
      ...workspace.record,
      saved: nextSavedIso(workspace.record.saved, now),
      data: { ...workspace.record.data, strings },
    },
  }
}

/** Updates one series's note; keeps typed spaces while non-empty and clears when blank. */
export function setStringNote(
  workspace: SessionWorkspace,
  stringIndex: number,
  note: string,
  now = new Date(),
): SessionWorkspace {
  const value = note.slice(0, 2000)
  const strings = workspace.record.data.strings.map((s, si) => {
    if (si !== stringIndex) return s
    const { note: _prev, ...rest } = s
    return value.trim() ? { ...rest, note: value } : rest
  })
  return {
    ...workspace,
    record: {
      ...workspace.record,
      saved: nextSavedIso(workspace.record.saved, now),
      data: { ...workspace.record.data, strings },
    },
  }
}

/** Leaves one series out of powder fits, or takes it back in. */
export function setStringLeftOutOfFits(
  workspace: SessionWorkspace,
  stringIndex: number,
  leftOut: boolean,
  now = new Date(),
): SessionWorkspace {
  const strings = workspace.record.data.strings.map((s, si) => {
    if (si !== stringIndex) return s
    const { leftOutOfFits: _prev, ...rest } = s
    return leftOut ? { ...rest, leftOutOfFits: true as const } : rest
  })
  return {
    ...workspace,
    record: {
      ...workspace.record,
      saved: nextSavedIso(workspace.record.saved, now),
      data: { ...workspace.record.data, strings },
    },
  }
}

/** Updates one series's bullet mass in stored units (g); undefined or non-positive clears it. */
export function setStringBulletMass(
  workspace: SessionWorkspace,
  stringIndex: number,
  massGrams: number | undefined,
  now = new Date(),
): SessionWorkspace {
  const valid = massGrams !== undefined && Number.isFinite(massGrams) && massGrams > 0 ? massGrams : undefined
  const strings = workspace.record.data.strings.map((s, si) => {
    if (si !== stringIndex) return s
    const { bulletMass: _prev, ...rest } = s
    return valid === undefined ? rest : { ...rest, bulletMass: { value: Number(valid.toPrecision(12)) } }
  })
  return {
    ...workspace,
    record: {
      ...workspace.record,
      saved: nextSavedIso(workspace.record.saved, now),
      data: { ...workspace.record.data, strings },
    },
  }
}

/** Adapts the current workspace back to a ChronoImport snapshot for JSON and CSV export, keeping edited series fields. */
export function workspaceToChronoImport(workspace: SessionWorkspace): ChronoImport {
  const first = workspace.files[0]
  const warnings = workspace.files.flatMap((f) => f.warnings)
  const velocityUnits = workspace.files.flatMap((f) => f.velocityUnits)
  return {
    format: first?.format ?? 'rangefoundry-json',
    session: {
      ...(workspace.record.data.date && { date: workspace.record.data.date }),
      device: {
        kind: workspace.record.data.device.kind,
        ...(first?.device.manufacturerName && { manufacturerName: first.device.manufacturerName }),
        ...(workspace.record.data.device.model && { model: workspace.record.data.device.model }),
      },
      ...(workspace.record.data.muzzleDistance && { muzzleDistance: workspace.record.data.muzzleDistance }),
      strings: workspace.record.data.strings.map((s) => ({
        shots: s.shots,
        ...(s.note && { note: s.note }),
        ...(s.bulletMass && { bulletMass: s.bulletMass }),
        ...(s.sourceFile && { sourceFile: s.sourceFile }),
      })),
      ...(workspace.record.data.note && { note: workspace.record.data.note }),
      provenance: {
        kind: 'measured',
        sources: [
          {
            ...(workspace.record.data.provenance?.sources[0]?.title && {
              title: workspace.record.data.provenance.sources[0].title,
            }),
          },
        ],
      },
    },
    stringLabels: workspace.record.data.strings.map((s) => s.label),
    missingPaths: [],
    warnings,
    velocityUnits,
  }
}

/** Rebuilds lightweight file badges from a stored SessionRecord when localStorage metadata is absent. */
function filesFromRecord(record: SessionRecord): ImportedFileMeta[] {
  const names = [
    ...new Set(
      record.data.strings
        .map((s) => s.sourceFile)
        .filter((x): x is string => Boolean(x))
        .concat((record.data.provenance?.sources ?? []).map((s) => s.title).filter((x): x is string => Boolean(x))),
    ),
  ]
  const fileList = names.length > 0 ? names : [record.name]
  return fileList.map((fileName) => ({
    fileName,
    format: 'rangefoundry-json',
    ...(record.data.date && { date: record.data.date }),
    device: {
      kind: record.data.device.kind,
      ...(record.data.device.model && { model: record.data.device.model }),
    },
    ...(record.data.muzzleDistance && { muzzleDistance: record.data.muzzleDistance }),
    ...(record.data.note && { note: record.data.note }),
    velocityUnits: [],
    warnings: [],
  }))
}

/** Persists the workspace to localStorage and IndexedDB; resolves true if at least one store succeeded. */
export async function saveSessionWorkspace(workspace: SessionWorkspace): Promise<boolean> {
  let localOk = false
  try {
    globalThis.localStorage?.setItem(storageKey, JSON.stringify(workspace))
    localOk = true
  } catch {
    // localStorage may be full or disabled; fall back to IndexedDB
  }
  let dbOk = false
  try {
    await putRecords([workspace.record])
    dbOk = true
  } catch {
    // IndexedDB unavailable
  }
  return localOk || dbOk
}

function readLocalEnvelope(): Partial<SessionWorkspace> | undefined {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey)
    return raw ? (JSON.parse(raw) as Partial<SessionWorkspace>) : undefined
  } catch {
    return undefined
  }
}

function parseSessionRecord(raw: unknown): SessionRecord | undefined {
  const checked = userRecord.safeParse(raw)
  return checked.success && checked.data.kind === 'session' ? checked.data : undefined
}

async function readDbSessionRecord(id: string): Promise<SessionRecord | undefined> {
  try {
    return parseSessionRecord(await storedRecord(id))
  } catch {
    return undefined
  }
}

/** Loads the last saved SessionWorkspace from localStorage or IndexedDB, validating against `@rangefoundry/schema`. */
export async function loadSessionWorkspace(): Promise<SessionWorkspace | undefined> {
  const parsed = readLocalEnvelope()
  const localRecord = parseSessionRecord(parsed?.record)
  const dbRecord = await readDbSessionRecord(localRecord?.id ?? sessionWorkspaceRecordId)
  if (localRecord) {
    const record = dbRecord && dbRecord.saved >= localRecord.saved ? dbRecord : localRecord
    return {
      record,
      files: Array.isArray(parsed?.files) ? parsed.files : filesFromRecord(record),
      skipped: Array.isArray(parsed?.skipped) ? parsed.skipped : [],
    }
  }
  return dbRecord ? { record: dbRecord, files: filesFromRecord(dbRecord), skipped: [] } : undefined
}

/** Clears the active SessionWorkspace from localStorage and deletes its record from the IndexedDB user store. */
export function clearSessionWorkspace(recordId = sessionWorkspaceRecordId): void {
  try {
    globalThis.localStorage?.removeItem(storageKey)
  } catch {
    // ignore storage failures
  }
  void deleteRecords([recordId]).catch(() => undefined)
}
