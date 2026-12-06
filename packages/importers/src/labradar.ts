// LabRadar exports, the classic Report.csv and the LX export: a header row naming the muzzle velocity column, shot rows below it.
import type { ChronoShot } from '@rangefoundry/schema'
import { type ChronoDiagnostic, refuse } from './diagnostics.ts'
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

/** The rows after the header that start with a shot number, up to the first other non-empty row. */
function readShots(
  rows: string[][],
  column: number,
  unitText: string | undefined,
  unit: VelocityUnit,
): ChronoShot[] {
  const shots: ChronoShot[] = []
  for (const cells of rows) {
    if (/^\d+$/.test(cells[0] ?? '')) {
      shots.push({ velocity: parseVelocity(cells[column] ?? '', unitText, unit) })
    } else if (shots.length > 0 && cells.some(Boolean)) break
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
  const rows = lines.slice(h.index + 1).map((l) => splitDelimited(l, h.delimiter))
  const shots = readShots(rows, h.column, unitText, unit)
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
