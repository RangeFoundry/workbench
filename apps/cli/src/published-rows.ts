import { cartridgeBulletDiameterMm } from '@rangefoundry/ballistics'
import type { Bullet, Cartridge, PublishedLoads } from '@rangefoundry/schema'
import { parseRef } from '@rangefoundry/schema'
import { printedConstruction } from './printed-construction.ts'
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

/** What sets the length of a bullet of a mass and diameter: a copper or brass bullet is longer than a jacketed lead-core one, a lead bullet (cast, swaged or plated) shorter. */
const lengthClasses = ['jacketed', 'monolithic', 'lead'] as const

/** One of {@link lengthClasses}. */
export type LengthClass = (typeof lengthClasses)[number]

const monolithicNames =
  /\b(?:t?tsx|lrx|gmx|ecx|cx|e-?tip|xpb|tac-?(?:xp?|tx)|mpg|trx|kjg|naturalis|ttsx-bt|evo(?:lution)? green|ecostrike|hit|lead[\s-]?free|bleifrei)\b/

// copper and brass name the bullet only where no jacket is named
const monolithicMetals = /\b(?:kupfer\w*|copper|messing\w*|brass)\b/
const jacket = /jacket|mantel/

const leadNames =
  /\((?:l|p)\)|\b(?:cast|lead|blei|l(?:rn|swc|fn|wc|fp|tc|c|cn)\w*|w(?:fn|ln)\w*|swc|wadcutter|hard[\s-]?cast|coated|rainier|rain|berry'?s?|acme)\b/

/** The {@link LengthClass} the words of a bullet text name, product abbreviations included: `lead` for a plated bullet, `monolithic` for a copper or brass one, and `jacketed` for a text that names neither a copper or brass bullet nor a lead one. */
function namedLengthClass(text: string | undefined): LengthClass {
  const lower = (text ?? '').toLowerCase()
  const structure = printedConstruction(lower)
  if (structure === 'plated') return 'lead'
  if (structure === 'monolithic' || monolithicNames.test(lower)) return 'monolithic'
  if (monolithicMetals.test(lower) && !jacket.test(lower)) return 'monolithic'
  return leadNames.test(lower) ? 'lead' : 'jacketed'
}

/** The {@link LengthClass} of the makers whose names do not say it and whose bullets are all of one construction, by manufacturer id; each one's lengths lie apart from the jacketed fit as its class does. */
const makerLengthClass: Readonly<Record<string, LengthClass>> = {
  balistix: 'monolithic',
  'cutting-edge': 'monolithic',
  hammer: 'monolithic',
  hasler: 'monolithic',
  lehigh: 'monolithic',
  sax: 'monolithic',
  steinbockprecision: 'monolithic',
  'styria-arms': 'monolithic',
  'h-n': 'lead',
  'missouri-bullet': 'lead',
}

/** The {@link LengthClass} of a bullet record: by its structure, else by its maker ({@link makerLengthClass}), else by the words of its name ({@link namedLengthClass}). */
function recordLengthClass(bullet: Bullet): LengthClass {
  const structure = bullet.construction?.structure
  if (structure === 'monolithic') return 'monolithic'
  if (structure === 'cast' || structure === 'swaged' || structure === 'plated') return 'lead'
  if (structure !== undefined) return 'jacketed'
  return makerLengthClass[bullet.manufacturer] ?? namedLengthClass(bullet.name)
}

/** Whether the length of a bullet record is an estimate of its source (a `computed` source of the `length` field), which says nothing about real bullets. */
const hasEstimatedLength = (bullet: Bullet) =>
  bullet.provenance?.sources.some((source) => source.kind === 'computed' && source.fields?.includes('length')) ?? false

/** The id of the stand-in bullet of a cartridge, a printed bullet mass (g) and a {@link LengthClass}, which a jacketed one leaves out. */
export const standInId = (cartridge: string, mass: number, lengthClass: LengthClass = 'jacketed') =>
  `stand-in-${cartridge}-${Math.round(mass * 1000)}mg${lengthClass === 'jacketed' ? '' : `-${lengthClass}`}`

/** Maker tables only, never one customers sent (`producedBy: customer`), and no row for a load without a powder record or a cartridge outside `cartridges`: `charge`, `velocity` (as printed, at the printed point) and `coal` from their `value`, `pressure` only with a value in bar (a crusher figure keeps its velocity only) and `pressureBasis` from its `method` (`unstated` without), `muzzleDistance` (m) from `velocity.point.distance`, `barrel` and `bullet` (else {@link standInId} with the printed mass as `bulletMass`), `printedBullet` the bullet as printed, `table` the file id, `line` the charge's position in its file. */
export function rowsFromPublished(files: readonly PublishedLoads[], cartridges?: ReadonlySet<string>): PublishedRows {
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
    bullet: bullet ? id(bullet) : standInId(cartridge, load.bullet.mass.value, namedLengthClass(load.bullet.printed)),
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
    sourceClass: 'maker-tested',
  }
}

/** The rows of one maker table. */
function fileRows(file: PublishedLoads, cartridge: string, skip: (reason: SkipReason) => void): Row[] {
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

/** The cell `i` of a matrix row, 0 outside it. */
const cell = (row: readonly number[] | undefined, i: number) => row?.[i] ?? 0

/** The normal equations of the rows `x` and the values `y`: one row per term, its right-hand side last. */
function normalEquations(x: readonly (readonly number[])[], y: readonly number[]): number[][] {
  const terms = Array.from({ length: x[0]?.length ?? 0 }, (_term, i) => i)
  return terms.map((i) => [
    ...terms.map((j) => x.reduce((sum, row) => sum + cell(row, i) * cell(row, j), 0)),
    x.reduce((sum, row, k) => sum + cell(row, i) * cell(y, k), 0),
  ])
}

/** The least-squares solution for the rows `x` and the values `y`, by Gauss-Jordan elimination with pivoting on their {@link normalEquations}; undefined for a singular system. */
function leastSquares(x: readonly (readonly number[])[], y: readonly number[]): number[] | undefined {
  const m = normalEquations(x, y)
  const n = m.length
  for (let i = 0; i < n; i++) {
    const pivot = m.reduce(
      (best, row, k) => (k > i && Math.abs(cell(row, i)) > Math.abs(cell(m[best], i)) ? k : best),
      i,
    )
    const top = m[pivot] ?? []
    if (Math.abs(cell(top, i)) < 1e-9) return undefined
    m[pivot] = m[i] ?? top
    m[i] = top
    for (const [k, row] of m.entries()) {
      const f = cell(row, i) / cell(top, i)
      if (k !== i) m[k] = row.map((value, j) => value - f * cell(top, j))
    }
  }
  return m.map((row, i) => cell(row, n) / cell(row, i))
}

/** Fewest bullets with a structure and a length a {@link LengthClass} needs for a fit of its own. */
const classMinimum = 30

/** A short, wide bullet as handgun cartridges take them, whose nose is blunter than a rifle bullet's of the same class: 8.8 mm and wider with less than 0.14 g per mm2 of its diameter squared. */
const short = (mass: number, diameter: number) => (diameter >= 8.8 && mass / diameter ** 2 < 0.14 ? 1 : 0)

/** The bullet length (mm) for a mass (g), a diameter (mm) and a {@link LengthClass}: the log-linear least-squares fit ln L = a + b ln m + c ln d + e [short] over the bullet records of that class ({@link recordLengthClass}) with a length that is no estimate, without the short term where its bullets are all short or all not; a class with fewer than {@link classMinimum} such records takes the fit ln L = a + b ln m + c ln d over all of them; undefined with fewer than 3 such records or a singular system. */
export function lengthModel(
  bullets: Iterable<Bullet>,
): ((mass: number, diameter: number, lengthClass?: LengthClass) => number) | undefined {
  const points = [...bullets].flatMap((b) =>
    b.length && b.diameter && !hasEstimatedLength(b)
      ? [
          {
            mass: b.mass.value,
            diameter: b.diameter.value,
            y: Math.log(b.length.value),
            lengthClass: recordLengthClass(b),
          },
        ]
      : [],
  )
  if (points.length < 3) return undefined
  const all = leastSquares(
    points.map((p) => [1, Math.log(p.mass), Math.log(p.diameter)]),
    points.map((p) => p.y),
  )
  if (!all) return undefined
  const own = new Map(
    lengthClasses.flatMap((name): [LengthClass, number[]][] => {
      const members = points.filter((p) => p.lengthClass === name)
      if (members.length < classMinimum) return []
      const terms = members.map((p) => [1, Math.log(p.mass), Math.log(p.diameter), short(p.mass, p.diameter)])
      const y = members.map((p) => p.y)
      // a class whose bullets are all short or all not has no short term
      const fit =
        leastSquares(terms, y) ??
        leastSquares(
          terms.map((t) => t.slice(0, 3)),
          y,
        )
      return fit ? [[name, fit]] : []
    }),
  )
  return (mass, diameter, lengthClass = 'jacketed') => {
    const [a = 0, b = 0, c = 0, e = 0] = own.get(lengthClass) ?? all
    return Math.exp(a + b * Math.log(mass) + c * Math.log(diameter) + e * short(mass, diameter))
  }
}

/** As `apps/docs/docs/models/validation.md` takes them: a stand-in bullet per cartridge, printed mass and {@link LengthClass} of the printed text ({@link standInId}: the cartridge's smallest G1, the printed mass and the length of {@link lengthModel}; no construction or drag, so a stand-in row printed at a distance stays uncorrected), and a row without a barrel length the median printed barrel of its cartridge, else 610 mm for a case (L3) longer than 33 mm and 120 mm for a shorter one; adds the stand-ins to `records.bullets`. */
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
    const lengthClass = lengthClasses.find((name) => row.bullet.endsWith(`-${name}`))
    records.bullets.set(row.bullet, standIn(row.bullet, mass, diameter, length(mass, diameter, lengthClass)))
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
    if (r.barrel !== undefined) barrels.set(r.cartridge, [...(barrels.get(r.cartridge) ?? []), r.barrel])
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
      sources: [{ title: 'Stand-in of the command line: cartridge G1, printed mass, modeled length' }],
    },
  }
}
