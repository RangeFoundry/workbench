import { describe, expect, it } from 'vitest'
import type { Outcome, Prediction } from '../src/evaluate.ts'
import { changeOf, evaluate, metricsOf, pressureBoundsOf } from '../src/metrics.ts'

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
    // printed = model * (1 + h) sits at +1.64485 sigma (Phi = 0.95), in the top PIT decile
    expect(metricsOf([used('b', 1100, 1000)], 0.1).interval).toEqual({
      coverage: 1,
      pit: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
    })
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
    // the handgun row at 90 / 1090 is inside its class's band, the rifle row at 30 / 1030 outside; both printed values sit below the model in the lowest PIT decile
    expect(r.overall.interval).toEqual({
      coverage: 0.5,
      pit: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    })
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
    expect(r.grouped?.groups.b2?.interval).toEqual({
      coverage: 1,
      pit: [0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
    })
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

/** A used row of source `table` whose printed peak pressure is `r` above the model's 3000 bar. */
const fromSource = (table: string, r: number): Outcome => {
  const o = used('b', 1000, 1000)
  return { ...o, row: { ...o.row, table, pressure: 3000 * (1 + r) } }
}

/** `n` sources of one row each, source i printed i % above the model. */
const sources = (n: number) =>
  Array.from({ length: n }, (_, i) => fromSource(`s${i + 1}`, (i + 1) / 100))

describe('the conformal pressure bound', () => {
  it('takes the 19th of 20 source scores, each the largest signed printed over model of its rows', () => {
    const rows = [
      // largest of -0.3 and -0.1: a score by magnitude would be 0.3
      fromSource('s1', -0.3),
      fromSource('s1', -0.1),
      ...sources(20).slice(1),
      fromSource('s20', 0.05),
      // no printed pressure, and a model peak of 0: not counted
      { ...fromSource('s21', 0.5), row: { ...fromSource('s21', 0.5).row, pressure: undefined } },
      { ...fromSource('s22', 0.5), prediction: { velocity: 1000, pressure: 0 } },
    ]
    const bound = pressureBoundsOf(rows)
    expect(bound.overall).toEqual({
      upper: expect.closeTo(0.19, 12),
      rank: 19,
      rows: 22,
      sources: 20,
    })
    expect(bound.bySourceClass).toEqual({ other: bound.overall })
  })

  it('takes the largest of 9 sources, none of 8, and is null without a pressure row', () => {
    expect(pressureBoundsOf(sources(9)).overall).toEqual({
      upper: expect.closeTo(0.09, 12),
      rank: 9,
      rows: 9,
      sources: 9,
    })
    expect(pressureBoundsOf(sources(8)).overall?.upper).toBeNull()
    expect(pressureBoundsOf([used('b', 1000, 1000)]).overall).toBeNull()
  })
})
