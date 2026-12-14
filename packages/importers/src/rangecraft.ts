// Athlon Rangecraft exports of the Athlon Ballistics app: summary rows, then a `SHOT #` header row and the ShotView shot-row layout below it.
import type { QuantityValue } from '@rangefoundry/schema'
import { conversions } from '@rangefoundry/units'
import type { Workbook } from './cells.ts'
import { type ChronoDiagnostic, refuse } from './diagnostics.ts'
import { buildChronoImport, type ChronoImport, type ChronoParserOptions } from './result.ts'
import { readShotRows, workbookFooterStarts } from './shot-rows.ts'
import { bracketed, parseNumber, splitDelimited, splitLines } from './text.ts'
import { resolveUnit, roundToMillionths } from './units.ts'
import { collectWorksheetStrings, type WorkbookOptions, type WorksheetString } from './worksheet-strings.ts'

/** A Rangecraft header row: first cell `SHOT #`, the velocity unit in brackets in the second. */
export const isRangecraftHeader = (cells: string[]): boolean =>
  (cells[0] ?? '').toUpperCase() === 'SHOT #' && bracketed(cells[1] ?? '') !== undefined

/** True when a line is a Rangecraft header row. */
export const isRangecraft = (text: string): boolean =>
  splitLines(text).some((l) => isRangecraftHeader(splitDelimited(l)))

/** The `Projectile weight` row as a mass in g, when it names a positive mass in gr or g. */
function bulletMassOf(rows: string[][]): QuantityValue | undefined {
  const cell = rows.find((cells) => cells[0]?.toLowerCase() === 'projectile weight')?.[1] ?? ''
  const [number = '', unit] = cell.split(/\s+/)
  const n = parseNumber(number)
  if (!(n > 0) || (unit !== 'gr' && unit !== 'g')) return undefined
  return { value: unit === 'g' ? n : roundToMillionths((n * conversions.gr.factor) / conversions.g.factor), raw: cell }
}

/** The string of the rows of one session, or undefined without a header row or shot rows. */
function readSession(
  rows: string[][],
  options: ChronoParserOptions,
  warnings: ChronoDiagnostic[],
): WorksheetString | undefined {
  const h = rows.findIndex(isRangecraftHeader)
  const header = rows[h]
  if (!header) return undefined
  const unitText = bracketed(header[1] ?? '')
  const unit = resolveUnit(unitText, options, warnings)
  const { shots, flags } = readShotRows(rows.slice(h + 1), unitText, unit, workbookFooterStarts)
  if (shots.length === 0) return undefined
  const label = rows.find((cells) => cells[0]?.toLowerCase() === 'session notes')?.[1] ?? ''
  return { shots, flags, label, bulletMass: bulletMassOf(rows.slice(0, h)) }
}

/** The import of the strings read, with the bore flags in the session note. */
function rangecraftImport(
  format: 'rangecraft-csv' | 'rangecraft-xlsx',
  read: {
    strings: { shots: WorksheetString['shots']; bulletMass?: QuantityValue }[]
    labels: string[]
    flags: string[]
    date?: string
  },
  warnings: ChronoDiagnostic[],
  options: ChronoParserOptions,
): ChronoImport {
  return buildChronoImport(
    format,
    {
      ...(read.date ? { date: read.date } : {}),
      device: { kind: 'doppler-radar', manufacturerName: 'Athlon', model: 'Rangecraft' },
      strings: read.strings,
      ...(read.flags.length > 0 ? { note: `Rangecraft bore flags: ${read.flags.join('; ')}` } : {}),
    },
    { labels: read.labels.map((l) => l || undefined), warnings },
    options,
  )
}

/** Parses a Rangecraft session saved as CSV into one string, labeled by its `Session notes` row; velocity unit from the header brackets. */
export function parseRangecraft(text: string, options: ChronoParserOptions = {}): ChronoImport {
  const rows = splitLines(text).map((l) => (l.trim() ? splitDelimited(l) : []))
  if (!rows.some(isRangecraftHeader)) refuse('notRangecraft', { header: 'SHOT #' })
  const warnings: ChronoDiagnostic[] = []
  const s = readSession(rows, options, warnings)
  const read = s
    ? {
        strings: [{ shots: s.shots, ...(s.bulletMass ? { bulletMass: s.bulletMass } : {}) }],
        labels: [s.label],
        flags: s.flags,
      }
    : { strings: [], labels: [], flags: [] }
  return rangecraftImport('rangecraft-csv', read, warnings, options)
}

/** Parses a Rangecraft workbook into one string per worksheet with a header row and shot rows. */
export function parseRangecraftWorkbook(book: Workbook, options: WorkbookOptions = {}): ChronoImport {
  const warnings: ChronoDiagnostic[] = []
  const found = book.worksheets.flatMap((sheet, k) =>
    sheet.rows.some(isRangecraftHeader)
      ? [{ position: k + 1, read: (w: ChronoDiagnostic[]) => readSession(sheet.rows, options, w) }]
      : [],
  )
  if (found.length === 0) refuse('notRangecraft', { header: 'SHOT #' })
  return rangecraftImport('rangecraft-xlsx', collectWorksheetStrings(found, options, warnings), warnings, options)
}
