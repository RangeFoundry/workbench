// LabRadar exports, the classic Report.csv and the LX export: a header row naming the muzzle velocity column, shot rows below it.
import type { ChronoShot } from '@rangefoundry/schema'
import { type ChronoDiagnostic, locatedError, refuse } from './diagnostics.ts'
import { buildChronoImport, type ChronoImport, type ChronoParserOptions } from './result.ts'
import { splitDelimited, splitLines } from './text.ts'
import { parseVelocity, resolveUnit, type VelocityUnit } from './units.ts'

const velocityColumns = ['V0', 'V0.00m']

/** The header row, the first naming a velocity column, with the delimiter it uses and that column, or undefined. */
function labRadarHeader(lines: string[]) {
  return lines
    .map((line, index) => {
      const delimiter = line.includes(';') ? ';' : ','
      const column = splitDelimited(line, delimiter).findIndex((c) => velocityColumns.includes(c))
      return { index, delimiter, column } as const
    })
    .find((h) => h.column >= 0)
}

/** The rows after the header that start with a shot number, up to the first other non-empty row; one without a velocity is skipped with a warning. */
function readShots(
  rows: { cells: string[]; row: number }[],
  column: number,
  velocity: { unitText: string | undefined; unit: VelocityUnit },
  warnings: ChronoDiagnostic[],
): ChronoShot[] {
  const shots: ChronoShot[] = []
  for (const { cells, row } of rows) {
    const cell = cells[column] ?? ''
    if (!/^\d+$/.test(cells[0] ?? '')) {
      if (shots.length > 0 && cells.some(Boolean)) break
    } else if (!cell) warnings.push({ code: 'noVelocity', params: { row } })
    else {
      try {
        shots.push({ velocity: parseVelocity(cell, velocity.unitText, velocity.unit) })
      } catch (e) {
        throw locatedError(e, { row })
      }
    }
  }
  return shots
}

/** True when a row names the velocity column `V0` or `V0.00m`. */
export const isLabRadar = (text: string): boolean => labRadarHeader(splitLines(text)) !== undefined

/**
 * Parses a LabRadar export into one string. The delimiter comes from the header row, the unit from
 * the `Units velocity` row above it; the shots are the rows below it that start with a shot number,
 * up to the first other row, so a statistics block is never read as shots.
 */
export function parseLabRadar(text: string, options: ChronoParserOptions = {}): ChronoImport {
  const lines = splitLines(text)
  const h = labRadarHeader(lines)
  if (!h) refuse('notLabRadar', { columns: velocityColumns })
  const unitRow = lines
    .slice(0, h.index)
    .map((l) => splitDelimited(l, h.delimiter))
    .find((cells) => cells[0]?.toLowerCase() === 'units velocity')
  const unitText = unitRow?.[1] || undefined
  const warnings: ChronoDiagnostic[] = []
  const unit = resolveUnit(unitText, options, warnings)
  const rows = lines
    .slice(h.index + 1)
    .map((l, i) => ({ cells: splitDelimited(l, h.delimiter), row: h.index + 2 + i }))
  const shots = readShots(rows, h.column, { unitText, unit }, warnings)
  return buildChronoImport(
    'labradar-csv',
    {
      device: { kind: 'doppler-radar', manufacturerName: 'LabRadar' },
      strings: shots.length > 0 ? [{ shots }] : [],
    },
    { labels: [undefined], warnings },
    options,
  )
}
