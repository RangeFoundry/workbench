/** The load-file formats the File menu opens, and reading files with them. */
import { type EmbeddedFile, type UserRecord, userDataFormat } from '@rangefoundry/schema'
import { english, type LinguiSay, type Say, type Translator } from '../i18n/translate.ts'
import { csrDatabaseFormat } from './csr-database-format.ts'
import { csrLoadFormat } from './csr-load-format.ts'
import { csrRecordsFormat } from './csr-records-format.ts'
import { grtLoadFormat } from './grt-load-format.ts'
import { nth } from './nth.ts'
import { maxFileBytes, type ParsedUserFile, parseUserDataFile, tooLargeMessage } from './user-data.ts'

interface LoadFileFormatBase {
  /** Shown in the open picker and on the Import entry's card. */
  name: string
  /** Media type to file extensions, as the open picker takes them. */
  accept: Record<string, string[]>
  /** A file of many records: Open hands one that holds more than the page's record and what it carries to Import. */
  collection?: true
}

/** Detected and read from the bytes into records that passed `@rangefoundry/schema` at runtime, so the extension plays no part; a new format is its module plus one entry here. */
export type LoadFileFormat =
  | (LoadFileFormatBase & {
      reads: 'bytes'
      /** Runs before any text format, without decoding the file. */
      detect: (bytes: Uint8Array) => boolean
      /** A format with a large reader loads it here, so the File menu's routes do not carry it. */
      parse: (bytes: Uint8Array) => ParsedUserFile | Promise<ParsedUserFile>
    })
  | (LoadFileFormatBase & {
      reads: 'text'
      /** Runs on the file decoded once as UTF-8, after every byte format. */
      detect: (text: string) => boolean
      /** A format with a large reader loads it here, so the File menu's routes do not carry it. */
      parse: (text: string) => ParsedUserFile | Promise<ParsedUserFile>
    })

/** The text of `bytes` as UTF-8, a byte order mark left out, as `File.text()` reads it. */
const utf8 = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

/** The user data file comes first and also reads every file no entry claims, so its reasons name what is wrong. */
export const loadFileFormats: LoadFileFormat[] = [
  {
    name: 'RangeFoundry data',
    accept: { 'application/json': ['.json'] },
    collection: true,
    reads: 'text',
    detect: (text) => /^\s*\{/.test(text) && text.includes(`"${userDataFormat}"`),
    parse: (text) => parseUserDataFile(text),
  },
  grtLoadFormat,
  csrLoadFormat,
  csrRecordsFormat,
  csrDatabaseFormat,
]

/** Byte formats first, then text formats on one shared UTF-8 decode. */
function detectFormat(bytes: Uint8Array, formats: LoadFileFormat[]) {
  if (bytes.byteLength > maxFileBytes) return
  for (const format of formats) if (format.reads === 'bytes' && format.detect(bytes)) return { format }
  let text: string | undefined
  for (const format of formats) {
    if (format.reads !== 'text') continue
    text ??= utf8(bytes)
    if (format.detect(text)) return { format, text }
  }
  return { format: undefined, text }
}

const parseFormat = (format: LoadFileFormat, bytes: Uint8Array, text?: string) =>
  format.reads === 'bytes' ? format.parse(bytes) : format.parse(text ?? utf8(bytes))

/** The first format of `formats` that detects `bytes`, byte formats before text formats; none for a file over `maxFileBytes`. */
export const loadFormatOf = (bytes: Uint8Array, formats = loadFileFormats): LoadFileFormat | undefined =>
  detectFormat(bytes, formats)?.format

/** Reads `bytes` with the first format of `formats` that detects it, reusing the UTF-8 decode; undefined when none claims it. */
export async function readLoadFormat(
  bytes: Uint8Array,
  formats = loadFileFormats,
): Promise<{ format: LoadFileFormat; parsed: ParsedUserFile } | undefined> {
  const found = detectFormat(bytes, formats)
  return found?.format
    ? { format: found.format, parsed: await parseFormat(found.format, bytes, found.text) }
    : undefined
}

/** One file read by the first format of `formats` that detects it, else by the first format. */
export async function readLoadFile(bytes: Uint8Array, formats = loadFileFormats): Promise<ParsedUserFile> {
  if (bytes.byteLength > maxFileBytes) return { ok: false, reason: tooLargeMessage }
  const found = detectFormat(bytes, formats)
  return await parseFormat(found?.format ?? nth(formats, 0), bytes, found?.text)
}

type ReadFile = Extract<ParsedUserFile, { ok: true }>
/** The parts of a file read that `readNote` words. */
export type Noted =
  | { ok: false }
  | {
      ok: true
      warnings?: ReadFile['warnings']
      unmapped?: ReadFile['unmapped']
      skipped?: ReadFile['skipped']
    }

/** What `readNote` words of a read file: a stored note keeps this, not the file's records and photos. */
export const notedOf = (p: ReadFile): Noted => ({
  ok: true,
  warnings: p.warnings,
  unmapped: p.unmapped,
  skipped: p.skipped,
})

/** The warnings, unmapped fields and skipped kinds of a read file as one sentence, empty when it has none. */
export const readNote = (p: Noted, t: Translator['t']) =>
  p.ok
    ? [
        ...(p.warnings ?? []).map((w) => t(w.message, w.values)),
        ...(p.unmapped?.length ? [t('Not read: {fields}.', { fields: p.unmapped.join(', ') })] : []),
        ...(p.skipped?.length
          ? [
              t('Skipped records of a kind this version does not know: {kinds}. They are not kept or exported.', {
                kinds: p.skipped.map((k) => `${k.count} × ${k.kind}`).join(', '),
              }),
            ]
          : []),
      ].join(' ')
    : ''

/** A note on a file read, worded where it shows. */
export type FileNote = { name: Say; note: LinguiSay }

/** Every valid file's records, photos, `invalid` entries and notes, and each skipped file with its reason. */
export async function parseFiles(files: { name: string; bytes?: Uint8Array | undefined }[], formats = loadFileFormats) {
  const records: UserRecord[] = []
  const embedded: EmbeddedFile[] = []
  const invalid: unknown[] = []
  const skipped: { name: string; reason: string }[] = []
  const notes: FileNote[] = []
  for (const f of files) {
    const p: ParsedUserFile =
      f.bytes === undefined ? { ok: false, reason: tooLargeMessage } : await readLoadFile(f.bytes, formats)
    if (p.ok) {
      records.push(...p.records)
      embedded.push(...(p.files ?? []))
      invalid.push(...(p.invalid ?? []))
      const shown = notedOf(p)
      if (readNote(shown, english.t)) notes.push({ name: () => f.name, note: (t) => readNote(shown, t) })
    } else skipped.push({ name: f.name, reason: p.reason })
  }
  return { records, files: embedded, invalid, skipped, notes }
}
