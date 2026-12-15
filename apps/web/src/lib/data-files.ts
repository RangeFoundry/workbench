/** The data file import (read, preview, write) and Export all of the File menu, which loads them on use (`file-menu.tsx`). */
import type { EmbeddedFile, UserRecord, UserRecordKind } from '@rangefoundry/schema'
import { rawPhotoId, type StoreState, storeState, textId, writeImport } from '@/platform/user-store.ts'
import type { Translator } from '../i18n/translate.ts'
import { errorText } from './error-text.ts'
import { type FileNote, parseFiles } from './load-file-formats.ts'
import { type InvalidRecord, planImport, validRecords } from './user-data.ts'
import { droppedPhotos, photoIds } from './user-photos.ts'
import type { Worded } from './wording.ts'

export { exportAllText } from './user-data.ts'

/** Counts of one record kind: in the files, new to the browser, there with the same content, there with other content, held by an invalid browser record. */
export type KindCount = { file: number; added: number; equal: number; changed: number; blocked: number }

/** Data files read and planned against the browser store, nothing written yet. */
export interface ImportPreview {
  /** The records of the files, one per id: the first of an id, later ones with equal content dropped. */
  records: UserRecord[]
  files: EmbeddedFile[]
  /** The `invalid` entries of the files, as written. */
  invalid: unknown[]
  skipped: { name: string; reason: string }[]
  /** Warnings and fields not read of the files read. */
  notes: FileNote[]
  /** Records left out: an earlier file of the import has their id with other content. */
  repeated: UserRecord[]
  kinds: Partial<Record<UserRecordKind, KindCount>>
  /** How many records, valid or not, the browser holds. */
  stored: number
  /** What Replace all deletes: browser records (valid or not) whose id no record or entry of the files has, and photos no record of the files or the page keeps. */
  gone: { records: number; photos: number }
  /** The store as this preview read it: Replace all writes only while it is unchanged, Merge replaces only the browser copies counted as changed, as they were then. */
  seen: { store: StoreState; changed: ReadonlyMap<string, UserRecord> }
}

/** What Import writes: Merge adds the new records and, with `changed`, replaces the browser copies that differ; Replace all leaves the browser holding the files alone. */
export type ImportChoice = { replace: false; changed: boolean } | { replace: true }

/** What Import did: the report, or for a Replace all on a store that changed since its preview, nothing written and a fresh preview to confirm. */
export type ImportOutcome = { report: ImportReport } | { changed: ImportPreview }

/** What an import stored, kept, deleted and left out. */
export type ImportReport = {
  added: number
  equal: number
  replaced: number
  /** Browser records with other content that Merge kept. */
  kept: UserRecord[]
  /** Browser records Replace all deleted. */
  deleted: number
  /** Records written, by kind. */
  taken: Partial<Record<UserRecordKind, number>>
  skipped: { name: string; reason: string }[]
  notes: FileNote[]
  /** Records not stored because an invalid browser record has their id. */
  blocked: UserRecord[]
  repeated: UserRecord[]
  /** The `invalid` entries of the files: stored as invalid records, left out for an id the browser has, or unstorable. */
  invalid: { added: number; kept: number; unstorable: number }
  /** The report's sentences in the language of `tr`; empty where there is nothing to say. */
  said: (tr: Translator) => { summary: string; invalid: string; held: string; kept: string }
}

const names = (rs: UserRecord[]) => rs.map((r) => r.name).join(', ')

function reportSaid(report: ImportReport, { t, tn }: Translator) {
  const { invalid, kept, blocked, repeated } = report
  const held = [
    blocked.length &&
      tn(
        blocked.length,
        '{count} record not imported because an invalid browser record has its id: {names}. Download it raw and delete it under Open, Invalid records, then import again.',
        '{count} records not imported because invalid browser records have their ids: {names}. Download them raw and delete them under Open, Invalid records, then import again.',
        { names: names(blocked) },
      ),
    repeated.length &&
      tn(
        repeated.length,
        '{count} record left out because an earlier file of this import has its id with other content: {names}.',
        '{count} records left out because an earlier file of this import has their ids with other content: {names}.',
        { names: names(repeated) },
      ),
  ]
    .filter(Boolean)
    .join(' ')
  return {
    summary: t(
      '{added} records added, {replaced} replaced, {equal} already in this browser, {deleted} deleted, {skipped} files skipped.',
      {
        added: report.added,
        replaced: report.replaced,
        equal: report.equal,
        deleted: report.deleted,
        skipped: report.skipped.length,
      },
    ),
    invalid:
      invalid.added + invalid.kept + invalid.unstorable > 0
        ? `${[
            tn(invalid.added, '{count} invalid record restored', '{count} invalid records restored'),
            invalid.kept > 0 && t('{count} left out because a browser record has their id', { count: invalid.kept }),
            invalid.unstorable > 0 && t('{count} left out without a text id', { count: invalid.unstorable }),
          ]
            .filter(Boolean)
            .join(', ')}.`
        : '',
    held,
    kept: kept.length
      ? tn(
          kept.length,
          '{count} browser record kept as it was, the file has other content for it: {names}.',
          '{count} browser records kept as they were, the file has other content for them: {names}.',
          { names: names(kept) },
        )
      : '',
  }
}

/** A file to import: its name and its bytes, read when its turn comes (undefined when it is too large). */
export type ImportFile = { name: string; read: () => Promise<Uint8Array | undefined> }

type Stored = ReturnType<typeof validRecords>

/** The browser records, valid or not, that Replace all deletes or swaps for an invalid entry of the files. */
function goneIds({ records: valid, invalid: held }: Stored, records: UserRecord[], invalid: unknown[]) {
  const ids = new Set(records.map((r) => r.id))
  const raw = new Set(invalid.map(textId))
  return [
    ...valid.filter((r) => !ids.has(r.id)),
    ...held.filter((i) => i.id === undefined || (!ids.has(i.id) && !raw.has(i.id))),
  ].length
}

/** The photos Replace all keeps: those the files' records and stored invalid entries point at, and the page's. */
function keptPhotos(records: UserRecord[], invalid: unknown[], page: string[]) {
  const ids = new Set(records.map((r) => r.id))
  // an entry without a text id or with a record's id is not stored, so its photo would dangle
  const stored = invalid.filter((i) => {
    const id = textId(i)
    return id !== undefined && !ids.has(id)
  })
  return [...photoIds(records), ...stored.flatMap((i) => rawPhotoId(i) ?? []), ...page]
}

function kindCounts(records: UserRecord[], plan: ReturnType<typeof planImport>) {
  const kinds: Partial<Record<UserRecordKind, KindCount>> = {}
  const add = (rs: UserRecord[], key: keyof KindCount) => {
    for (const r of rs) {
      const k = (kinds[r.kind] ??= { file: 0, added: 0, equal: 0, changed: 0, blocked: 0 })
      k[key]++
    }
  }
  add(records, 'file')
  add(plan.added, 'added')
  add(plan.equal, 'equal')
  add(
    plan.conflicts.map((c) => c.incoming),
    'changed',
  )
  add(plan.blocked, 'blocked')
  return kinds
}

/** Reads every file and plans its records against the browser store; writes nothing. `keepPhotos` are the photos the page shows, which Replace all keeps. */
export async function readImport(files: ImportFile[], keepPhotos: string[] = []): Promise<ImportPreview> {
  const records: UserRecord[] = []
  const embedded: EmbeddedFile[] = []
  const invalid: unknown[] = []
  const skipped: ImportPreview['skipped'] = []
  const notes: FileNote[] = []
  const repeated: UserRecord[] = []
  for (const f of files) {
    let bytes: Uint8Array | undefined
    try {
      bytes = await f.read()
    } catch (e) {
      skipped.push({ name: f.name, reason: errorText(e) })
      continue
    }
    const read = await parseFiles([{ name: f.name, bytes }])
    // a record of an id an earlier file had: dropped when equal, left out and reported when not
    const plan = planImport(read.records, records)
    records.push(...plan.added)
    repeated.push(...plan.conflicts.map((c) => c.incoming))
    embedded.push(...read.files)
    invalid.push(...read.invalid)
    skipped.push(...read.skipped)
    notes.push(...read.notes)
  }
  return previewOf({ records, files: embedded, invalid, skipped, notes, repeated }, await storeState(), keepPhotos)
}

/** Equal as stored: `Object.is` on every leaf, where JSON would write -0 as 0 and Infinity as null. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  )
}

/** The files `read` planned against the store `state`. */
function previewOf(
  read: Pick<ImportPreview, 'records' | 'files' | 'invalid' | 'skipped' | 'notes' | 'repeated'>,
  state: StoreState,
  keepPhotos: string[],
): ImportPreview {
  const { records, invalid } = read
  const stored = validRecords(state.raw)
  const plan = planImport(records, stored.records, stored.invalid)
  const kept = new Set(keptPhotos(records, invalid, keepPhotos))
  return {
    ...read,
    kinds: kindCounts(records, plan),
    stored: state.raw.length,
    gone: {
      records: goneIds(stored, records, invalid),
      photos: state.photos.filter((p) => !kept.has(p)).length,
    },
    seen: { store: state, changed: new Map(plan.conflicts.map((c) => [c.stored.id, c.stored])) },
  }
}

/** What an import reports to: the store hooks and the references note. */
interface ImportIo {
  onStored?: (() => void) | undefined
  noteStorage: () => void
  /** The note on the records `added` refer to and the browser does not hold. */
  refs: (added: UserRecord[]) => Promise<Worded | undefined>
}

/** Writes `preview` as `choice` says, planned again against the store in the write's transaction, all or none; the report, or the fresh preview when Replace all finds the store changed. `keepPhotos` are the photos the page shows. */
export async function commitImport(
  preview: ImportPreview,
  choice: ImportChoice,
  io: ImportIo,
  keepPhotos: string[] = [],
): Promise<ImportOutcome> {
  const { records, files, invalid, seen } = preview
  const done = await writeImport((state) => {
    // what Replace all deletes is what the user confirmed: another tab's record since the preview asks again
    if (choice.replace && !same(state, seen.store)) return
    const stored = validRecords(state.raw)
    const plan = planImport(records, stored.records, stored.invalid)
    const replaced = choice.replace
      ? plan.conflicts
      : choice.changed
        ? plan.conflicts.filter((c) => same(seen.changed.get(c.stored.id), c.stored))
        : []
    const incoming = replaced.map((c) => c.incoming)
    return {
      stored,
      plan,
      replaced: incoming,
      put: choice.replace ? records : [...plan.added, ...incoming],
      files,
      // an equal record may come to a browser without its photo
      photoOwners: choice.replace ? records : [...plan.added, ...plan.equal, ...incoming],
      invalid,
      dropPhotos: choice.replace
        ? []
        : droppedPhotos(
            replaced.map((c) => c.stored),
            incoming,
          ).filter((p) => !keepPhotos.includes(p)),
      replace: choice.replace ? { keepPhotos: keptPhotos(records, invalid, keepPhotos) } : undefined,
    }
  })
  if (!done) return { changed: previewOf(preview, await storeState(), keepPhotos) }
  const { stored, plan, replaced } = done.written
  const added = choice.replace ? [...plan.added, ...plan.blocked] : plan.added
  const taken: ImportReport['taken'] = {}
  for (const r of [...added, ...replaced]) taken[r.kind] = (taken[r.kind] ?? 0) + 1
  const report: ImportReport = {
    added: added.length,
    equal: plan.equal.length,
    replaced: replaced.length,
    kept: choice.replace ? [] : plan.conflicts.filter((c) => !replaced.includes(c.incoming)).map((c) => c.stored),
    deleted: choice.replace ? goneIds(stored, records, invalid) : 0,
    taken,
    skipped: preview.skipped,
    notes: [...preview.notes],
    // Replace all cleared the invalid browser records that held their ids
    blocked: choice.replace ? [] : plan.blocked,
    repeated: preview.repeated,
    invalid: done.invalid,
    said: (tr) => reportSaid(report, tr),
  }
  io.onStored?.()
  // after Replace all a kept record may name one that went
  const refs = await io.refs(choice.replace ? records : [...added, ...replaced])
  if (refs) report.notes.push({ name: (t) => t('References'), note: (_, i18n) => refs(i18n) })
  io.noteStorage()
  return { report }
}

/** The sentences after an export: the photos left out for the size limit and the invalid records in it. */
export function exportNotes(
  records: UserRecord[],
  invalid: InvalidRecord[],
  left: string[],
  t: Translator['t'],
  tn: Translator['tn'],
) {
  const without = records.flatMap((s) =>
    s.kind === 'targetSheet' && left.includes(s.data.photo ?? '') ? [s.name] : [],
  )
  const photos = without.length
    ? t('Left out for the file size limit: the photos of {names}. Save on a sheet keeps its photo.', {
        names: without.join(', '),
      })
    : ''
  const raw = invalid.length
    ? tn(invalid.length, '{count} invalid record is in it as stored.', '{count} invalid records are in it as stored.')
    : ''
  return [raw, photos].filter(Boolean).join(' ')
}
