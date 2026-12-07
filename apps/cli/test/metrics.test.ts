import { describe, expect, it } from 'vitest'
import type { Outcome, Prediction } from '../src/evaluate.ts'
import { changeOf, evaluate, metricsOf, pressureBoundOf } from '../src/metrics.ts'

const outcome = (bullet: string, velocity: number, prediction: Prediction): Outcome => ({
  index: 0,
  row: { line: 2, cartridge: 'c', bullet, powder: 'p', charge: 1, velocity },
  split: 'validation',
  family: 'f',
  construction: 'unknown',
  prediction,
})
const used = (bullet: string, velocity: number, predicted: number) =>
  outcome(bullet, velocity, { velocity: predicted, pressure: 3e8 })
const refused = outcome('b', 800, { reason: 'modelRefused' })

const withPressure = (barrel: number, predicted: number, pressure?: number): Outcome => {
  const o = used('b', 1000, predicted)
  return { ...o, row: { ...o.row, barrel, pressure } }
}

const onBarrel = (barrel: number, predicted: number): Outcome => {
  const o = used('b', 1000, predicted)
  return { ...o, row: { ...o.row, barrel } }
}

const ofBullet = (bullet: string, barrel: number, predicted: number): Outcome => {
  const o = used(bullet, 1000, predicted)
  return { ...o, row: { ...o.row, barrel } }
}

/** A used row of table `table` at `charge` whose printed and model values follow charge^slope; pressures in bar and Pa. */
const onLadder = (
  table: string,
  charge: number,
  [printed, model]: [number, number],
  pressure?: { printed: number; model: number; modelPeak?: number },
): Outcome => ({
  ...outcome('b', 1000 * charge ** printed, {
    velocity: 1000 * charge ** model,
    pressure: pressure?.modelPeak ?? (pressure ? 3e8 * charge ** pressure.model : 3e8),
  }),
  row: {
    line: 2,
    cartridge: 'c',
    bullet: 'b',
    powder: 'p',
    table,
    charge,
    velocity: 1000 * charge ** printed,
    pressure: pressure && 3000 * charge ** pressure.printed,
  },
})

/** A row of {@link onLadder} on table `t1` whose bullet is a stand-in of 10 g printed as `printedBullet`. */
const standIn = (printedBullet: string, charge: number): Outcome => {
  const o = onLadder('t1', charge, [0.5, 0.4])
  return {
    ...o,
    row: { ...o.row, bullet: 'stand-in-c-10000mg', bulletMass: 10, printedBullet },
  }
}

describe('the charge elasticity of metricsOf', () => {
  it('takes the median slope over the groups of one table with three charges', () => {
    const p = { printed: 2, model: 1.5 }
    const rows = [
      ...[1, 2, 4].map((c) => onLadder('t1', c, [0.5, 0.4], p)),
      // on the velocity ladder, left out of the pressure fit for its model peak of 0
      onLadder('t1', 8, [0.5, 0.4], { ...p, modelPeak: 0 }),
      ...[2, 3, 5].map((c) => onLadder('t2', c, [0.7, 0.8])),
      ...[1, 2, 4].map((c) => onLadder('t3', c, [0.65, 1.6])),
      // two distinct charges: not a group
      ...[1, 1, 2].map((c) => onLadder('t4', c, [5, 5], p)),
    ]
    expect(metricsOf(rows, null).elasticity).toEqual({
      velocity: {
        model: expect.closeTo(0.8, 12),
        printed: expect.closeTo(0.65, 12),
        ratio: expect.closeTo(0.8 / 0.65, 12),
        groups: 3,
      },
      pressure: {
        model: expect.closeTo(1.5, 12),
        printed: expect.closeTo(2, 12),
        ratio: expect.closeTo(0.75, 12),
        groups: 1,
      },
    })
  })

  it('gives no ratio for a printed median not above 0 and no value without a group', () => {
    const falling = [1, 2, 4].map((c) => onLadder('t1', c, [-0.2, 0.3]))
    expect(metricsOf(falling, null).elasticity?.velocity).toMatchObject({
      printed: expect.closeTo(-0.2, 12),
      ratio: null,
    })
    expect(metricsOf(falling.slice(0, 2), null).elasticity).toEqual({
      velocity: null,
      pressure: null,
    })
  })

  it('keeps two printed stand-in bullets of one mass in separate ladders', () => {
    const rows = [standIn('A SP', 1), standIn('A SP', 2), standIn('B FMJ', 3), standIn('B FMJ', 4)]
    expect(metricsOf(rows, null).elasticity).toEqual({ velocity: null, pressure: null })
  })
})

describe('metricsOf', () => {
  it('counts a printed velocity on the edge of the band as covered', () => {
    expect(metricsOf([used('b', 1100, 1000)], 0.1).interval).toEqual({ coverage: 1 })
  })

  it('gives the errors per barrel class, a handgun under 300 mm', () => {
    const m = metricsOf(
      [
        withPressure(120, 1100, 2500),
        withPressure(299, 1100),
        withPressure(300, 1020),
        withPressure(610, 1020),
      ],
      null,
    )
    expect(m.byBarrel).toEqual({
      handgun: {
        rows: 2,
        velocity: { median: expect.closeTo(0.1, 12), p90: expect.closeTo(0.1, 12) },
        pressure: { median: expect.closeTo(0.2, 12), p90: expect.closeTo(0.2, 12), rows: 1 },
      },
      rifle: {
        rows: 2,
        velocity: { median: expect.closeTo(0.02, 12), p90: expect.closeTo(0.02, 12) },
        pressure: null,
      },
    })
  })
})

describe('evaluate', () => {
  it('calibrates the interval on the used training rows only', () => {
    const training = used('b', 1000, 1100)
    const { interval } = evaluate(
      [],
      [{ ...training, row: { ...training.row, barrel: 610 } }, refused],
    )
    expect(interval).toEqual({
      basis: 'training',
      byBarrel: { rifle: { halfWidth: expect.closeTo(0.0909091, 6), trainingRows: 1 } },
      trainingRows: 1,
    })
  })

  it('calibrates one half width per barrel class on the distance the coverage tests', () => {
    const r = evaluate(
      [onBarrel(120, 1090), onBarrel(610, 1030)],
      [onBarrel(120, 1100), onBarrel(610, 1020)],
    )
    // |model - printed| / model: 100 / 1100 and 20 / 1020, not 0.10 and 0.02
    expect(r.interval).toEqual({
      basis: 'training',
      byBarrel: {
        handgun: { halfWidth: expect.closeTo(0.0909091, 6), trainingRows: 1 },
        rifle: { halfWidth: expect.closeTo(0.0196078, 6), trainingRows: 1 },
      },
      trainingRows: 2,
    })
    // the handgun row at 90 / 1090 is inside its class's band, the rifle row at 30 / 1030 outside
    expect(r.overall.interval).toEqual({ coverage: 0.5 })
  })

  it('gives no coverage to a group with a row of a class without training rows', () => {
    const r = evaluate(
      [ofBullet('b1', 120, 1000), ofBullet('b1', 610, 1000), ofBullet('b2', 610, 1000)],
      [ofBullet('b', 610, 1020)],
      'bullet',
    )
    expect(r.interval.byBarrel).not.toHaveProperty('handgun')
    expect(r.overall.interval).toBeNull()
    expect(r.grouped?.groups.b1?.interval).toBeNull()
    expect(r.grouped?.groups.b2?.interval).toEqual({ coverage: 1 })
  })

  it('groups by bullet', () => {
    const r = evaluate([used('b1', 800, 800), used('b2', 800, 800)], [], 'bullet')
    expect(Object.keys(r.grouped?.groups ?? {})).toEqual(['b1', 'b2'])
  })
})

describe('changeOf', () => {
  const none = metricsOf([refused], null)
  const some = metricsOf([used('b', 800, 880)], 0.2)

  it('gives the difference only where both sides have a value', () => {
    expect(changeOf(none, some)).toEqual({
      usedRows: 1,
      velocityMedian: null,
      velocityP90: null,
      pressureMedian: null,
      pressureP90: null,
      intervalCoverage: null,
    })
    expect(changeOf(some, none)).toMatchObject({ usedRows: -1, velocityMedian: null })
    expect(changeOf(some, some)).toMatchObject({ velocityMedian: 0, intervalCoverage: 0 })
  })

  it('takes a missing group as none', () => {
    expect(changeOf(undefined, some)).toMatchObject({ usedRows: 1, velocityMedian: null })
    expect(changeOf(some, undefined)).toMatchObject({ usedRows: -1, intervalCoverage: null })
  })
})

const pressureRow = (table: string, modelBar: number, printedBar: number): Outcome => ({
  ...outcome('b', 1000, { velocity: 1000, pressure: modelBar * 1e5 }),
  row: {
    line: 2,
    cartridge: 'c',
    bullet: 'b',
    powder: 'p',
    table,
    charge: 1,
    velocity: 1000,
    pressure: printedBar,
  },
})

describe('pressureBoundOf and metricsOf pressureBound', () => {
  it('computes the conformal upper bound and leave-one-source-out coverage across 10 sources', () => {
    const excesses = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5]
    const rows = excesses.map((e, i) => pressureRow(`s${i}`, 3000, 3000 * (1 + e)))
    const { summary, boundFor } = pressureBoundOf(rows, 'validation')
    expect(summary).toEqual({
      basis: 'validation',
      level: 0.9,
      groupBy: 'table',
      upperBound: expect.closeTo(0.5, 12),
      groups: 10,
      minGroups: 9,
      rows: 10,
    })
    expect(metricsOf(rows, null, boundFor).pressureBound).toEqual({
      rows: 10,
      groups: 10,
      underPredicted: 1,
      coverage: expect.closeTo(0.9, 12),
      groupCoverage: expect.closeTo(0.9, 12),
    })
  })

  it('clamps negative conformal quantiles at 0 and drops LOSO coverage below 10 sources', () => {
    const neg = Array.from({ length: 10 }, (_, i) => pressureRow(`n${i}`, 3000, 2700))
    const negBound = pressureBoundOf(neg, 'validation')
    expect(negBound.summary.upperBound).toBe(0)
    expect(metricsOf(neg, null, negBound.boundFor).pressureBound).toEqual({
      rows: 10,
      groups: 10,
      underPredicted: 0,
      coverage: 1,
      groupCoverage: 1,
    })
    const nine = neg.slice(0, 9)
    const nineBound = pressureBoundOf(nine, 'validation')
    expect(nineBound.summary.upperBound).toBe(0)
    expect(metricsOf(nine, null, nineBound.boundFor).pressureBound?.coverage).toBeNull()
    expect(pressureBoundOf(neg.slice(0, 8), 'validation').summary.upperBound).toBeNull()
  })
})
