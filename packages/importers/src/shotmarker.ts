// ShotMarker archive exports: per string a row starting with its date, a column header row and shot rows that start with an empty cell.
import type { ChronoShot, QuantityValue } from '@rangefoundry/schema'
import { type ChronoDiagnostic, locatedError, refuse } from './diagnostics.ts'
import { buildChronoImport, type ChronoImport } from './result.ts'
import { monthNameDate, parseNumber, splitDelimited, splitLines } from './text.ts'
import { parseVelocity, resolveUnit, roundToMillionths } from './units.ts'
import { commonDate, type WorkbookOptions } from './worksheet-strings.ts'

/** The unit of a column named `<name> <unit>` or `<name> (<unit>)`, such as `v fps` or `temp (C)`. */
function columnUnit(cell: string, name: string): string | undefined {
  const m = new RegExp(`^${name} \\(?([^()]+)\\)?$`, 'i').exec(cell.trim())
  return m?.[1]?.trim()
}

/** The velocity and temperature columns of a column header row, which names `tags` and a velocity column; undefined for any other row. */
function columnsOf(cells: string[]) {
  const velocity = cells.findIndex((c) => columnUnit(c, 'v') !== undefined)
  const temperature = cells.findIndex((c) => columnUnit(c, 'temp') !== undefined)
  return velocity < 0 || !cells.includes('tags')
    ? undefined
    : {
        velocity,
        velocityUnit: columnUnit(cells[velocity] ?? '', 'v'),
        tags: cells.indexOf('tags'),
        temperature,
        temperatureUnit: columnUnit(cells[temperature] ?? '', 'temp')?.toUpperCase(),
      }
}

/** True when a row is a ShotMarker column header row. */
export const isShotMarker = (text: string): boolean =>
  splitLines(text).some((l) => columnsOf(splitDelimited(l)) !== undefined)

interface MarkerString {
  label: string | undefined
  date: string | undefined
  shots: ChronoShot[]
  temperatures: number[]
  /** Shot rows without a velocity, warned of only for the strings of the date option's day. */
  skipped: ChronoDiagnostic[]
}

/** A sighter or a hidden shot is left out of statistics, the tags naming the reason. */
function excludedBy(tags: string): string | undefined {
  const reasons = tags.split('/').filter((t) => t === 'sighter' || t === 'hidden')
  return reasons.length > 0 ? reasons.join(' and ') : undefined
}

/** The mean of the string's temperatures (degrees Celsius) as its conditions. */
function conditionsOf(s: MarkerString): { airTemperature: QuantityValue } | undefined {
  if (s.temperatures.length === 0) return undefined
  const mean = s.temperatures.reduce((a, b) => a + b, 0) / s.temperatures.length
  return { airTemperature: { value: roundToMillionths(mean) } }
}

/** The shot of a shot row, or undefined when its velocity cell is empty or 0 (no speed measured). */
function readShot(
  cells: string[],
  columns: NonNullable<ReturnType<typeof columnsOf>>,
  options: WorkbookOptions,
  warnings: ChronoDiagnostic[],
): ChronoShot | undefined {
  const cell = cells[columns.velocity] ?? ''
  if (cell === '' || parseNumber(cell) === 0) return undefined
  const unit = resolveUnit(columns.velocityUnit, options, warnings)
  const shot: ChronoShot = { velocity: parseVelocity(cell, columns.velocityUnit, unit) }
  const excluded = excludedBy(cells[columns.tags] ?? '')
  if (excluded) shot.excluded = excluded
  return shot
}

/** A temperature cell in degrees Celsius, or undefined when it is not a number or its unit is neither C nor F. */
function temperatureOf(cells: string[], columns: NonNullable<ReturnType<typeof columnsOf>>): number | undefined {
  const t = parseNumber(cells[columns.temperature] ?? '')
  if (Number.isNaN(t)) return undefined
  if (columns.temperatureUnit === 'C') return t
  return columns.temperatureUnit === 'F' ? ((t - 32) * 5) / 9 : undefined
}

/** The date of a string's row, whose first cell is a date such as `Sep 12 2026`; undefined for any other row. */
const stringDate = (cell: string) => (/^\p{L}+\.? \d{1,2},? \d{4}$/u.test(cell) ? monthNameDate(cell) : undefined)

/** Adds the shot and the temperature of a shot row (line `row`) to `s`; a row without a velocity is skipped with a warning. */
function addShotRow(
  s: MarkerString,
  { cells, row, columns }: { cells: string[]; row: number; columns: NonNullable<ReturnType<typeof columnsOf>> },
  options: WorkbookOptions,
  warnings: ChronoDiagnostic[],
): void {
  try {
    const shot = readShot(cells, columns, options, warnings)
    if (shot) s.shots.push(shot)
    else s.skipped.push({ code: 'noVelocity', params: { row } })
  } catch (e) {
    throw locatedError(e, { row })
  }
  const t = temperatureOf(cells, columns)
  if (t !== undefined) s.temperatures.push(t)
}

/** The strings of the rows, each from its date row on; shot rows start with an empty cell, and those before a column header row are not read. */
function readStrings(rows: string[][], options: WorkbookOptions, warnings: ChronoDiagnostic[]): MarkerString[] {
  const strings: MarkerString[] = []
  let current: MarkerString | undefined
  let columns: ReturnType<typeof columnsOf>
  rows.forEach((cells, i) => {
    const date = stringDate(cells[0] ?? '')
    if (date) {
      current = { label: cells[1] || undefined, date, shots: [], temperatures: [], skipped: [] }
      strings.push(current)
      columns = undefined
      return
    }
    const header = columnsOf(cells)
    if (header) columns = header
    else if (current && columns && cells[0] === '' && cells.length > 1) {
      addShotRow(current, { cells, row: i + 1, columns }, options, warnings)
    }
  })
  return strings
}

/**
 * Parses a ShotMarker export into one string per string of the file with a measured velocity,
 * labeled by its name; sighters and hidden shots are excluded, and the mean of the temperature
 * column is the string's air temperature. `date` (`YYYY-MM-DD`) keeps the strings of that day.
 */
export function parseShotMarker(text: string, options: WorkbookOptions = {}): ChronoImport {
  const rows = splitLines(text).map((l) => splitDelimited(l))
  if (!rows.some((cells) => columnsOf(cells))) refuse('notShotMarker')
  const warnings: ChronoDiagnostic[] = []
  const all = readStrings(rows, options, warnings)
  const onDay = options.date ? all.filter((s) => s.date === options.date) : all
  warnings.push(...onDay.flatMap((s) => s.skipped))
  const kept = onDay.filter((s) => s.shots.length > 0)
  if (options.date && kept.length === 0) {
    const dates = all.flatMap((s) => (s.shots.length > 0 && s.date ? [s.date] : []))
    refuse('noStringOnDate', { date: options.date, dates: [...new Set(dates)] })
  }
  const date = commonDate(
    kept.map((s) => s.date),
    undefined,
    warnings,
  )
  return buildChronoImport(
    'shotmarker-csv',
    {
      ...(date ? { date } : {}),
      device: { kind: 'other', manufacturerName: 'ShotMarker' },
      strings: kept.map((s) => {
        const conditions = conditionsOf(s)
        return { shots: s.shots, ...(conditions ? { conditions } : {}) }
      }),
    },
    { labels: kept.map((s) => s.label), warnings },
    options,
  )
}
