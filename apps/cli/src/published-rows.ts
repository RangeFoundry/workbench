import { cartridgeBulletDiameterMm } from '@rangefoundry/ballistics'
import type { Bullet, Cartridge, PublishedLoads } from '@rangefoundry/schema'
import { parseRef } from '@rangefoundry/schema'
import type { Records } from './records.ts'
import type { Row } from './rows.ts'
import { percentile } from './stats.ts'

/** Why a printed charge of a published load file gives no row. */
export const skipReasons = ['noVelocity', 'customerTable', 'noPowderRecord', 'noCartridge'] as const

type SkipReason = (typeof skipReasons)[number]

/** The rows of published load files and the charges left out, by reason. */
export interface PublishedRows {
  rows: Row[]
  /** Charges that give no row, by reason; a reason without charges is left out. */
  skipped: Partial<Record<SkipReason, number>>
}

const id = (ref: string) => parseRef(ref)?.id ?? ref

/** The id of the stand-in bullet of a cartridge and a printed bullet mass (g). */
export const standInId = (cartridge: string, mass: number) =>
  `stand-in-${cartridge}-${Math.round(mass * 1000)}mg`

/** Maker tables only, never one customers sent (`producedBy: customer`), and no row for a load without a powder record or a cartridge outside `cartridges`: `charge`, `velocity` (as printed, at the printed point) and `coal` from their `value`, `pressure` only with a value in bar (a crusher figure keeps its velocity only) and `pressureBasis` from its `method` (`unstated` without), `muzzleDistance` (m) from `velocity.point.distance`, `barrel` and `bullet` (else {@link standInId} with the printed mass as `bulletMass`), `printedBullet` the bullet as printed, `table` the file id, `line` the charge's position in its file. */
export function rowsFromPublished(
  files: readonly PublishedLoads[],
  cartridges?: ReadonlySet<string>,
): PublishedRows {
  const rows: Row[] = []
  const skipped: Partial<Record<SkipReason, number>> = {}
  const skip = (reason: SkipReason, n = 1) => {
    skipped[reason] = (skipped[reason] ?? 0) + n
  }
  for (const file of files) {
    const charges = file.loads.reduce((n, l) => n + l.charges.length, 0)
    const cartridge = id(file.cartridge)
    if (file.producedBy === 'customer') skip('customerTable', charges)
    else if (cartridges && !cartridges.has(cartridge)) skip('noCartridge', charges)
    else rows.push(...fileRows(file, cartridge, skip))
  }
  return { rows, skipped }
}

type Load = PublishedLoads['loads'][number]
type Charge = Load['charges'][number]

/** Where a charge is printed: the file id, its cartridge and the charge's position in the file. */
interface Place {
  table: string
  cartridge: string
  line: number
}

/** The bullet of a row: the printed record, else {@link standInId} with the printed mass as `bulletMass`. */
function bulletOf(cartridge: string, load: Load) {
  const bullet = load.bullet.record
  return {
    bullet: bullet ? id(bullet) : standInId(cartridge, load.bullet.mass.value),
    ...(bullet === undefined && { bulletMass: load.bullet.mass.value }),
  }
}

/** The row of one printed charge with a velocity and a powder record. */
function rowOf(
  { table, cartridge, line }: Place,
  load: Load,
  c: Charge & { velocity: NonNullable<Charge['velocity']> },
  powder: string,
): Row {
  const distance = c.velocity.point?.distance
  return {
    line,
    cartridge,
    ...bulletOf(cartridge, load),
    printedBullet: load.bullet.printed,
    powder: id(powder),
    charge: c.charge.value,
    velocity: c.velocity.value,
    pressure: c.pressure?.peak.value,
    pressureBasis: c.pressure && (c.pressure.method ?? 'unstated'),
    muzzleDistance: distance && distance.value / 1000,
    barrel: load.barrel?.length?.value,
    coal: load.coal?.value,
    table,
  }
}

/** The rows of one maker table. */
function fileRows(
  file: PublishedLoads,
  cartridge: string,
  skip: (reason: SkipReason) => void,
): Row[] {
  const rows: Row[] = []
  let line = 0
  for (const load of file.loads)
    for (const c of load.charges) {
      line++
      const { velocity } = c
      const powder = load.powder.record
      if (velocity === undefined) skip('noVelocity')
      else if (powder === undefined) skip('noPowderRecord')
      else rows.push(rowOf({ table: file.id, cartridge, line }, load, { ...c, velocity }, powder))
    }
  return rows
}

/** A cartridge value of the cartridge column (`side: cartridge`). */
const cartridgeValue = (c: Cartridge | undefined, symbol: string) =>
  c?.values.find((v) => v.symbol === symbol && v.side === 'cartridge')?.value

type Vector = [number, number, number]

/** The determinant of the 3 x 3 matrix of columns `a`, `b`, `c`. */
const det = ([a0, a1, a2]: Vector, [b0, b1, b2]: Vector, [c0, c1, c2]: Vector) =>
  a0 * (b1 * c2 - b2 * c1) - b0 * (a1 * c2 - a2 * c1) + c0 * (a1 * b2 - a2 * b1)

/** The bullet length (mm) for a mass (g) and diameter (mm): the log-linear least-squares fit ln L = a + b ln m + c ln d over every bullet record with a length, from the normal equations; undefined with fewer than 3 such records or a singular system. */
export function lengthModel(
  bullets: Iterable<Bullet>,
): ((mass: number, diameter: number) => number) | undefined {
  const points = [...bullets].flatMap((b) =>
    b.length && b.diameter
      ? [
          {
            x: [1, Math.log(b.mass.value), Math.log(b.diameter.value)] as Vector,
            y: Math.log(b.length.value),
          },
        ]
      : [],
  )
  if (points.length < 3) return undefined
  // the columns of X'X and X'y
  const column = (j: 0 | 1 | 2): Vector => {
    const out: Vector = [0, 0, 0]
    for (const { x } of points) for (const i of [0, 1, 2] as const) out[i] += x[i] * x[j]
    return out
  }
  const [c0, c1, c2] = [column(0), column(1), column(2)]
  const rhs: Vector = [0, 0, 0]
  for (const { x, y } of points) for (const i of [0, 1, 2] as const) rhs[i] += x[i] * y
  const d = det(c0, c1, c2)
  if (Math.abs(d) < 1e-9) return undefined
  const a = det(rhs, c1, c2) / d
  const b = det(c0, rhs, c2) / d
  const c = det(c0, c1, rhs) / d
  return (mass: number, diameter: number) =>
    Math.exp(a + b * Math.log(mass) + c * Math.log(diameter))
}

/** As `apps/docs/docs/models/validation.md` takes them: a stand-in bullet per cartridge and printed mass ({@link standInId}: the cartridge's smallest G1, the printed mass and the length of {@link lengthModel}; no construction or drag, so a stand-in row printed at a distance stays uncorrected), and a row without a barrel length the median printed barrel of its cartridge, else 610 mm for a case (L3) longer than 33 mm and 120 mm for a shorter one; adds the stand-ins to `records.bullets`. */
export function fillInputs(rows: readonly Row[], records: Records): Row[] {
  addStandIns(rows, records)
  return withBarrels(rows, records)
}

/** Adds to `records.bullets` the stand-in bullet of each row that names one without a record. */
function addStandIns(rows: readonly Row[], records: Records) {
  const length = lengthModel(records.bullets.values())
  for (const row of rows) {
    if (records.bullets.has(row.bullet) || !row.bullet.startsWith('stand-in-')) continue
    const cartridge = records.cartridges.get(row.cartridge)
    const diameter = cartridge && cartridgeBulletDiameterMm(cartridge)
    const mass = row.bulletMass
    if (diameter === undefined || mass === undefined || !length) continue
    records.bullets.set(row.bullet, standIn(row.bullet, mass, diameter, length(mass, diameter)))
  }
}

/** The barrel (mm) of a case (L3) in mm: 610 longer than 33 mm, else 120; undefined without a case length. */
function caseBarrel(caseLength: number | undefined): number | undefined {
  if (caseLength === undefined) return undefined
  return caseLength > 33 ? 610 : 120
}

/** `rows`, each without a barrel length given the median printed barrel of its cartridge, else {@link caseBarrel}. */
function withBarrels(rows: readonly Row[], records: Records): Row[] {
  const barrels = new Map<string, number[]>()
  for (const r of rows)
    if (r.barrel !== undefined)
      barrels.set(r.cartridge, [...(barrels.get(r.cartridge) ?? []), r.barrel])
  return rows.map((r) => {
    if (r.barrel !== undefined) return r
    const median = percentile(barrels.get(r.cartridge) ?? [], 0.5)
    const caseLength = cartridgeValue(records.cartridges.get(r.cartridge), 'L3')
    return { ...r, barrel: median ?? caseBarrel(caseLength) }
  })
}

/** A bullet record that stands in for a printed bullet without a record. */
function standIn(bulletId: string, mass: number, diameter: number, length: number): Bullet {
  return {
    id: bulletId,
    manufacturer: 'stand-in',
    name: `Stand-in ${mass} g`,
    nameOnly: true,
    mass: { value: mass },
    diameter: { value: diameter },
    length: { value: length },
    provenance: {
      kind: 'derived',
      sources: [
        {
          title: 'Stand-in of the command line: cartridge G1, printed mass, modeled length',
          origin: 'community',
          lowerConfidence: { to: 'low', reason: 'Stand-in bullet with modeled length' },
        },
      ],
    },
  }
}
