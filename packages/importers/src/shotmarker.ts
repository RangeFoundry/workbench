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

type Columns = NonNullable<ReturnType<typeof columnsOf>>

interface ShotRow {
  cells: string[]
  /** The line of the row. */
  row: number
  columns: Columns
}

/** A string as written: its shot rows are read only when the date option keeps it. */
interface MarkerString {
  label: string | undefined
  date: string | undefined
  rows: ShotRow[]
}

/** A string with its shots read. */
interface ReadString {
  label: string | undefined
  date: string | undefined
  shots: ChronoShot[]
  temperatures: number[]
}

/** A sighter or a hidden shot is left out of statistics, the tags naming the reason. */
function excludedBy(tags: string): string | undefined {
  const reasons = tags.split('/').filter((t) => t === 'sighter' || t === 'hidden')
  return reasons.length > 0 ? reasons.join(' and ') : undefined
}

/** The mean of the string's temperatures (degrees Celsius) as its conditions. */
function conditionsOf(s: ReadString): { airTemperature: QuantityValue } | undefined {
  if (s.temperatures.length === 0) return undefined
  const mean = s.temperatures.reduce((a, b) => a + b, 0) / s.temperatures.length
  return { airTemperature: { value: roundToMillionths(mean) } }
}

/** Whether a shot row's velocity cell is measured: neither empty nor 0. */
function measured({ cells, columns }: ShotRow): boolean {
  const cell = cells[columns.velocity] ?? ''
  return cell !== '' && parseNumber(cell) !== 0
}

/** The shot of a measured shot row. */
function readShot({ cells, columns }: ShotRow, options: WorkbookOptions, warnings: ChronoDiagnostic[]): ChronoShot {
  const cell = cells[columns.velocity] ?? ''
  const unit = resolveUnit(columns.velocityUnit, options, warnings)
  const shot: ChronoShot = { velocity: parseVelocity(cell, columns.velocityUnit, unit) }
  const excluded = excludedBy(cells[columns.tags] ?? '')
  if (excluded) shot.excluded = excluded
  return shot
}

/** A temperature cell in degrees Celsius, or undefined when it is not a number or its unit is neither C nor F. */
function temperatureOf({ cells, columns }: ShotRow): number | undefined {
  const t = parseNumber(cells[columns.temperature] ?? '')
  if (Number.isNaN(t)) return undefined
  if (columns.temperatureUnit === 'C') return t
  return columns.temperatureUnit === 'F' ? ((t - 32) * 5) / 9 : undefined
}

/** The date of a string's row, whose first cell is a date such as `Sep 12 2026`; undefined for any other row. */
const stringDate = (cell: string) => (/^\p{L}+\.? \d{1,2},? \d{4}$/u.test(cell) ? monthNameDate(cell) : undefined)

/** The shots and temperatures of a string; a row without a velocity is skipped with a warning. */
function readString(s: MarkerString, options: WorkbookOptions, warnings: ChronoDiagnostic[]): ReadString {
  const read: ReadString = { label: s.label, date: s.date, shots: [], temperatures: [] }
  for (const r of s.rows) {
    if (!measured(r)) warnings.push({ code: 'noVelocity', params: { row: r.row } })
    else {
      try {
        read.shots.push(readShot(r, options, warnings))
      } catch (e) {
        throw locatedError(e, { row: r.row })
      }
    }
    const t = temperatureOf(r)
    if (t !== undefined) read.temperatures.push(t)
  }
  return read
}

/** The strings of the rows, each from its date row on; shot rows start with an empty cell, and those before a column header row are not kept. */
function stringsOf(rows: string[][]): MarkerString[] {
  const strings: MarkerString[] = []
  let current: MarkerString | undefined
  let columns: ReturnType<typeof columnsOf>
  rows.forEach((cells, i) => {
    const date = stringDate(cells[0] ?? '')
    if (date) {
      current = { label: cells[1] || undefined, date, rows: [] }
      strings.push(current)
      columns = undefined
      return
    }
    const header = columnsOf(cells)
    if (header) columns = header
    else if (current && columns && cells[0] === '' && cells.length > 1)
      current.rows.push({ cells, row: i + 1, columns })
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
  const all = stringsOf(rows)
  const onDay = options.date ? all.filter((s) => s.date === options.date) : all
  const kept = onDay.map((s) => readString(s, options, warnings)).filter((s) => s.shots.length > 0)
  if (options.date && kept.length === 0) {
    const dates = all.flatMap((s) => (s.rows.some(measured) && s.date ? [s.date] : []))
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
