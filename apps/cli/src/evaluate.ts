import {
  type InteriorLoad,
  type interior,
  muzzleVelocityFromDownrange,
  type Projectile,
  recordLoad,
  standardAtmosphere,
  ValueError,
} from '@rangefoundry/ballistics'
import type { Bullet, Cartridge } from '@rangefoundry/schema'
import { bulletListFields, isEstimatedCapacity, loadWaterCapacity, toSi } from '@rangefoundry/schema'
import { InputError } from '@rangefoundry/statistics'
import { bulletDimensions } from '@rangefoundry/svg-drawings/bullet'
import { chamberOf, seat } from '@rangefoundry/svg-drawings/seating'
import { waterDensityGramsPerCm3 } from '@rangefoundry/units'
import type { SeatedBullet } from './free-run.ts'
import { printedConstruction } from './printed-construction.ts'
import { type Records, withoutEstimates } from './records.ts'
import { startCellOf, withConstants } from './refit-constants.ts'
import type { Row } from './rows.ts'
import { type Split, splitOf } from './split.ts'
import { familyOf } from './unseen.ts'

/** The interior model a run calls: the signature of `interior` of core. */
export type InteriorModel = typeof interior

/** Why a row is not used in the metrics. */
export const reasons = [
  'unknownCartridge',
  'unknownBullet',
  'unknownPowder',
  'noPowderModel',
  'noCaseCapacity',
  'noBulletLength',
  'noBulletShape',
  'noBarrelLength',
  'missingCartridgeValue',
  'modelRefused',
  'noBulletDrag',
  'distanceNotReached',
  'measuredSpeedTooLow',
  'muzzleVelocityNotConverged',
  'estimatedCapacity',
] as const

type Reason = (typeof reasons)[number]

/** The model's muzzle velocity (m/s) and peak breech pressure (Pa) for a row, or why there is none. */
export type Prediction = { velocity: number; pressure: number } | { reason: Reason }

/** A row with its split, its powder's family and what the model gave. */
export interface Outcome {
  /** Position of the row among the rows read, from 0. */
  index: number
  row: Row
  split: Split
  family: string
  /** Structure of the bullet record, else `<core material>-core`, else `unspecified`; `unknown` without a record; of a stand-in bullet, the structure its printed text names (`printedConstruction`) first. */
  construction: string
  prediction: Prediction
  /** The capacity of the row's cartridge is an estimate (`isEstimatedCapacity`) and the row would be `noCaseCapacity` without it. */
  estimatedCapacity?: true
}

/** The construction of a bullet record as its list item gives it (`bulletListFields`), for grouping. */
export const constructionOf = (bullet: Bullet | undefined) => {
  if (!bullet) return 'unknown'
  return bulletListFields(bullet).construction ?? 'unspecified'
}

/** The structure the printed text of a stand-in bullet (`bulletMass` set) names. */
export function printedStructure(row: Row) {
  const printed = row.bulletMass === undefined ? undefined : row.printedBullet
  return printed === undefined ? undefined : printedConstruction(printed)
}

/** The construction a row is grouped by: of a stand-in bullet the one its printed text names ({@link printedStructure}), else that of the bullet record ({@link constructionOf}). */
function rowConstruction(row: Row, records: Records) {
  return printedStructure(row) ?? constructionOf(records.bullets.get(row.bullet))
}

/** What `seat` needs of a row besides the water density, or why it is not known. */
function seatInputs(row: Row, cartridge: Cartridge, bullet: Bullet, records: Records) {
  const water = loadWaterCapacity({
    case: records.cases.get(row.cartridge),
    cartridgeDefault: records.capacities.get(row.cartridge),
  })
  const chamber = chamberOf(cartridge.values)
  const dimensions = bulletDimensions(bullet)
  const coal = row.coal ?? chamber?.cartridgeL6
  if (!water) return 'noCaseCapacity'
  if (!dimensions) return 'noBulletLength'
  if (row.barrel === undefined) return 'noBarrelLength'
  if (!chamber || coal === undefined) return 'missingCartridgeValue'
  return { dimensions, chamber, water: water.grams, barrel: row.barrel, coal }
}

const solidDensityByText: readonly [RegExp, number][] = [
  [/\b(als|aluminium|aluminum)\b/i, 5.2],
  [/\b(ntx|btlf|tin|zinc|frangible)\b/i, 7.4],
  [/\b(tsx|ttsx|lrx|gmx|cx|e-tip|naturalis|blade|fox|hdb|barnes)\b/i, 8.96],
  [/\b(lc|lead|cast|swaged|lswc|lrn|lfn|lwc)\b|\(l\)/i, 11.34],
]

const solidDensityByStructure: Readonly<Record<string, number>> = {
  monolithic: 8.96,
  cast: 11.34,
  swaged: 11.34,
  lead: 11.34,
  plated: 11.2,
}

/** Upper physical solid metal density g/cm3 (pure copper 8.96, thin-jacketed lead 11.1, pure lead 11.34) for capping grooved or hollow smooth outlines. */
function effectiveSolidDensity(structure: string | undefined, text: string) {
  for (const [pattern, density] of solidDensityByText) if (pattern.test(text)) return density
  return (structure !== undefined ? solidDensityByStructure[structure] : undefined) ?? 11.1
}

/** Volume behind the seated bullet in cm3, capping assumed smooth-outline intrusion on `nameOnly` bullets at solid metal mass over density. */
function solidCappedVolumeBehindCm3(
  row: Row,
  bullet: Bullet,
  volumes: { caseCm3: number | undefined; behindCm3: number; outlineMm3: number },
) {
  const { caseCm3, behindCm3, outlineMm3 } = volumes
  if (!bullet.nameOnly || caseCm3 === undefined || !(outlineMm3 > 0)) return behindCm3
  const struct = printedStructure(row) ?? bullet.construction?.structure
  const rho = effectiveSolidDensity(struct, row.printedBullet ?? bullet.name)
  const maxMetalMm3 = (bullet.mass.value / rho) * 1000
  if (!(outlineMm3 > maxMetalMm3)) return behindCm3
  const displacedCm3 = Math.max(0, caseCm3 - behindCm3)
  return caseCm3 - displacedCm3 * (maxMetalMm3 / outlineMm3)
}

/** The volume behind the seated bullet (m3), the bullet travel (m) and what a free run reads of the seated bullet of a row, or why they are not known. */
function seated(
  row: Row,
  cartridge: Cartridge,
  bullet: Bullet,
  records: Records,
): { volume: number; travel: number; bullet: SeatedBullet } | Reason {
  const inputs = seatInputs(row, cartridge, bullet, records)
  if (typeof inputs === 'string') return inputs
  try {
    const s = seat({
      bullet: inputs.dimensions,
      chamber: inputs.chamber,
      waterCapacity: inputs.water,
      waterDensity: waterDensityGramsPerCm3,
      barrelLength: inputs.barrel,
      by: { kind: 'overallLength', value: inputs.coal },
    })
    if (!s.volumeBehindBullet || !s.travel) return 'noCaseCapacity'
    const behindCm3 = solidCappedVolumeBehindCm3(row, bullet, {
      caseCm3: s.caseVolume?.value,
      behindCm3: s.volumeBehindBullet.value,
      outlineMm3: s.outline.volume,
    })
    return {
      volume: toSi('volume', behindCm3),
      travel: toSi('length', s.travel.value),
      bullet: {
        jump: s.jump.value === undefined ? undefined : toSi('length', s.jump.value),
        depth: toSi('length', s.depth.value),
        length: toSi('length', inputs.dimensions.length),
      },
    }
  } catch (error) {
    if (error instanceof RangeError) return 'noBulletShape'
    throw error
  }
}

/** The cartridge, bullet and powder records of a row, or why one is missing. */
function recordsOf(row: Row, records: Records) {
  const cartridge = records.cartridges.get(row.cartridge)
  const bullet = records.bullets.get(row.bullet)
  const powder = records.powders.get(row.powder)
  if (!cartridge) return 'unknownCartridge'
  if (!bullet) return 'unknownBullet'
  if (!powder) return 'unknownPowder'
  if (!powder.interior) return 'noPowderModel'
  return { cartridge, bullet, powder }
}

/** The construction fields the start pressure of a row's load reads: of a stand-in bullet those its printed text names ({@link printedStructure}), else the bullet record's. */
function constructionFieldsOf(row: Row, bullet: Bullet | undefined) {
  const printed = printedStructure(row)
  return printed ? { structure: printed } : bullet?.construction
}

/** The start-pressure cell a refit fits whose value the load of `row` reads, undefined for none. */
export const startCellOfRow = (row: Row, records: Records) =>
  startCellOf(row.barrel, constructionFieldsOf(row, records.bullets.get(row.bullet)))

/** `load` with the free run of `records` laid over it; as it is without one. */
const withFreeRun = (load: InteriorLoad, records: Records, seatedBullet: SeatedBullet) =>
  records.freeRun ? records.freeRun(load, seatedBullet) : load

/** What a load was built from that core's load does not carry: the row's cartridge id, for a term per cartridge. */
export interface LoadFacts {
  cartridge: string
}

/** The {@link LoadFacts} {@link loadOf} attached to `load`, which the pooled fit's spreads of the load keep; undefined on a load from elsewhere. */
export const factsOf = (load: InteriorLoad): LoadFacts | undefined => (hasFacts(load) ? load.facts : undefined)

const hasFacts = (load: InteriorLoad): load is InteriorLoad & { facts: LoadFacts } => 'facts' in load

/** The load of a row from its records with its {@link LoadFacts}, or why it cannot be built. */
export function loadOf(row: Row, records: Records): (InteriorLoad & { facts: LoadFacts }) | Reason {
  const found = recordsOf(row, records)
  if (typeof found === 'string') return found
  const { cartridge, bullet } = found
  const geometry = seated(row, cartridge, bullet, records)
  if (typeof geometry === 'string') return geometry
  const { bullet: seatedBullet, ...placed } = geometry
  const construction = constructionFieldsOf(row, bullet)
  const { constants } = records
  const powder = constants
    ? withConstants(found.powder, startCellOf(row.barrel, construction), constants)
    : found.powder
  try {
    const load = recordLoad({
      cartridge,
      powder,
      bullet: {
        mass: toSi('mass', bullet.mass.value),
        lengthMm: bullet.length?.value,
        construction,
      },
      charge: toSi('mass', row.charge),
      ...placed,
      ...(row.barrel !== undefined && { barrel: toSi('length', row.barrel) }),
      ...(row.temperature !== undefined && { temperature: toSi('temperature', row.temperature) }),
    })
    return { ...withFreeRun(load, records, seatedBullet), facts: { cartridge: row.cartridge } }
  } catch (error) {
    if (error instanceof ValueError) return 'missingCartridgeValue'
    if (error instanceof InputError) return 'modelRefused'
    throw error
  }
}

/** The prediction of `model` for one row. */
export function predict(row: Row, records: Records, model: InteriorModel): Prediction {
  const load = loadOf(row, records)
  if (typeof load === 'string') return { reason: load }
  try {
    const result = model(load)
    // a velocity or pressure that is not a finite number would turn every statistic into null, and a velocity at or below 0 would make the interval distance negative (inside every interval)
    if (
      !result.valid ||
      !Number.isFinite(result.muzzleVelocity) ||
      result.muzzleVelocity <= 0 ||
      !Number.isFinite(result.peakBreechPressure)
    )
      return { reason: 'modelRefused' }
    return { velocity: result.muzzleVelocity, pressure: result.peakBreechPressure }
  } catch (error) {
    if (error instanceof InputError) return { reason: 'modelRefused' }
    throw error
  }
}

/** Its G7 ballistic coefficients as velocity bands, else its G1 ones; undefined without one, or with two of one model that share a band start (alternatives, not bands). */
function projectileOf(bullet: Bullet | undefined): Projectile | undefined {
  if (!bullet?.diameter) return undefined
  for (const model of ['G7', 'G1'] as const) {
    const bands = (bullet.ballisticCoefficients ?? [])
      .filter((c) => c.dragModel === model)
      .map((c) => ({
        ballisticCoefficient: toSi('ballisticCoefficient', c.value),
        minVelocity: c.minVelocity?.value ?? 0,
      }))
    if (bands.length === 0) continue
    if (new Set(bands.map((b) => b.minVelocity)).size < bands.length) return undefined
    return {
      mass: toSi('mass', bullet.mass.value),
      diameter: toSi('length', bullet.diameter.value),
      drag: { kind: 'bc', model, bands },
    }
  }
  return undefined
}

/** Air of the flight to the measuring point: the ICAO standard atmosphere at sea level. */
const seaLevel = standardAtmosphere(0)

/** Codes of `muzzleVelocityFromDownrange` for a drag it flies but no muzzle velocity it finds. */
const unsolved = ['distanceNotReached', 'measuredSpeedTooLow', 'muzzleVelocityNotConverged'] as const

/** A velocity printed at a distance (`muzzleDistance` above 0) corrected with core's `muzzleVelocityFromDownrange` over the bullet record's drag in the standard atmosphere at sea level, `noBulletDrag` without a drag to fly, the solver's code when it finds no muzzle velocity; a row without a distance is a muzzle value and stays as it is. */
export function atMuzzle(row: Row, records: Records): Row | { reason: 'noBulletDrag' | (typeof unsolved)[number] } {
  if (row.muzzleDistance === undefined || row.muzzleDistance === 0) return row
  const projectile = projectileOf(records.bullets.get(row.bullet))
  if (!projectile) return { reason: 'noBulletDrag' }
  try {
    const velocity = muzzleVelocityFromDownrange({
      projectile,
      air: seaLevel,
      distance: row.muzzleDistance,
      velocity: row.velocity,
    })
    return { ...row, velocity, printedVelocity: row.velocity }
  } catch (error) {
    if (!(error instanceof InputError)) throw error
    return { reason: unsolved.find((c) => c === error.issue?.code) ?? 'noBulletDrag' }
  }
}

/** The outcome of each row of the splits in `wanted`; other rows are left out. */
export function outcomes(
  rows: readonly Row[],
  records: Records,
  model: InteriorModel,
  wanted: readonly Split[],
): Outcome[] {
  const measured = withoutEstimates(records)
  return rows.flatMap((row, index) => {
    const split = splitOf(row.cartridge)
    if (!wanted.includes(split)) return []
    const family = familyOf(records.powders.get(row.powder))
    const construction = rowConstruction(row, records)
    const prediction = predict(row, records, model)
    const capacity = records.capacities.get(row.cartridge)
    // a row refused for a reason checked before the capacity keeps that reason
    const estimated = capacity && isEstimatedCapacity(capacity) && loadOf(row, measured) === 'noCaseCapacity'
    const flag = estimated ? { estimatedCapacity: true as const } : {}
    // the correction applies to a row the model gave a result for, so the other reasons come first
    const corrected = 'velocity' in prediction ? atMuzzle(row, records) : row
    if ('reason' in corrected) return [{ index, row, split, family, construction, prediction: corrected, ...flag }]
    return [{ index, row: corrected, split, family, construction, prediction, ...flag }]
  })
}
