import type { ChronoDiagnostic, ChronoFormatId, ChronoImport } from '@rangefoundry/importers'
import { type SessionRecord, userRecord } from '@rangefoundry/schema'
import { deleteRecords, putRecords, storedRecord } from '@/platform/user-store.ts'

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

const storageKey = 'rangefoundry:session-workspace'

/** Generates a RFC 4122 v4 UUID for a stored session record. */
function newSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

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
  const sourceFile = fileName.slice(0, 260)
  return data.session.strings.map((s, i) => {
    const label = data.stringLabels[i]?.slice(0, 200)
    return {
      ...(label && { label }),
      ...(sourceFile && { sourceFile }),
      shots: s.shots.map((shot) => ({ ...shot })),
    }
  })
}

/** Builds one validated SessionWorkspace from one or more imported chronograph files and any skipped files. */
export function buildSessionWorkspace(
  imports: readonly { fileName: string; data: ChronoImport }[],
  skipped: readonly SkippedFileNote[] = [],
  now = new Date(),
  id = newSessionId(),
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
  const record: SessionRecord = {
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
  }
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
  const record: SessionRecord = {
    ...current.record,
    saved: now.toISOString(),
    data: {
      ...current.record.data,
      strings: nextStrings,
      provenance: {
        kind: 'measured',
        sources: [...prevSources, ...extraSources],
      },
    },
  }
  return {
    record,
    files: nextFiles,
    skipped: [...current.skipped, ...skipped],
  }
}

/** Updates one shot's exclusion state (undefined restores it, true excludes without custom reason, string sets a reason). */
export function setShotExclusion(
  workspace: SessionWorkspace,
  stringIndex: number,
  shotIndex: number,
  excluded: true | string | undefined,
  now = new Date(),
): SessionWorkspace {
  const cleaned = typeof excluded === 'string' ? (excluded.trim() ? excluded.trim() : true) : excluded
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
      saved: now.toISOString(),
      data: { ...workspace.record.data, strings },
    },
  }
}

/** Updates one series's note (empty text clears the note). */
export function setStringNote(
  workspace: SessionWorkspace,
  stringIndex: number,
  note: string,
  now = new Date(),
): SessionWorkspace {
  const trimmed = note.trim()
  const strings = workspace.record.data.strings.map((s, si) => {
    if (si !== stringIndex) return s
    const { note: _prev, ...rest } = s
    return trimmed ? { ...rest, note: trimmed.slice(0, 2000) } : rest
  })
  return {
    ...workspace,
    record: {
      ...workspace.record,
      saved: now.toISOString(),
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
      saved: now.toISOString(),
      data: { ...workspace.record.data, strings },
    },
  }
}

/** Adapts the current workspace back to a ChronoImport snapshot for JSON and CSV export. */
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

/** Persists the workspace synchronously to localStorage and asynchronously into the IndexedDB user store. */
export function saveSessionWorkspace(workspace: SessionWorkspace): void {
  try {
    globalThis.localStorage?.setItem(storageKey, JSON.stringify(workspace))
  } catch {
    // ignore private-mode or quota failures
  }
  void putRecords([workspace.record]).catch(() => undefined)
}

/** Loads the last saved SessionWorkspace, validating the SessionRecord against `@rangefoundry/schema`. */
export async function loadSessionWorkspace(): Promise<SessionWorkspace | undefined> {
  let raw: string | null = null
  try {
    raw = globalThis.localStorage?.getItem(storageKey) ?? null
  } catch {
    return undefined
  }
  if (!raw) return undefined
  try {
    const parsed = JSON.parse(raw) as Partial<SessionWorkspace>
    const localRecord = userRecord.safeParse(parsed.record)
    if (!localRecord.success || localRecord.data.kind !== 'session') return undefined
    let record: SessionRecord = localRecord.data
    try {
      const fromDb = await storedRecord(record.id)
      const dbParsed = userRecord.safeParse(fromDb)
      if (dbParsed.success && dbParsed.data.kind === 'session' && dbParsed.data.saved >= record.saved)
        record = dbParsed.data
    } catch {
      // fall back to validated localStorage copy if IndexedDB is unavailable
    }
    return {
      record,
      files: Array.isArray(parsed.files) ? parsed.files : [],
      skipped: Array.isArray(parsed.skipped) ? parsed.skipped : [],
    }
  } catch {
    return undefined
  }
}

/** Clears the active SessionWorkspace from localStorage and deletes its record from the IndexedDB user store. */
export function clearSessionWorkspace(recordId?: string): void {
  try {
    globalThis.localStorage?.removeItem(storageKey)
  } catch {
    // ignore storage failures
  }
  if (recordId) void deleteRecords([recordId]).catch(() => undefined)
}
