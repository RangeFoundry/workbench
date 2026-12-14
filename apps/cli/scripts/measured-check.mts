// The outside check of apps/docs/docs/models/validation.md: M3 on ChamberSim Reloaded's measured loads; it prints aggregates only
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { interior } from '@rangefoundry/ballistics'
import { percentile } from '@rangefoundry/statistics'
import { z } from 'zod'
import { type InteriorModel, type Outcome, outcomes } from '../src/evaluate.ts'
import { isUsed, signedPressureError, signedVelocityError } from '../src/metrics.ts'
import { loadRecords } from '../src/records.ts'
import { csvRecords, type Row } from '../src/rows.ts'
import { splits } from '../src/split.ts'

/** The folder of the upstream files and their mapping. */
export const measuredFolder = join(import.meta.dirname, '../validation/chambersim-measured')

const grain = 0.06479891

const mapping = z.strictObject({
  source: z.strictObject({ title: z.string(), url: z.url(), license: z.string() }),
  files: z.array(z.string()).min(1),
  cartridges: z.record(z.string(), z.string()),
  powders: z.record(z.string(), z.string()),
  caseVolumeGrains: z.record(z.string(), z.number().positive()),
})
type Mapping = z.infer<typeof mapping>

/** One upstream load: the columns the check reads, by the names of ChamberSim Reloaded's `csr_eval` input. */
const upstreamLoad = z.object({
  powder: z.string().min(1),
  caliber: z.string().min(1),
  bullet: z.string().min(1),
  bullet_gr: z.coerce.number().positive(),
  bullet_dia_mm: z.coerce.number().positive(),
  bullet_len_mm: z.coerce.number().positive(),
  tail_type: z.string().optional(),
  col_mm: z.coerce.number().positive(),
  barrel_mm: z.coerce.number().positive(),
  charge_g: z.coerce.number().positive(),
  velocity_ms: z.coerce.number().positive().optional(),
  v_muzzle_ms: z.coerce.number().positive().optional(),
  pressure_bar: z.string().optional(),
})
type UpstreamLoad = z.infer<typeof upstreamLoad>

/** The loads of one upstream file, each with its file and line. */
function readLoads(folder: string, file: string) {
  const [head, ...body] = csvRecords(readFileSync(join(folder, file), 'utf8'), file)
  if (!head) return []
  return body.map(({ fields, line }) => ({
    file,
    line,
    load: upstreamLoad.parse(Object.fromEntries(head.fields.map((name, i) => [name, fields[i]]))),
  }))
}

/** Monolithic for the copper and brass bullet lines the loads name, else cup and core: it sets M3's start pressure. */
const structureOf = (name: string) => (/barnes|ttsx|fox|hdb|gmx|e-tip|mftx/i.test(name) ? 'monolithic' : 'cup-and-core')

/** A records root with a stand-in bullet per load and a case capacity per cartridge the mapping gives a volume for. */
function standIns(loads: readonly { load: UpstreamLoad }[], map: Mapping) {
  const root = mkdtempSync(join(tmpdir(), 'measured-check-'))
  const source = { ...map.source, kind: 'published' as const }
  const write = (kind: string, record: { id: string } & Record<string, unknown>) => {
    mkdirSync(join(root, kind), { recursive: true })
    writeFileSync(join(root, kind, `${record.id}.json`), JSON.stringify(record))
  }
  for (const [cartridge, grains] of Object.entries(map.caseVolumeGrains))
    write('capacities', {
      id: `measured-check-${cartridge}`,
      origin: 'catalogue',
      cartridge: `catalogue:${cartridge}`,
      waterCapacity: { value: grains * grain, raw: `${grains} gr H2O` },
      provenance: { kind: 'published', sources: [{ ...source, fields: ['waterCapacity'] }] },
    })
  loads.forEach(({ load }, i) =>
    write('bullets', {
      id: `measured-check-bullet-${i}`,
      manufacturer: 'hornady',
      productNumber: `MEASURED${i}`,
      name: `Stand-in ${load.bullet}`,
      diameter: { value: load.bullet_dia_mm },
      mass: { value: load.bullet_gr * grain },
      length: { value: load.bullet_len_mm },
      ...(load.tail_type === '2' && { base: { type: 'boat-tail' } }),
      construction: { raw: load.bullet, structure: structureOf(load.bullet) },
      provenance: { kind: 'published', sources: [source] },
    }),
  )
  return root
}

/** The rows of the loads, records by the mapping's ids; an unmapped name is kept, so the row counts as unknown. */
function rowsOf(loads: readonly { load: UpstreamLoad; line: number }[], map: Mapping): Row[] {
  return loads.map(({ load, line }, i) => {
    const pressure = Number(load.pressure_bar)
    return {
      line,
      cartridge: map.cartridges[load.caliber] ?? load.caliber,
      bullet: `measured-check-bullet-${i}`,
      powder: map.powders[load.powder.toLowerCase()] ?? load.powder,
      charge: load.charge_g,
      velocity: load.velocity_ms ?? load.v_muzzle_ms ?? Number.NaN,
      ...(pressure > 0 && { pressure, pressureBasis: 'transducer' }),
      barrel: load.barrel_mm,
      coal: load.col_mm,
    }
  })
}

/** A share as percent to one decimal; null for none. */
const round = (x: number | undefined) => (x === undefined ? null : Math.round(x * 1000) / 10)

/** Median and 90th percentile of the absolute errors and their mean as bias, in percent; null without a row. */
function errors(values: readonly number[]) {
  if (values.length === 0) return null
  const sorted = values.map((v) => Math.abs(v)).toSorted((a, b) => a - b)
  return {
    rows: values.length,
    median: round(percentile(sorted, 0.5)),
    p90: round(percentile(sorted, 0.9)),
    bias: round(values.reduce((s, v) => s + v, 0) / values.length),
  }
}

/** Velocity and pressure errors of the used outcomes. */
function groupOf(items: readonly Outcome[]) {
  const used = items.filter(isUsed)
  const pressures = used.flatMap((o) => signedPressureError(o) ?? [])
  return { loads: items.length, velocity: errors(used.map(signedVelocityError)), pressure: errors(pressures) }
}

/** The check of `rows` on `records` with `model`, every split: overall, per powder, and the rows the model refused by reason. */
export function measuredCheck(rows: readonly Row[], records: ReturnType<typeof loadRecords>, model: InteriorModel) {
  const all = outcomes(rows, records, model, splits)
  const refused: Record<string, number> = {}
  for (const o of all)
    if ('reason' in o.prediction) refused[o.prediction.reason] = (refused[o.prediction.reason] ?? 0) + 1
  const powders = [...new Set(all.map((o) => o.row.powder))].toSorted()
  return {
    notice: 'simulation, not load data' as const,
    overall: groupOf(all),
    byPowder: Object.fromEntries(powders.map((p) => [p, groupOf(all.filter((o) => o.row.powder === p))])),
    refused,
  }
}

/** Reads the folder's mapping and files and runs {@link measuredCheck} on `recordRoots` plus the stand-ins. */
export function runMeasuredCheck(folder: string, recordRoots: readonly string[], model: InteriorModel = interior) {
  const map = mapping.parse(JSON.parse(readFileSync(join(folder, 'map.json'), 'utf8')))
  const loads = map.files.flatMap((file) => readLoads(folder, file))
  const root = standIns(loads, map)
  try {
    return measuredCheck(rowsOf(loads, map), loadRecords([...recordRoots, root]), model)
  } finally {
    rmSync(root, { recursive: true })
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { folder: { type: 'string' }, records: { type: 'string', multiple: true } },
  })
  console.log(JSON.stringify(runMeasuredCheck(values.folder ?? measuredFolder, values.records ?? []), null, 2))
}
