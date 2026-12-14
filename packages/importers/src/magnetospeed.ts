// MagnetoSpeed exports: the LOG.CSV of the V3 and Sporter and the XFR app export, one block per series from a `Series` row to a `----` row.
import type { ChronoShot } from '@rangefoundry/schema'
import { type ChronoDiagnostic, locatedError, refuse } from './diagnostics.ts'
import { buildChronoImport, type ChronoImport, type ChronoParserOptions } from './result.ts'
import { splitDelimited, splitLines } from './text.ts'
import { parseVelocity, resolveUnit } from './units.ts'

/** A `Series, <number or date>, Shots:, <count>` row, which starts a series. */
const isSeriesRow = (cells: string[]) => cells[0] === 'Series' && cells[2] === 'Shots:'

interface Series {
  label: string | undefined
  shots: ChronoShot[]
}

/** Reads a row of series `s` (line `row`): its `Notes` row names it, a row starting with a whole number is a shot. */
function readSeriesRow(
  s: Series,
  { cells, row }: { cells: string[]; row: number },
  options: ChronoParserOptions,
  warnings: ChronoDiagnostic[],
): void {
  if (cells[0] === 'Notes' && cells[1]) s.label = cells[1]
  if (!/^\d+$/.test(cells[0] ?? '')) return
  const end = cells.findLastIndex(Boolean)
  const [velocity = '', unitText] = cells.slice(end - 1, end + 1)
  try {
    const unit = resolveUnit(unitText, options, warnings)
    s.shots.push({ velocity: parseVelocity(velocity, unitText, unit) })
  } catch (e) {
    throw locatedError(e, { row })
  }
}

/** True when a row starts a MagnetoSpeed series. */
export const isMagnetoSpeed = (text: string): boolean => splitLines(text).some((l) => isSeriesRow(splitDelimited(l)))

/**
 * Parses a MagnetoSpeed export into one string per series with shots, labeled by its `Notes` row,
 * else by its series number. A shot row starts with a whole number and ends in the velocity and its
 * unit (`1, 1, 3142, ft/sec` on the V3, `1,2801,ft/s` from the XFR app).
 */
export function parseMagnetoSpeed(text: string, options: ChronoParserOptions = {}): ChronoImport {
  const rows = splitLines(text).map((l) => splitDelimited(l))
  if (!rows.some(isSeriesRow)) refuse('notMagnetoSpeed', { names: ['Series', 'Shots:'] })
  const warnings: ChronoDiagnostic[] = []
  const series: Series[] = []
  let current: Series | undefined
  rows.forEach((cells, i) => {
    if (isSeriesRow(cells)) {
      // the V3 numbers its series; the XFR app writes a date there and names the series in `Notes`
      current = { label: /^\d+$/.test(cells[1] ?? '') ? `Series ${cells[1]}` : undefined, shots: [] }
      series.push(current)
    } else if (cells.some((c) => c.startsWith('----'))) current = undefined
    else if (current) readSeriesRow(current, { cells, row: i + 1 }, options, warnings)
  })
  // a deleted series keeps its block without shots
  const kept = series.filter((s) => s.shots.length > 0)
  return buildChronoImport(
    'magnetospeed-csv',
    {
      device: { kind: 'magnetic', manufacturerName: 'MagnetoSpeed' },
      strings: kept.map((s) => ({ shots: s.shots })),
    },
    { labels: kept.map((s) => s.label), warnings },
    options,
  )
}
