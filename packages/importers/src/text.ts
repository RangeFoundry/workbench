// Text of export files: bytes to text, lines, cells, numbers and dates.
import { refuseFile } from './diagnostics.ts'

/**
 * UTF-16 LE after FF FE, UTF-16 BE after FE FF, else UTF-8, all strict: other encodings (Windows-1252
 * from spreadsheets) and damaged text throw, so labels and reasons never hold replacement
 * characters. A UTF-8 byte order mark stays as U+FEFF; the parsers remove it.
 */
export function decodeText(bytes: Uint8Array): string {
  const utf16 = utf16Order(bytes)
  if (utf16 && bytes.length % 2 !== 0) refuseFile('utf16OddBytes')
  const decoder = new TextDecoder(utf16 ?? 'utf-8', { fatal: true, ignoreBOM: true })
  try {
    return decoder.decode(utf16 ? bytes.subarray(2) : bytes)
  } catch {
    return refuseFile('notUnicodeText')
  }
}

/** The UTF-16 byte order the byte order mark at the start gives, or undefined. */
function utf16Order(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le'
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be'
  return undefined
}

/** True for a character skipped before a cell: a space, or a tab unless tabs delimit. */
const skippedBefore = (c: string | undefined, delimiter: string) => c === ' ' || (c === '\t' && delimiter !== '\t')

/** The text of a quoted cell from `from`, after its opening quote, and the position after its closing quote. */
function readQuoted(line: string, from: number): { cell: string; next: number } {
  let cell = ''
  let i = from
  while (i < line.length && !(line[i] === '"' && line[i + 1] !== '"')) {
    if (line[i] === '"') i++
    cell += line[i++]
  }
  return { cell, next: i + 1 }
}

/** Quotes may follow spaces, `""` is a quote inside a quoted cell, and text between a closing quote and the delimiter is kept; tabs before a cell are skipped only when the delimiter is not a tab. */
export function splitDelimited(line: string, delimiter: ',' | ';' | '\t' = ','): string[] {
  const cells: string[] = []
  let i = 0
  let end: number
  do {
    while (skippedBefore(line[i], delimiter)) i++
    let cell = ''
    if (line[i] === '"') {
      const quoted = readQuoted(line, i + 1)
      cell = quoted.cell
      i = quoted.next
    }
    end = line.indexOf(delimiter, i)
    cell += line.slice(i, end < 0 ? line.length : end)
    i = end + 1
    cells.push(cell.trim())
  } while (end >= 0)
  return cells
}

/** Whether `line` ends inside a quoted cell as `splitDelimited` reads it, given whether it starts in one. */
function endsInQuote(line: string, delimiter: string, open: boolean): boolean {
  let quoted = open
  let cellStart = !open
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted && c === '"' && line[i + 1] === '"') i++
    else if (quoted) quoted = c !== '"'
    else if (c === delimiter) cellStart = true
    else if (!(cellStart && skippedBefore(c, delimiter))) {
      quoted = cellStart && c === '"'
      cellStart = false
    }
  }
  return quoted
}

/** Joined where a quoted cell holds a line break, each with the index of its first line, so `splitDelimited` reads the joined text as one row; a quote that never closes joins nothing. */
export function joinQuotedLines(lines: string[], delimiter: ',' | ';' | '\t'): { text: string; index: number }[] {
  const joined: { text: string; index: number }[] = []
  let start = 0
  let open = false
  for (const [n, line] of lines.entries()) {
    open = endsInQuote(line, delimiter, open)
    if (open) continue
    joined.push({ text: lines.slice(start, n + 1).join('\n'), index: start })
    start = n + 1
  }
  for (let n = start; n < lines.length; n++) joined.push({ text: lines[n] ?? '', index: n })
  return joined
}

/** Lines without byte order marks or NUL characters, which exports carry in varying places. */
export function splitLines(text: string): string[] {
  return text
    .replaceAll('﻿', '')
    .replaceAll('\0', '')
    .split(/\r\n|\r|\n/)
}

/** A decimal point or a decimal comma; NaN for anything else, including a lone comma before exactly three digits (`2,800`), which may be a thousands separator, and a digit run too long for a finite number. */
export function parseNumber(text: string): number {
  const t = text.trim()
  if (t.includes(',') && t.includes('.')) return Number.NaN
  if (/^[+-]?\d{1,3},\d{3}$/.test(t)) return Number.NaN
  const s = t.replace(',', '.')
  const n = /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : Number.NaN
  return Number.isFinite(n) ? n : Number.NaN
}

/** The lone mark is always the decimal mark: a point or a comma (`0,125`) and an optional exponent (`1.0E-05`); NaN for both marks or anything else (`0x10`, `Infinity`, empty). */
export function readDecimal(text: string): number {
  const t = text.trim()
  if (t.includes(',') && t.includes('.')) return Number.NaN
  const s = t.replace(',', '.')
  return /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s) ? Number(s) : Number.NaN
}

/** Text from the first `(` to the last `)` when it is not empty, else undefined; linear time. */
export function bracketed(text: string): string | undefined {
  const a = text.indexOf('(')
  const b = text.lastIndexOf(')')
  return a >= 0 && b > a + 1 ? text.slice(a + 1, b) : undefined
}

/** The text without the commas that end it and the white space after them; linear time. */
export function withoutTrailingCommas(text: string): string {
  let end = text.trimEnd().length
  while (end > 0 && text[end - 1] === ',') end--
  return text.slice(0, end)
}

/** Seconds as minutes with up to two decimals, `90.5 min`. */
export const formatMinutes = (seconds: number) => `${Number((seconds / 60).toFixed(2))} min`

export function isoDate(year: number, month: number, day: number): string | undefined {
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return undefined
  }
  return d.toISOString().slice(0, 10)
}

const months: Record<string, number> = {}
for (const names of [
  'january february march april may june july august september october november december',
  'jan feb mar apr may jun jul aug sep oct nov dec',
  'januar februar m\u00E4rz april mai juni juli august september oktober november dezember',
]) {
  names.split(' ').forEach((name, i) => {
    months[name] = i + 1
  })
}

/** Dates with a month name, such as `April 6, 2026 at 1:36 PM`, `Sep 12 2026` or `8. Februar 2026 um 10:08`; English and German month names, English abbreviations, only. */
export function monthNameDate(text: string): string | undefined {
  const words =
    text
      .replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ')
      .toLowerCase()
      .match(/\p{L}+|\d+/gu) ?? []
  const month = words.map((w) => months[w]).find((m) => m !== undefined)
  const year = words.find((w) => /^\d{4}$/.test(w))
  const day = words.find((w) => /^\d{1,2}$/.test(w))
  return month && year && day ? isoDate(Number(year), month, Number(day)) : undefined
}

/** Year-first dates only (2026-03-05, 2026/3/5); day-month order is never guessed. */
export function yearFirstDate(text: string): string | undefined {
  const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text.trim())
  return m ? isoDate(Number(m[1]), Number(m[2]), Number(m[3])) : undefined
}
