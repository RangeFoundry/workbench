// Tables out of delimited text, JSON lists and worksheet rows: cell text, the header row, numbers in either decimal mark.

import type { ReaderDiagnostic } from './diagnostics.ts'
import { maxCells, maxColumn } from './limits.ts'

/** A table of cell text: the header and the data rows. */
export interface Table {
  /** Header cells, or `Column A`, `Column B`, ... when the first row holds numbers. */
  header: string[]
  hasHeader: boolean
  /** Data rows of cell text, each as long as the header. */
  rows: string[][]
}

/**
 * Why a text or rows are no table: below two columns, more than `max` columns or cells, a header
 * without rows, JSON that does not parse or is no list of objects, or no delimiter. The app words it.
 */
export type TableReadDiagnostic = ReaderDiagnostic<
  | 'noTwoColumns'
  | 'tooManyColumns'
  | 'tooManyCells'
  | 'headerOnly'
  | 'jsonMalformed'
  | 'jsonNotTable'
  | 'noDelimiter'
>

/** A table, or the refusal that says why the input is none. */
export type TableRead = { table: Table } | { refusal: TableReadDiagnostic }

const refused = (
  code: TableReadDiagnostic['code'],
  params: TableReadDiagnostic['params'] = {},
): TableRead => ({ refusal: { code, params } })

type TableDelimiter = ',' | ';' | '\t'

/** The text of a quoted cell from `from`, after its opening quote, and the position after its closing quote (`""` is a quote). */
function readQuoted(text: string, from: number): { cell: string; next: number } {
  let cell = ''
  let i = from
  while (i < text.length) {
    const c = text.charAt(i)
    if (c === '"' && text.charAt(i + 1) === '"') {
      cell += '"'
      i += 2
    } else if (c === '"') return { cell, next: i + 1 }
    else {
      cell += c
      i++
    }
  }
  return { cell, next: i }
}

const spaceOrTab = /^[ \t]$/

const isBlank = (row: string[]) => row.every((x) => x.trim() === '')

/** The length of the line break at `i`: 2 for CR LF, else 1. */
const lineBreakLength = (text: string, i: number) =>
  text.charAt(i) === '\r' && text.charAt(i + 1) === '\n' ? 2 : 1

/** A quoted cell may follow spaces and span lines, blank rows are left out; cells past `maxColumn + 1` in a row are dropped and splitting stops past `maxCells` cells, enough for the size refusal. */
function splitRows(text: string, delimiter: TableDelimiter): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  // Whether `cell` holds only spaces and tabs, kept as it grows so a quote does not rescan it.
  let blank = true
  let cells = 0
  let droppedFilled = false
  let i = 0
  const endCell = () => {
    if (row.length <= maxColumn) row.push(cell)
    else if (cell.trim() !== '') droppedFilled = true
    cell = ''
    blank = true
  }
  /** Ends the row; the number of its cells when it is kept, else 0. */
  const endRow = () => {
    endCell()
    const kept = droppedFilled || !isBlank(row)
    if (kept) rows.push(row)
    const count = kept ? row.length : 0
    row = []
    droppedFilled = false
    return count
  }
  while (i < text.length && cells <= maxCells) {
    const c = text.charAt(i)
    if (c === '"' && blank) {
      const q = readQuoted(text, i + 1)
      cell = q.cell
      blank = /^[ \t]*$/.test(cell)
      i = q.next
    } else if (c === delimiter) {
      endCell()
      i++
    } else if (c === '\n' || c === '\r') {
      cells += endRow()
      i += lineBreakLength(text, i)
    } else {
      cell += c
      blank &&= spaceOrTab.test(c)
      i++
    }
  }
  endRow()
  return rows
}

/** The one that gives most rows as wide as the first, which must be two cells or more and repeat in a second row; none when no delimiter makes a table; tab is tried first and wins a tie, as cell text holds commas far more often than tabs. */
function detectDelimiter(text: string): TableDelimiter | undefined {
  const sample = text.slice(0, 20_000)
  let best: { d: TableDelimiter; score: number } | undefined
  for (const d of ['\t', ',', ';'] as const) {
    const rows = splitRows(sample, d).slice(0, 30)
    const width = rows[0]?.length ?? 0
    const same = rows.filter((r) => r.length === width).length
    if (width < 2 || same < 2) continue
    const score = same * width
    if (!best || score > best.score) best = { d, score }
  }
  return best?.d
}

const numberLike = /^[+-]?(\d+([.,]\d+)?|[.,]\d+)$/

/** Letters of a spreadsheet column: 0 is A, 26 is AA. */
function columnLetters(i: number): string {
  let letters = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters
  return letters
}

/** The refusal of a table of `width` columns and `rows` rows beyond the size the readers take. */
function tooLarge(width: number, rows: number): TableRead | undefined {
  if (width > maxColumn) return refused('tooManyColumns', { max: maxColumn })
  if (width * rows > maxCells) return refused('tooManyCells', { max: maxCells })
  return undefined
}

/**
 * A table from rows of cell text, such as the rows of a worksheet; the first row is the header
 * unless most of its cells are numbers. Refused below two columns or without data rows.
 */
export function tableOfRows(raw: string[][]): TableRead {
  const width = raw.reduce((m, r) => Math.max(m, r.length), 0)
  if (width < 2) return refused('noTwoColumns')
  const large = tooLarge(width, raw.length)
  if (large) return large
  const padded = raw.map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? '').trim()))
  const first = padded[0] ?? []
  const filled = first.filter((c) => c !== '')
  const hasHeader =
    filled.length > 0 && filled.filter((c) => numberLike.test(c)).length * 2 < filled.length
  const header = hasHeader
    ? first.map((c, i) => c || `Column ${columnLetters(i)}`)
    : first.map((_, i) => `Column ${columnLetters(i)}`)
  const rows = hasHeader ? padded.slice(1) : padded
  return rows.length === 0 ? refused('headerOnly') : { table: { header, hasHeader, rows } }
}

/** The text of a JSON value in a cell: empty for none, JSON for an object or a list, else its text. */
function jsonCellText(v: unknown): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return v === null || v === undefined ? '' : JSON.stringify(v)
}

/** A table from a JSON list of objects: the keys of all objects as columns. Undefined for no such list. */
function tableOfObjects(list: unknown): TableRead | undefined {
  if (!Array.isArray(list)) return undefined
  const objects = list.filter(
    (x): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x),
  )
  if (objects.length === 0 || objects.length !== list.length) return undefined
  const keys = [...new Set(objects.flatMap((o) => Object.keys(o)))]
  if (keys.length < 2) return undefined
  const large = tooLarge(keys.length, objects.length)
  if (large) return large
  return {
    table: {
      header: keys,
      hasHeader: true,
      rows: objects.map((o) =>
        keys.map((k) => jsonCellText(Object.hasOwn(o, k) ? o[k] : undefined)),
      ),
    },
  }
}

/**
 * The table of a text: a JSON list of objects, or delimited text (comma, semicolon or tab) with
 * two or more rows of equal width. Otherwise the refusal's code names the cause.
 */
export function readTable(raw: string): TableRead {
  const text = raw.replace(/^\uFEFF/, '')
  if (/^\s*[[{]/.test(text)) {
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      return refused('jsonMalformed')
    }
    return tableOfObjects(json) ?? refused('jsonNotTable')
  }
  const delimiter = detectDelimiter(text)
  if (!delimiter) return refused('noDelimiter')
  return tableOfRows(splitRows(text, delimiter))
}

const opening = '([{'
const closing = ')]}'

/** Each bracketed part on one line replaced by a space, from an opening bracket to the next closing one of any kind; linear time. */
function withoutBrackets(text: string): string {
  let out = ''
  let open: string | undefined
  for (const c of text) {
    if (open === undefined) {
      if (opening.includes(c)) open = c
      else out += c
    } else if (closing.includes(c)) {
      out += ' '
      open = undefined
    } else if ('\n\r\u2028\u2029'.includes(c)) {
      out += open + c
      open = undefined
    } else open += c
  }
  return out + (open ?? '')
}

/** The trimmed text inside the first brackets that hold any, their last character when they hold only white space; linear time. */
function firstBracketed(text: string): string | undefined {
  let open = -1
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i)
    if (open < 0) {
      if (opening.includes(c)) open = i
    } else if (closing.includes(c)) {
      if (i > open + 1) return text.slice(open + 1, i).trim() || text.charAt(i - 1)
      open = -1
    }
  }
  return undefined
}

/** The header as words: lower case, accents and umlauts folded, units in brackets removed. */
export function headerWords(header: string): string[] {
  return withoutBrackets(header)
    .toLowerCase()
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** The unit word a header carries in brackets or after a slash, underscore or space, lower case; undefined for none. */
export function headerUnit(header: string): string | undefined {
  const bracket = firstBracketed(header)
  const tail = /[_/ ]([a-z]{1,6})$/i.exec(header)?.[1]
  return (bracket ?? tail)?.toLowerCase()
}

/** Whole text of a number whose integer part is grouped in threes by the mark that is not `decimal`. */
const grouped = {
  '.': /^[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?(e[+-]?\d+)?$/i,
  ',': /^[+-]?[1-9]\d{0,2}(\.\d{3})+(,\d*)?(e[+-]?\d+)?$/i,
}

/** A number in text with `decimal` as its mark: spaces, and the other mark between groups of three digits, are grouping. Undefined for no finite number. */
export function readNumber(text: string, decimal: '.' | ','): number | undefined {
  const t = text.trim().replace(/[\s ']/g, '')
  if (t === '') return undefined
  const group = decimal === '.' ? ',' : '.'
  if (t.includes(group) && !grouped[decimal].test(t)) return undefined
  const plain = t.replaceAll(group, '').replace(decimal, '.')
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(plain)) return undefined
  const n = Number(plain)
  return Number.isFinite(n) ? n : undefined
}

/** The decimal mark of a column from its cells, and whether a cell could also read as a grouped integer. */
export function guessDecimal(cells: string[]): { decimal: '.' | ','; ambiguous: boolean } {
  let comma = 0
  let point = 0
  let ambiguous = false
  for (const c of cells) {
    const t = c.trim()
    if (/^[+-]?\d+,\d+$/.test(t)) {
      comma++
      if (/^[+-]?\d{1,3},\d{3}$/.test(t)) ambiguous = true
    } else if (/^[+-]?\d*\.\d+$/.test(t)) point++
    else if (/^[+-]?\d{1,3}(\.\d{3})+,\d+$/.test(t)) comma++
  }
  return { decimal: comma > point ? ',' : '.', ambiguous: ambiguous && comma > 0 && point === 0 }
}
