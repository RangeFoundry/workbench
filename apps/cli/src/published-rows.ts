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

/** Stand-in profile classes separating pointed rifle, blunt handgun, wadcutter and non-lead core densities. */
export type StandInProfile =
  | 'wadcutter'
  | 'handgun-lead'
  | 'handgun-jacketed'
  | 'handgun-monolithic'
  | 'rifle-lead'
  | 'rifle-monolithic'
  | 'rifle-light-core'
  | 'rifle-zinc-core'

/** Optional row context for stand-in bullet length estimation: case length L3 (mm) and printed bullet text. */
export interface StandInContext {
  caseLengthMm?: number | undefined
  printedBullet?: string | undefined
}

/** The id of the stand-in bullet of a cartridge, a printed bullet mass (g), and an optional non-default profile. */
export const standInId = (cartridge: string, mass: number, profile?: StandInProfile) =>
  profile && profile !== 'rifle-lead'
    ? `stand-in-${cartridge}-${Math.round(mass * 1000)}mg-${profile}`
    : `stand-in-${cartridge}-${Math.round(mass * 1000)}mg`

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

const monoMakers = new Set(['barnes', 'cutting-edge', 'hammer', 'lehigh', 'fox', 'peregrine'])
const pointedWords =
  /\b(eld|vld|hpbt|bthp|scenar|berger|matchking|smk|tmk|a-max|v-max|sst|accubond|ballistic tip|partition|sbt|spbt|fmjbt|bt)\b/i
const bluntWords = /\b(fp|fn|swc|lswc|rn|lrn|fmj-rn|xtp|jhp|hst|gold dot|tmj|tc|flat|round nose|berry|acme|missouri)\b/i
const monoWords =
  /\b(tsx|ttsx|lrx|gmx|cx|e-tip|naturalis|blade|fox|hdb|barnes|cutting edge|hammer|lehigh|copper|solid)\b/i
const leadWords = /\b(lc|lead|cast|swaged|lswc|lrn|lfn|lwc)\b|\(l\)/i

const specialCoreRules: readonly [RegExp, StandInProfile][] = [
  [/\b(als|aluminium|aluminum)\b/i, 'rifle-light-core'],
  [/\b(ntx|btlf|tin|zinc|varmint grenade|frangible)\b/i, 'rifle-zinc-core'],
  [/\b(wc|hbwc|dewc|wadcutter)\b/i, 'wadcutter'],
]

/** Whether `diameterMm` and `caseLen` match a short handgun chambering or non-pointed wide bore. */
function isShortOrBluntCase(diameterMm: number, caseLen: number | undefined, nonPointed: boolean): boolean {
  if (caseLen !== undefined && caseLen <= 36 && diameterMm >= 7.5) return true
  return nonPointed && diameterMm >= 8.9 && (caseLen ?? 50) <= 42
}

/** Whether `diameterMm` and `context` describe a handgun or short blunt-bullet load. */
function isHandgunStandIn(diameterMm: number, context: StandInContext | undefined, text: string): boolean {
  if (!context) return false
  const nonPointed = !pointedWords.test(text)
  if (isShortOrBluntCase(diameterMm, context.caseLengthMm, nonPointed)) return true
  return nonPointed && bluntWords.test(text) && (context.caseLengthMm ?? 35) <= 46
}

/** Classifies a catalog or stand-in bullet into a bounding-cylinder density stratum. */
export function classifyStandInProfile(diameterMm: number, context?: StandInContext): StandInProfile {
  const text = context?.printedBullet ?? ''
  for (const [pattern, profile] of specialCoreRules) if (pattern.test(text)) return profile
  const isMono = printedConstruction(text) === 'monolithic' || monoWords.test(text)
  if (!isHandgunStandIn(diameterMm, context, text)) return isMono ? 'rifle-monolithic' : 'rifle-lead'
  if (isMono) return 'handgun-monolithic'
  return leadWords.test(text) ? 'handgun-lead' : 'handgun-jacketed'
}

const bluntForms = new Set(['flat-nose', 'round-nose'])
const leadStructures = new Set(['cast', 'swaged'])

/** Stratum of a catalog bullet record from its structure, maker and ogive form. */
function bulletStratum(b: Bullet): 'rifle-lead' | 'rifle-monolithic' | 'handgun-lead' {
  const struct = b.construction?.structure ?? ''
  if (struct === 'monolithic' || monoMakers.has(b.manufacturer)) return 'rifle-monolithic'
  if (leadStructures.has(struct) || b.manufacturer === 'missouri-bullet' || bluntForms.has(b.ogive?.form ?? ''))
    return 'handgun-lead'
  return 'rifle-lead'
}

/** Bounding-cylinder density g/cm3 of a bullet record, with its stratum from construction, ogive and maker. */
function recordStratum(
  b: Bullet,
): { stratum: 'rifle-lead' | 'rifle-monolithic' | 'handgun-lead'; rhoCyl: number } | undefined {
  if (!b.length || !b.diameter || b.nameOnly) return undefined
  const areaCm2 = (Math.PI / 4) * (b.diameter.value / 10) ** 2
  const rhoCyl = b.mass.value / (areaCm2 * (b.length.value / 10))
  return rhoCyl > 2.5 && rhoCyl < 12.5 ? { stratum: bulletStratum(b), rhoCyl } : undefined
}

/** The bullet length (mm) for a mass (g), diameter (mm) and optional stand-in context, from mass-conserving bounding-cylinder densities calibrated per construction and profile stratum; undefined with fewer than 3 bullet records with a length. */
export function lengthModel(
  bullets: Iterable<Bullet>,
): ((mass: number, diameter: number, context?: StandInContext) => number) | undefined {
  const strata: Record<'rifle-lead' | 'rifle-monolithic' | 'handgun-lead', number[]> = {
    'rifle-lead': [],
    'rifle-monolithic': [],
    'handgun-lead': [],
  }
  const all: number[] = []
  for (const b of bullets) {
    const item = recordStratum(b)
    if (!item) continue
    strata[item.stratum].push(item.rhoCyl)
    all.push(item.rhoCyl)
  }
  if (all.length < 3) return undefined
  const pooled = percentile(all, 0.5) ?? 7.34
  const rifleMono = percentile(strata['rifle-monolithic'], 0.5) ?? pooled * 0.9
  const rifleLead = percentile(strata['rifle-lead'], 0.5) ?? Math.min(7.34, rifleMono * 1.12)
  const handgunLead = percentile(strata['handgun-lead'], 0.5) ?? rifleLead * 1.22
  const densities: Record<StandInProfile, number> = {
    wadcutter: handgunLead * 1.13,
    'handgun-lead': handgunLead,
    'handgun-jacketed': handgunLead * 0.95,
    'handgun-monolithic': rifleMono * 1.11,
    'rifle-lead': rifleLead,
    'rifle-monolithic': rifleMono,
    'rifle-light-core': rifleLead * 0.56,
    'rifle-zinc-core': rifleLead * 0.78,
  }
  return (mass: number, diameter: number, context?: StandInContext) => {
    const profile = classifyStandInProfile(diameter, context)
    const areaCm2 = (Math.PI / 4) * (diameter / 10) ** 2
    return (mass / (densities[profile] * areaCm2)) * 10
  }
}

/** As `apps/docs/docs/models/validation.md` takes them: a stand-in bullet per cartridge, printed mass and profile ({@link standInId}: the cartridge's smallest G1, the printed mass and the length of {@link lengthModel}; no construction or drag, so a stand-in row printed at a distance stays uncorrected), and a row without a barrel length the median printed barrel of its cartridge, else 610 mm for a case (L3) longer than 33 mm and 120 mm for a shorter one; adds the stand-ins to `records.bullets`. */
export function fillInputs(rows: readonly Row[], records: Records): Row[] {
  const withBullets = addStandIns(rows, records)
  return withBarrels(withBullets, records)
}

/** Adds to `records.bullets` the stand-in bullet of each row that names one without a record and returns rows pointing to their profile-specific stand-in id. */
function addStandIns(rows: readonly Row[], records: Records): Row[] {
  const length = lengthModel(records.bullets.values())
  return rows.map((row) => {
    if (!row.bullet.startsWith('stand-in-')) return row
    const cartridge = records.cartridges.get(row.cartridge)
    const diameter = cartridge && cartridgeBulletDiameterMm(cartridge)
    const mass = row.bulletMass
    if (diameter === undefined || mass === undefined || !length) return row
    const context: StandInContext = {
      caseLengthMm: cartridgeValue(cartridge, 'L3'),
      printedBullet: row.printedBullet,
    }
    const profile = classifyStandInProfile(diameter, context)
    const bulletId =
      row.bullet === standInId(row.cartridge, mass) ? standInId(row.cartridge, mass, profile) : row.bullet
    if (!records.bullets.has(bulletId))
      records.bullets.set(bulletId, standIn(bulletId, mass, diameter, length(mass, diameter, context)))
    return bulletId === row.bullet ? row : { ...row, bullet: bulletId }
  })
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
