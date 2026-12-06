// LabRadar exports, the classic Report.csv and the LX export: a header row naming the muzzle velocity column, shot rows below it.
import type { ChronoShot } from '@rangefoundry/schema'
import { type ChronoDiagnostic, refuse } from './diagnostics.ts'
import { buildChronoImport, type ChronoImport, type ChronoParserOptions } from './result.ts'
import { splitDelimited, splitLines } from './text.ts'
import { parseVelocity, resolveUnit } from './units.ts'

const velocityColumns = ['V0', 'V0.00m']

/** The header row, the first naming a velocity column, with the delimiter it uses and that column, or undefined. */
function labRadarHeader(lines: string[]) {
  for (const [index, line] of lines.entries()) {
    const delimiter = line.includes(';') ? ';' : ','
    const column = splitDelimited(line, delimiter).findIndex((c) => velocityColumns.includes(c))
    if (column >= 0) return { index, delimiter, column } as const
  }
  return undefined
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
  const shots: ChronoShot[] = []
  for (const line of lines.slice(h.index + 1)) {
    if (!line.trim()) continue
    const cells = splitDelimited(line, h.delimiter)
    if (/^\d+$/.test(cells[0] ?? '')) {
      shots.push({ velocity: parseVelocity(cells[h.column] ?? '', unitText, unit) })
    } else if (shots.length > 0) break
  }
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
