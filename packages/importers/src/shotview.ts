import type { Workbook } from './cells.ts'
import { type ChronoDiagnostic, refuse } from './diagnostics.ts'
import { buildChronoImport, type ChronoImport, type ChronoParserOptions } from './result.ts'
import { readShotRows, workbookFooterStarts } from './shot-rows.ts'
import { warnStatistics } from './statistics.ts'
import {
  bracketed,
  joinQuotedLines,
  monthNameDate,
  parseNumber,
  splitDelimited,
  splitLines,
  withoutTrailingCommas,
} from './text.ts'
import { resolveUnit } from './units.ts'
import {
  collectWorksheetStrings,
  type FoundWorksheet,
  type WorkbookOptions,
  type WorksheetString,
} from './worksheet-strings.ts'

/** A ShotView header row: first cell `#`, the velocity unit in brackets in the second. */
export const isShotViewHeader = (cells: string[]): boolean =>
  cells[0] === '#' && bracketed(cells[1] ?? '') !== undefined

/** Index of the `#` header row whose second cell names the velocity unit in brackets, or -1. */
export function shotViewHeaderIndex(lines: string[]): number {
  return lines.findIndex((line) => isShotViewHeader(splitDelimited(line)))
}

const footerLabels: [string[], string[], string[]] = [
  ['AVERAGE SPEED'],
  ['STD DEV', 'STANDARDABWEICHUNG'],
  ['SPREAD', 'STREUUNG'],
]

/**
 * Parses a ShotView CSV text into one session with one string; velocity unit from the header brackets.
 */
export function parseShotView(text: string, options: ChronoParserOptions = {}): ChronoImport {
  const lines = splitLines(text)
  const h = shotViewHeaderIndex(lines)
  const headerLine = lines[h]
  if (headerLine === undefined) refuse('notShotView')
  const warnings: ChronoDiagnostic[] = []
  const unitText = bracketed(splitDelimited(headerLine)[1] ?? '')
  const unit = resolveUnit(unitText, options, warnings)

  const nameLine = lines.slice(0, h).find((l) => l.trim()) ?? ''
  const name = nameLine.trim().startsWith('"') ? splitDelimited(nameLine)[0] : withoutTrailingCommas(nameLine).trim()

  // only rows after the header can hold quoted line breaks; blank lines become empty rows
  const rows = joinQuotedLines(lines.slice(h + 1), ',').map(({ text: row }) => (row.trim() ? splitDelimited(row) : []))
  // the first `-` row ends the shots
  const { shots, values, flags, footer } = readShotRows(rows, unitText, unit, (c) => c[0] === '-')

  const date = dateFromFooter(footer, warnings)
  checkFooter(footer, values, warnings)

  return buildChronoImport(
    'shotview-csv',
    {
      ...(date ? { date } : {}),
      device: { kind: 'doppler-radar', manufacturerName: 'Garmin' },
      strings: shots.length > 0 ? [{ shots }] : [],
      ...(flags.length > 0 ? { note: `ShotView bore flags: ${flags.join('; ')}` } : {}),
    },
    { labels: [name || undefined], warnings },
    options,
  )
}

/** The date row follows the last `-` row; its label depends on the phone's language. */
function dateFromFooter(footer: string[][], warnings: ChronoDiagnostic[]): string | undefined {
  const dash = footer.findLastIndex((cells) => cells[0] === '-')
  const text = dash < 0 ? undefined : footer[dash + 1]?.[1]
  if (!text) return undefined
  const date = monthNameDate(text)
  if (!date) warnings.push({ code: 'footerDateUnknown', params: { text } })
  return date
}

/** Footer statistics against the shots, as warnings; `at` names the worksheet. */
function checkFooter(
  footer: string[][],
  values: number[],
  warnings: ChronoDiagnostic[],
  at: { worksheet?: number } = {},
): void {
  warnStatistics({ rows: footer, rowLabels: footerLabels, readNumber: parseNumber }, values, {
    warnings,
    at,
  })
}

const dateLabels = ['DATE', 'DATUM']

/**
 * Garmin Xero ShotView XLSX export: one session, one string per worksheet with a ShotView header
 * row. The date row is found by its label, the first cell above the header.
 */
export function parseShotViewWorkbook(book: Workbook, options: WorkbookOptions = {}): ChronoImport {
  const warnings: ChronoDiagnostic[] = []
  const found: FoundWorksheet[] = []
  book.worksheets.forEach((sheet, k) => {
    const n = k + 1
    const h = sheet.rows.findIndex(isShotViewHeader)
    const headerCells = sheet.rows[h]
    if (headerCells === undefined) {
      warnings.push({ code: 'noShotViewHeader', params: { worksheet: n } })
      return
    }
    const after = sheet.rows.slice(h + 1)
    const dateRow = after.find((cells) => dateLabels.includes((cells[0] ?? '').toUpperCase()))
    const date = monthNameDate(dateRow?.[1] ?? '')
    const dateWarning: ChronoDiagnostic = !dateRow
      ? { code: 'footerDateMissing', params: { worksheet: n } }
      : { code: 'footerDateUnknown', params: { worksheet: n, text: dateRow[1] ?? '' } }
    found.push({
      position: n,
      ...(date ? { date } : { dateWarning }),
      read: (sheetWarnings): WorksheetString | undefined => {
        const unitText = bracketed(headerCells[1] ?? '')
        const unit = resolveUnit(unitText, options, sheetWarnings)
        const r = readShotRows(after, unitText, unit, workbookFooterStarts)
        if (r.shots.length === 0) return undefined
        checkFooter(r.footer, r.values, sheetWarnings, { worksheet: n })
        const label = sheet.rows.slice(0, h).flat().find(Boolean) || sheet.name
        return { shots: r.shots, flags: r.flags, label }
      },
    })
  })
  const s = collectWorksheetStrings(found, options, warnings)
  return buildChronoImport(
    'shotview-xlsx',
    {
      ...(s.date ? { date: s.date } : {}),
      device: { kind: 'doppler-radar', manufacturerName: 'Garmin' },
      strings: s.strings,
      ...(s.flags.length > 0 ? { note: `ShotView bore flags: ${s.flags.join('; ')}` } : {}),
    },
    { labels: s.labels, warnings },
    options,
  )
}
