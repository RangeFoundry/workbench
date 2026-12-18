// The outside check of apps/docs/docs/models/validation.md: M3 on the measured loads of apps/cli/validation/measured-loads; it prints aggregates only
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { interior } from '@rangefoundry/ballistics'
import { conversions } from '@rangefoundry/schema'
import { z } from 'zod'
import { type InteriorModel, type Outcome, outcomes } from '../src/evaluate.ts'
import { isUsed, metricsOf, signedPressureError, signedVelocityError } from '../src/metrics.ts'
import { loadRecords } from '../src/records.ts'
import { csvRecords, type Row } from '../src/rows.ts'
import { splits } from '../src/split.ts'

/** The folder of the upstream files and their mapping. */
export const measuredFolder = join(import.meta.dirname, '../validation/measured-loads')

// * 1000, not / conversions.g.factor: the division lands one ulp below the exact 0.06479891 g
const grain = conversions.gr.factor * 1000

const mapping = z.strictObject({
  source: z.strictObject({ title: z.string(), url: z.url(), license: z.string() }),
  files: z.array(z.string()).min(1),
  cartridges: z.record(z.string(), z.string()),
  powders: z.record(z.string(), z.string()),
  caseVolumeGrains: z.record(z.string(), z.number().positive()),
})
type Mapping = z.infer<typeof mapping>

/** One upstream load: the columns the check reads, by the names of the source project's evaluation input; an empty cell is absent. */
const upstreamLoad = z
  .object({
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
    pressure_bar: z.coerce.number().positive().optional(),
  })
  .refine((l) => l.velocity_ms !== undefined || l.v_muzzle_ms !== undefined, {
    message: 'needs velocity_ms or v_muzzle_ms',
  })
type UpstreamLoad = z.infer<typeof upstreamLoad>

/** The loads of one upstream file, each with its file and line. */
function readLoads(folder: string, file: string) {
  const [head, ...body] = csvRecords(readFileSync(join(folder, file), 'utf8'), file)
  if (!head) return []
  return body.map(({ fields, line }) => {
    const cells = Object.fromEntries(head.fields.map((name, i) => [name, fields[i] === '' ? undefined : fields[i]]))
    const parsed = upstreamLoad.safeParse(cells)
    if (!parsed.success) throw new Error(`${file}:${line}: ${z.prettifyError(parsed.error)}`)
    return { file, line, load: parsed.data }
  })
}

/** Monolithic for the copper and brass bullet lines the loads name, else cup and core: it sets M3's start pressure. */
const structureOf = (name: string) => (/barnes|ttsx|fox|hdb/i.test(name) ? 'monolithic' : 'cup-and-core')

/** A records root with a stand-in bullet per load and a case capacity per cartridge the mapping gives a volume for. */
function standIns(loads: readonly { load: UpstreamLoad }[], map: Mapping) {
  const root = mkdtempSync(join(tmpdir(), 'measured-check-'))
  const source = { source: 'measured-check-source', kind: 'published' as const }
  const write = (kind: string, record: { id: string } & Record<string, unknown>) => {
    mkdirSync(join(root, kind), { recursive: true })
    writeFileSync(join(root, kind, `${record.id}.json`), JSON.stringify(record))
  }
  write('sources', { id: source.source, ...map.source })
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
      name: `Stand-in ${i} ${load.bullet}`,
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
  return loads.map(({ load, line }, i) => ({
    line,
    cartridge: map.cartridges[load.caliber] ?? load.caliber,
    bullet: `measured-check-bullet-${i}`,
    powder: map.powders[load.powder.toLowerCase()] ?? load.powder,
    charge: load.charge_g,
    // the refine of upstreamLoad guarantees one of the two
    velocity: load.velocity_ms ?? load.v_muzzle_ms ?? 0,
    ...(load.pressure_bar !== undefined && { pressure: load.pressure_bar, pressureBasis: 'transducer' }),
    barrel: load.barrel_mm,
    coal: load.col_mm,
  }))
}

/** A share as percent to one decimal; null for none. */
const round = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.round(x * 1000) / 10)

/** The mean of `values`; undefined without one. */
const mean = (values: readonly number[]) =>
  values.length === 0 ? undefined : values.reduce((s, v) => s + v, 0) / values.length

/** The rows, median and P90 of the absolute errors of {@link metricsOf}, with the mean signed error as bias, in percent. */
function groupOf(items: readonly Outcome[]) {
  const { rows, velocity, pressure } = metricsOf(items, null)
  const used = items.filter(isUsed)
  return {
    rows,
    velocity: velocity && {
      median: round(velocity.median),
      p90: round(velocity.p90),
      bias: round(mean(used.map(signedVelocityError))),
    },
    pressure: pressure && {
      rows: pressure.rows,
      median: round(pressure.median),
      p90: round(pressure.p90),
      bias: round(mean(used.flatMap((o) => signedPressureError(o) ?? []))),
    },
  }
}

/** The check of `rows` on `records` with `model`, every split: overall and per powder, the refused rows by reason in `rows.notUsed`. */
export function measuredCheck(rows: readonly Row[], records: ReturnType<typeof loadRecords>, model: InteriorModel) {
  const all = outcomes(rows, records, model, splits)
  const powders = [...new Set(all.map((o) => o.row.powder))].toSorted()
  return {
    notice: 'simulation, not load data' as const,
    overall: groupOf(all),
    byPowder: Object.fromEntries(powders.map((p) => [p, groupOf(all.filter((o) => o.row.powder === p))])),
  }
}

/** Reads the folder's mapping and files and runs {@link measuredCheck} on `recordRoots` plus the stand-ins. */
export function runMeasuredCheck(folder: string, recordRoots: readonly string[], model: InteriorModel = interior) {
  const map = mapping.parse(JSON.parse(readFileSync(join(folder, 'map.json'), 'utf8')))
  const loads = map.files.flatMap((file) => readLoads(folder, file))
  const root = standIns(loads, map)
  try {
    const records = loadRecords([...recordRoots, root])
    // a rejected stand-in would show as an unknown bullet or a missing capacity
    if (records.issues > 0) throw new Error(`${records.issues} problem(s) in the records or the stand-ins`)
    return measuredCheck(rowsOf(loads, map), records, model)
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
