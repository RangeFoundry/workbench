// ProChrono exports of Competition Electronics (Digital USB software, Digital Link app): a `Shot List` header row, then one row per shot of every string.
import type { ChronoShot } from '@rangefoundry/schema'
import { type ChronoDiagnostic, locatedError, refuse } from './diagnostics.ts'
import { buildChronoImport, type ChronoImport, type ChronoParserOptions } from './result.ts'
import { splitDelimited, splitLines, yearFirstDate } from './text.ts'
import { parseVelocity, resolveUnit } from './units.ts'
import { commonDate } from './worksheet-strings.ts'

const isHeaderRow = (cells: string[]) => cells[0] === 'Shot List'

/** A shot row: at least nine cells, a whole shot number in the second. */
const isShotRow = (cells: string[]) => cells.length >= 9 && !isHeaderRow(cells) && /^\d+$/.test(cells[1] ?? '')

interface ProChronoString {
  label: string
  date: string | undefined
  shots: ChronoShot[]
}

/** The string of a shot row: the last one, or a new one from shot 1. */
function stringOf(strings: ProChronoString[], cells: string[]): ProChronoString {
  const last = strings.at(-1)
  if (last && Number(cells[1]) !== 1) return last
  // only a year-first date is read: the day and month order of the others is unknown
  const s = { label: cells[0] ?? '', date: yearFirstDate(cells[8]?.split(' ')[0] ?? ''), shots: [] }
  strings.push(s)
  return s
}

/** True when a row is the `Shot List` header row. */
export const isProChrono = (text: string): boolean => splitLines(text).some((l) => isHeaderRow(splitDelimited(l)))

/**
 * Parses a ProChrono export into one string per run of shot rows: a row of at least nine cells with
 * the string name, the shot number (1 starts a string), the velocity and, in the ninth cell, the date
 * and time. The file names no velocity unit, so the caller names it.
 */
export function parseProChrono(text: string, options: ChronoParserOptions = {}): ChronoImport {
  const lines = splitLines(text)
  if (!lines.some((l) => isHeaderRow(splitDelimited(l)))) refuse('notProChrono', { header: 'Shot List' })
  const warnings: ChronoDiagnostic[] = []
  const unit = resolveUnit(undefined, options, warnings)
  const strings: ProChronoString[] = []
  lines.forEach((line, i) => {
    const cells = splitDelimited(line)
    if (!isShotRow(cells)) return
    try {
      stringOf(strings, cells).shots.push({ velocity: parseVelocity(cells[2] ?? '', undefined, unit) })
    } catch (e) {
      throw locatedError(e, { row: i + 1 })
    }
  })
  const date = commonDate(
    strings.map((s) => s.date),
    undefined,
    warnings,
  )
  return buildChronoImport(
    'prochrono-csv',
    {
      ...(date ? { date } : {}),
      device: { kind: 'optical', manufacturerName: 'Competition Electronics' },
      strings: strings.map((s) => ({ shots: s.shots })),
    },
    { labels: strings.map((s) => s.label || undefined), warnings },
    options,
  )
}
