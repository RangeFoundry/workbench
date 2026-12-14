// The import step shared by the workbook parsers: one string per worksheet, kept by date.
import type { ChronoShot, QuantityValue } from '@rangefoundry/schema'
import { type ChronoDiagnostic, refuse } from './diagnostics.ts'
import type { ChronoParserOptions } from './result.ts'

/**
 * `ChronoParserOptions` plus `date`: `YYYY-MM-DD`, keeps the worksheets of that day and the worksheets
 * without a date.
 */
export interface WorkbookOptions extends ChronoParserOptions {
  /** Keep only the worksheets of this day (`YYYY-MM-DD`). */
  date?: string | undefined
}

/** The shots, label and bore flags of one worksheet, read as one string of shots. */
export interface WorksheetString {
  shots: ChronoShot[]
  label: string
  /** Bore flags as `shot <n> <flag>`. */
  flags: string[]
  bulletMass?: QuantityValue | undefined
}

/** A worksheet a workbook parser found, with its date and a reader for its string. */
export interface FoundWorksheet {
  /** Position in the workbook, from 1. */
  position: number
  date?: string
  dateWarning?: ChronoDiagnostic
  /** The string, or undefined when the worksheet holds no shot row. */
  read: (warnings: ChronoDiagnostic[]) => WorksheetString | undefined
}

/** The distinct dates, ascending. */
const datesOf = (dates: (string | undefined)[]) =>
  [...new Set(dates.flatMap((d) => (d ? [d] : [])))].toSorted((a, b) => a.localeCompare(b, 'en'))

/** Warns about the date of a kept worksheet: a date taken from the option, or its own date warning once. */
function warnDate(f: FoundWorksheet, options: WorkbookOptions, fill: boolean, warnings: ChronoDiagnostic[]): void {
  if (options.date && !fill && !f.date) {
    warnings.push({ code: 'dateFromOption', params: { worksheet: f.position, date: options.date } })
  } else if (!fill && f.dateWarning && !warnings.includes(f.dateWarning)) {
    warnings.push(f.dateWarning)
  }
}

/** Keeps the worksheets of the `date` option (all without it) and sets the date when every kept string has the same one, other days adding no warning; the option also keeps undated worksheets and is the session date, each undated one warning that it was taken when some worksheet has a date. */
export function collectWorksheetStrings(
  found: FoundWorksheet[],
  options: WorkbookOptions,
  warnings: ChronoDiagnostic[],
): {
  strings: { shots: ChronoShot[]; bulletMass?: QuantityValue }[]
  labels: string[]
  flags: string[]
  date?: string
} {
  const fill = options.date !== undefined && found.every((f) => !f.date)
  const kept = options.date ? found.filter((f) => !f.date || f.date === options.date) : found
  checkDateOption(found, options.date, fill)
  const strings: { shots: ChronoShot[]; bulletMass?: QuantityValue }[] = []
  const labels: string[] = []
  const flags: string[] = []
  const read: FoundWorksheet[] = []
  for (const f of kept) {
    warnDate(f, options, fill, warnings)
    const s = f.read(warnings)
    if (!s) {
      warnings.push({ code: 'noShotRows', params: { worksheet: f.position } })
      continue
    }
    strings.push({ shots: s.shots, ...(s.bulletMass ? { bulletMass: s.bulletMass } : {}) })
    labels.push(s.label)
    flags.push(...s.flags.map((flag) => `string ${strings.length} ${flag}`))
    read.push(f)
  }
  const date = commonDate(
    read.map((f) => f.date),
    options.date,
    warnings,
  )
  return { strings, labels, flags, ...(date ? { date } : {}) }
}

/** Refuses a `date` option that no worksheet has while some worksheet has a date (`fill` unset). */
function checkDateOption(found: FoundWorksheet[], date: string | undefined, fill: boolean): void {
  // `fill` is unset, so some worksheet has a date and the list is never empty
  if (date && !fill && !found.some((f) => f.date === date))
    refuse('noStringOnDate', { date, dates: datesOf(found.map((f) => f.date)) })
}

/** The `date` option, else the one date every string has; warns when the strings have several. */
export function commonDate(
  stringDates: (string | undefined)[],
  option: string | undefined,
  warnings: ChronoDiagnostic[],
): string | undefined {
  const dates = datesOf(stringDates)
  if (dates.length > 1) warnings.push({ code: 'severalDays', params: { dates } })
  return option || (dates.length === 1 && stringDates.every((d) => d === dates[0]) ? dates[0] : undefined)
}
