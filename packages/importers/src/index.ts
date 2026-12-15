import type { Workbook } from './cells.ts'
import { refuse } from './diagnostics.ts'
import { type DelimitedOptions, parseDelimited } from './generic.ts'
import { isLabRadar, parseLabRadar } from './labradar.ts'
import { isMagnetoSpeed, parseMagnetoSpeed } from './magnetospeed.ts'
import { isProChrono, parseProChrono } from './prochrono.ts'
import { isRangecraft, isRangecraftHeader, parseRangecraft, parseRangecraftWorkbook } from './rangecraft.ts'
import { isRangeFoundryJson, parseRangeFoundryJson } from './rangefoundry-json.ts'
import type { ChronoImport, ChronoParserOptions } from './result.ts'
import { isShotMarker, parseShotMarker } from './shotmarker.ts'
import { isShotViewHeader, parseShotView, parseShotViewWorkbook, shotViewHeaderIndex } from './shotview.ts'
import { isRangeFoundryCsv, parseRangeFoundryCsv } from './template.ts'
import { splitLines } from './text.ts'

export type { Workbook, Worksheet } from './cells.ts'
export type { ChamberSimBulletFields, ChamberSimProjectile } from './csr-records.ts'
export { chamberSimBulletFields, readCsrRecords, readCsrTables } from './csr-records.ts'
export { readCsrLoad } from './csrload.ts'
export type {
  Candidate,
  ChronoDiagnostic,
  FileDiagnostic,
  PressureDiagnostic,
  ReaderDiagnostic,
  WeatherDiagnostic,
} from './diagnostics.ts'
export { ReaderError } from './diagnostics.ts'
export type { Column, ColumnMap, CommaRemedy, DelimitedOptions, Delimiter } from './generic.ts'
export { parseDelimited } from './generic.ts'
export type { GrtLoadRead, LoadDiagnostic } from './grtload.ts'
export { readGrtLoad } from './grtload.ts'
export type { KestrelLog, WeatherConditions } from './kestrel.ts'
export { parseKestrelLog } from './kestrel.ts'
export type {
  PressureHistoryImport,
  PressureHistoryOptions,
  PressureUnit,
  SensorPosition,
  TimeUnit,
} from './pressure-history.ts'
export { parsePressureHistory } from './pressure-history.ts'
export {
  isRangeFoundryJson,
  parseRangeFoundryJson,
  sessionJsonFormat,
  stringifyRangeFoundryJson,
} from './rangefoundry-json.ts'
export type { ColumnUnit, FieldSpec, TableKind } from './record-fields.ts'
export { fieldSpecs, tableKinds } from './record-fields.ts'
export { idOfKey } from './record-ids.ts'
export type {
  BuiltEntry,
  BuiltRecords,
  KindDiagnostic,
  KindScore,
  KindSuggestion,
  RowCounts,
  RowIssue,
  TableColumnMap,
  TableDiagnostic,
  Tier,
} from './records.ts'
export { autoMap, buildRecords, suggestKind, tierFloors } from './records.ts'
export type { ChronoImport, ChronoParserOptions, SessionCandidate } from './result.ts'
export { parseShotView, parseShotViewWorkbook } from './shotview.ts'
export type { Table, TableRead, TableReadDiagnostic } from './tables.ts'
export { readTable, tableOfRows } from './tables.ts'
export type { TemplateOptions } from './template.ts'
export { parseRangeFoundryCsv } from './template.ts'
export { decodeText, formatMinutes } from './text.ts'
export type { VelocityUnit } from './units.ts'
export { parseVelocityUnit } from './units.ts'
export { isWorkbook, readWorkbook } from './workbook.ts'
export type { WorkbookOptions } from './worksheet-strings.ts'
export type { Inflate } from './zip.ts'

/** Options of `parseChrono`, each passed only to the formats that take it. */
export interface ParseChronoOptions
  extends ChronoParserOptions,
    Partial<Omit<DelimitedOptions, keyof ChronoParserOptions>> {
  /** `YYYY-MM-DD`: the formats that read it keep only this day. */
  date?: string | undefined
}

/** A chronograph format that reads text. */
export interface TextChronoFormat {
  id: string
  /** Shown to users. */
  name: string
  reads: 'text'
  /** True when the text is in this format; absent when the format needs a column mapping. */
  detect?: (text: string) => boolean
  /** Reads the text; throws when it does not fit the format. */
  parse: (text: string, options: ParseChronoOptions) => ChronoImport
}

/** A chronograph format that reads a workbook read by `readWorkbook`. */
export interface WorkbookChronoFormat {
  id: string
  /** Shown to users. */
  name: string
  reads: 'workbook'
  /** True when the workbook is in this format, told by its cells alone. */
  detect: (book: Workbook) => boolean
  /** Reads the workbook; throws when it does not fit the format. */
  parse: (book: Workbook, options: ParseChronoOptions) => ChronoImport
}

/** One entry of `chronoFormats`. */
export type ChronoFormat = TextChronoFormat | WorkbookChronoFormat

/** Options of the format parsers that read none of `date`, `device` and the column mapping. */
function withoutFormatOptions(options: ParseChronoOptions): ChronoParserOptions {
  const { date, device, columns, delimiter, skipRows, ...rest } = options
  return rest
}

/** Workbook detection by its cells alone (never by file or worksheet names). */
const anyRow = (book: Workbook, test: (cells: string[]) => boolean) => book.worksheets.some((s) => s.rows.some(test))

// the literal list, with each id and what it reads in the type: `detectFormat` and `detectWorkbookFormat` fail to compile on an id that `ChronoFormatId` or `WorkbookFormatId` lacks, formats.test.ts on one they have and the list does not
const formats: readonly [
  TextChronoFormat & { id: 'rangefoundry-json' },
  TextChronoFormat & { id: 'shotview-csv' },
  WorkbookChronoFormat & { id: 'shotview-xlsx' },
  TextChronoFormat & { id: 'rangefoundry-csv' },
  TextChronoFormat & { id: 'labradar-csv' },
  TextChronoFormat & { id: 'magnetospeed-csv' },
  TextChronoFormat & { id: 'prochrono-csv' },
  TextChronoFormat & { id: 'rangecraft-csv' },
  WorkbookChronoFormat & { id: 'rangecraft-xlsx' },
  TextChronoFormat & { id: 'shotmarker-csv' },
  TextChronoFormat & { id: 'delimited' },
] = [
  {
    id: 'rangefoundry-json',
    name: 'RangeFoundry JSON',
    reads: 'text',
    /** True when the text is JSON with `format` `rangefoundry-session`. */
    detect: isRangeFoundryJson,
    /** Parses a RangeFoundry session JSON text; velocities are m/s. */
    parse: (text: string, options: ParseChronoOptions) => parseRangeFoundryJson(text, withoutFormatOptions(options)),
  },
  {
    id: 'shotview-csv',
    name: 'Garmin Xero ShotView CSV',
    reads: 'text',
    /** True when a line is a ShotView header row. */
    detect: (text: string) => shotViewHeaderIndex(splitLines(text)) >= 0,
    /** Reads a ShotView CSV text into one string; velocity unit from the header brackets, date from the footer. */
    parse: (text: string, options: ParseChronoOptions) => parseShotView(text, withoutFormatOptions(options)),
  },
  {
    id: 'shotview-xlsx',
    name: 'Garmin Xero ShotView workbook',
    reads: 'workbook',
    /** True when a worksheet row is a ShotView header row. */
    detect: (book: Workbook) => anyRow(book, isShotViewHeader),
    /** Reads a ShotView workbook into one string per worksheet; `date` (`YYYY-MM-DD`) keeps one day. */
    parse: (book: Workbook, options: ParseChronoOptions) =>
      parseShotViewWorkbook(book, { ...withoutFormatOptions(options), date: options.date }),
  },
  {
    id: 'rangefoundry-csv',
    name: 'RangeFoundry CSV template',
    reads: 'text',
    /** True when the first row holds known column names with `velocity` among them. */
    detect: isRangeFoundryCsv,
    /** Parses a RangeFoundry CSV template; `device` sets the device. */
    parse: (text: string, options: ParseChronoOptions) =>
      parseRangeFoundryCsv(text, { ...withoutFormatOptions(options), device: options.device }),
  },
  {
    id: 'labradar-csv',
    name: 'LabRadar CSV',
    reads: 'text',
    /** True when a row names the velocity column `V0` or `V0.00m`. */
    detect: isLabRadar,
    /** Reads a LabRadar export (classic Report.csv or LX) into one string; velocity unit from the `Units velocity` row. */
    parse: (text: string, options: ParseChronoOptions) => parseLabRadar(text, withoutFormatOptions(options)),
  },
  {
    id: 'magnetospeed-csv',
    name: 'MagnetoSpeed CSV',
    reads: 'text',
    /** True when a row starts a series: `Series`, its number or date, `Shots:`. */
    detect: isMagnetoSpeed,
    /** Reads a MagnetoSpeed V3, Sporter or XFR export into one string per series; velocity unit from each shot row. */
    parse: (text: string, options: ParseChronoOptions) => parseMagnetoSpeed(text, withoutFormatOptions(options)),
  },
  {
    id: 'prochrono-csv',
    name: 'ProChrono CSV',
    reads: 'text',
    /** True when a row is the `Shot List` header row. */
    detect: isProChrono,
    /** Reads a ProChrono export into one string per run of shots from shot 1; the caller names the velocity unit. */
    parse: (text: string, options: ParseChronoOptions) => parseProChrono(text, withoutFormatOptions(options)),
  },
  {
    id: 'rangecraft-csv',
    name: 'Athlon Rangecraft CSV',
    reads: 'text',
    /** True when a row is a `SHOT #` header row with the velocity unit in brackets. */
    detect: isRangecraft,
    /** Reads a Rangecraft CSV into one string; velocity unit from the header brackets. */
    parse: (text: string, options: ParseChronoOptions) => parseRangecraft(text, withoutFormatOptions(options)),
  },
  {
    id: 'rangecraft-xlsx',
    name: 'Athlon Rangecraft workbook',
    reads: 'workbook',
    /** True when a worksheet row is a Rangecraft header row. */
    detect: (book: Workbook) => anyRow(book, isRangecraftHeader),
    /** Reads a Rangecraft workbook into one string per worksheet; `date` (`YYYY-MM-DD`) is the session date. */
    parse: (book: Workbook, options: ParseChronoOptions) =>
      parseRangecraftWorkbook(book, { ...withoutFormatOptions(options), date: options.date }),
  },
  {
    id: 'shotmarker-csv',
    name: 'ShotMarker CSV',
    reads: 'text',
    /** True when a row is a column header row with `tags` and a velocity column. */
    detect: isShotMarker,
    /** Reads a ShotMarker export into one string per string with velocities; `date` (`YYYY-MM-DD`) keeps one day. */
    parse: (text: string, options: ParseChronoOptions) =>
      parseShotMarker(text, { ...withoutFormatOptions(options), date: options.date }),
  },
  {
    id: 'delimited',
    name: 'delimited text with a column mapping',
    reads: 'text',
    /** Parses delimited text with the column mapping in `columns`; throws without it. */
    parse: (text: string, options: ParseChronoOptions) => {
      const { columns, delimiter, skipRows, device } = options
      if (!columns) refuse('needsColumnMapping')
      return parseDelimited(text, {
        ...withoutFormatOptions(options),
        columns,
        delimiter,
        skipRows,
        device,
      })
    },
  },
]

/**
 * Every chronograph format, listed to users in this order by `name`; detection walks the list.
 * `delimited` has no `detect`: it needs a column mapping.
 */
export const chronoFormats: readonly ChronoFormat[] = formats

/** A chronograph format id, one per entry of `chronoFormats`. */
export type ChronoFormatId =
  | 'rangefoundry-json'
  | 'shotview-csv'
  | 'shotview-xlsx'
  | 'rangefoundry-csv'
  | 'labradar-csv'
  | 'magnetospeed-csv'
  | 'prochrono-csv'
  | 'rangecraft-csv'
  | 'rangecraft-xlsx'
  | 'shotmarker-csv'
  | 'delimited'

/** The id of a chronograph format that reads a workbook. */
export type WorkbookFormatId = 'shotview-xlsx' | 'rangecraft-xlsx'

/**
 * The format of a chronograph export, told by its shape, or null when none matches.
 * `delimited` is never returned: it needs a column mapping.
 */
export function detectFormat(text: string): ChronoFormatId | null {
  for (const f of formats) if (f.reads === 'text' && 'detect' in f && f.detect(text)) return f.id
  return null
}

/**
 * The format of a workbook read by `readWorkbook`, told by its cells alone (never by file or
 * worksheet names), or null when none matches.
 */
export function detectWorkbookFormat(book: Workbook): WorkbookFormatId | null {
  for (const f of formats) if (f.reads === 'workbook' && f.detect(book)) return f.id
  return null
}

/**
 * Parses text or a workbook (read by the caller) as `format`, detected by `detectFormat` or
 * `detectWorkbookFormat` when not given; null when none is detected.
 */
export function parseChrono(input: string | Workbook, options: ParseChronoOptions, format: ChronoFormatId): ChronoImport
export function parseChrono(input: string | Workbook, options?: ParseChronoOptions): ChronoImport | null
export function parseChrono(
  input: string | Workbook,
  options: ParseChronoOptions = {},
  format?: ChronoFormatId,
): ChronoImport | null {
  const text = typeof input === 'string'
  const id = format ?? (text ? detectFormat(input) : detectWorkbookFormat(input))
  const f = chronoFormats.find((c) => c.id === id)
  if (!f) return null
  if (f.reads === 'text') {
    if (!text) refuse('readsText', { format: f.id })
    return f.parse(input, options)
  }
  if (text) refuse('readsWorkbooks', { format: f.id })
  return f.parse(input, options)
}
