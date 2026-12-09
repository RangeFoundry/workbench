import {
  cartridgeBulletDiameterMm,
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

/** What a load was built from that core's load does not carry: the row's cartridge id, the jump to the lands (m; undefined where the records give no leade contact; from the cartridge's L6 without a printed COAL), the seating depth within the bullet length (m) and the cartridge's bullet diameter G1 (m; undefined without one). */
export interface LoadFacts {
  cartridge: string
  jump?: number | undefined
  depth: number
  bulletDiameter?: number | undefined
}

/** The {@link LoadFacts} {@link loadOf} attached to `load`, which the pooled fit's spreads of the load keep; undefined on a load from elsewhere. */
export const factsOf = (load: InteriorLoad): LoadFacts | undefined => (hasFacts(load) ? load.facts : undefined)

const hasFacts = (load: InteriorLoad): load is InteriorLoad & { facts: LoadFacts } => 'facts' in load

/** The cartridge's bullet diameter G1, m; undefined without one. */
function bulletDiameterOf(cartridge: Cartridge) {
  const g1 = cartridgeBulletDiameterMm(cartridge)
  return g1 === undefined ? undefined : toSi('length', g1)
}

/** The volume behind the seated bullet (m3), the bullet travel (m), the jump and the seating depth (m) of a row, or why they are not known. */
function seated(
  row: Row,
  cartridge: Cartridge,
  bullet: Bullet,
  records: Records,
): { volume: number; travel: number; jump: number | undefined; depth: number } | Reason {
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
    return {
      volume: toSi('volume', s.volumeBehindBullet.value),
      travel: toSi('length', s.travel.value),
      jump: s.jump.value === undefined ? undefined : toSi('length', s.jump.value),
      depth: toSi('length', Math.min(Math.max(s.depth.value, 0), inputs.dimensions.length)),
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

/** The load of a row from its records with its {@link LoadFacts}, or why it cannot be built. */
export function loadOf(row: Row, records: Records): (InteriorLoad & { facts: LoadFacts }) | Reason {
  const found = recordsOf(row, records)
  if (typeof found === 'string') return found
  const { cartridge, bullet } = found
  const seating = seated(row, cartridge, bullet, records)
  if (typeof seating === 'string') return seating
  const { jump, depth, ...geometry } = seating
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
      ...geometry,
      ...(row.barrel !== undefined && { barrel: toSi('length', row.barrel) }),
      ...(row.temperature !== undefined && { temperature: toSi('temperature', row.temperature) }),
    })
    return { ...load, facts: { cartridge: row.cartridge, jump, depth, bulletDiameter: bulletDiameterOf(cartridge) } }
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

/** `run` with each row of an estimated capacity not used, as `estimatedCapacity`. */
export const estimatedNotUsed = (run: readonly Outcome[]) =>
  run.map((o): Outcome => (o.estimatedCapacity ? { ...o, prediction: { reason: 'estimatedCapacity' } } : o))
