import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { interior } from '@rangefoundry/ballistics'
import { type InteriorModel, predict } from '../src/evaluate.ts'
import { loadRecords, type Records } from '../src/records.ts'
import type { Row, SourceClass } from '../src/rows.ts'

const csrSuffix = '-chambersim-reloaded'

function stripCsrDefault(path: string): string | undefined {
  const text = readFileSync(path, 'utf8')
  if (!text.includes(csrSuffix)) return undefined
  const record = JSON.parse(text) as { defaults?: Record<string, unknown> }
  if (typeof record.defaults?.capacity !== 'string' || !record.defaults.capacity.endsWith(csrSuffix)) return undefined
  const rest = Object.fromEntries(Object.entries(record.defaults).filter(([k]) => k !== 'capacity'))
  if (Object.keys(rest).length > 0) record.defaults = rest
  else delete record.defaults
  return `${JSON.stringify(record, null, 2)}\n`
}

function copyKindDir(srcDir: string, dstDir: string, kind: string) {
  mkdirSync(dstDir)
  for (const file of readdirSync(srcDir)) {
    if (file === 'chambersim-reloaded-calibers.json' || file.endsWith(`${csrSuffix}.json`)) continue
    const src = join(srcDir, file)
    const dst = join(dstDir, file)
    const stripped = kind === 'cartridges' && file.endsWith('.json') ? stripCsrDefault(src) : undefined
    if (stripped !== undefined) writeFileSync(dst, stripped)
    else copyFileSync(src, dst)
  }
}

// Isolate synthetic CLI fixtures in tmpfs once per catalog state to avoid VirtioFS contention.
function catalogFixtureRoot(): string {
  const srcRoot = join(import.meta.dirname, '../../../packages/catalog/records')
  const key = createHash('sha256')
    .update(readdirSync(join(srcRoot, 'capacities')).join('\n'))
    .digest('hex')
    .slice(0, 16)
  const target = join(tmpdir(), `cli-fixture-catalog-v1-${key}`)
  if (existsSync(target)) return target
  const staging = mkdtempSync(join(tmpdir(), 'cli-fixture-build-'))
  for (const kind of readdirSync(srcRoot)) copyKindDir(join(srcRoot, kind), join(staging, kind), kind)
  try {
    renameSync(staging, target)
  } catch {
    rmSync(staging, { recursive: true, force: true })
  }
  return target
}

/** The invented test records of `@rangefoundry/test-kit`: makers, bullets, powders and a cartridge. */
export const fixtureRoot = join(import.meta.dirname, '../../../tooling/test-kit/records')
/** This package's synthetic root: case capacities and more powders of the fixture maker. */
export const cliRoot = join(import.meta.dirname, 'fixtures/records')
/** The records of the data package, then the two test roots. */
export const recordRoots = [catalogFixtureRoot(), fixtureRoot, cliRoot]

export const records = loadRecords(recordRoots)

/** A new records root with one estimated capacity (provenance derived) of `cartridge`, first by id. */
export function rootWithEstimate(cartridge: string, value: number) {
  const root = mkdtempSync(join(tmpdir(), 'cli-estimate-'))
  mkdirSync(join(root, 'capacities'))
  const id = `a-${cartridge}-estimate`
  writeFileSync(
    join(root, 'capacities', `${id}.json`),
    JSON.stringify({
      id,
      origin: 'catalogue',
      cartridge: `catalogue:${cartridge}`,
      waterCapacity: { value },
      provenance: {
        kind: 'derived',
        sources: [{ title: 'Outline estimate', fields: ['waterCapacity'] }],
      },
    }),
  )
  return root
}

/** A row of the synthetic set: the printed values are the model's, moved by `velocity` and `pressure`. */
export interface Spec {
  cartridge: string
  bullet?: string
  powder?: string
  charge: number
  barrel?: number | null
  /** The printed velocity is the model's divided by 1 + this, so the absolute relative error is |this|. */
  velocity: number
  /** The same for the peak pressure; none prints no pressure. */
  pressure?: number
  pressureBasis?: string
  table?: string
  sourceClass?: SourceClass
}

const columns = 'cartridge,bullet,powder,charge_g,velocity_ms,pressure_bar,pressure_basis,barrel_mm,table'

/** The row of `s` before printing: a 600 mm barrel unless `s` gives one, none for null. */
function rowOf(s: Spec): Row {
  const barrel = s.barrel === undefined ? 600 : s.barrel
  return {
    line: 0,
    cartridge: s.cartridge,
    bullet: s.bullet ?? 'fixture-bullet-168',
    powder: s.powder ?? 'fixture-powder-fp40',
    charge: s.charge,
    velocity: 0,
    ...(barrel !== null && { barrel }),
  }
}

/** The CSV text of `specs`, printed by `model` from `truth`; a row the model refuses prints 800 m/s. */
export function rowsCsv(specs: readonly Spec[], truth: Records = records, model: InteriorModel = interior): string {
  const withClass = specs.some((s) => s.sourceClass !== undefined)
  const header = withClass ? `${columns},source_class` : columns
  const lines = specs.map((s) => {
    const row = rowOf(s)
    const p = predict(row, truth, model)
    const ok = 'velocity' in p
    const velocity = ok ? p.velocity / (1 + s.velocity) : 800
    const pressure = ok && s.pressure !== undefined ? p.pressure / 1e5 / (1 + s.pressure) : ''
    const fields = [
      row.cartridge,
      row.bullet,
      row.powder,
      s.charge,
      velocity,
      pressure,
      s.pressureBasis ?? '',
      row.barrel ?? '',
      s.table ?? '',
      ...(withClass ? [s.sourceClass ?? ''] : []),
    ]
    return fields.join(',')
  })
  return `${header}\n${lines.join('\n')}\n`
}

/** Writes `text` to a new folder and returns the file's path. */
export function writeRows(text: string, name = 'rows.csv'): string {
  const dir = mkdtempSync(join(tmpdir(), 'cli-rows-'))
  mkdirSync(dir, { recursive: true })
  const path = join(dir, name)
  writeFileSync(path, text)
  return path
}
