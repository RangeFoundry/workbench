import { describe, expect, it } from 'vitest'
import { foldAggregate, pairedChange, type RowError } from '../src/paired.ts'

const e = (row: number, cartridge: string, velocity: number, pressure?: number): RowError => ({
  row,
  cartridge,
  velocity,
  pressure,
})

const rowsOf = (errors: number[]) =>
  ['a', 'b', 'c'].flatMap((cartridge, k) =>
    errors.map((error, i) => e(3 * k + i, cartridge, error)),
  )

describe('pairedChange', () => {
  it('compares the absolute errors of the rows both sides ran', () => {
    const baseline = [e(0, 'a', 0.03), e(1, 'a', -0.05), e(2, 'b', 0.01), e(7, 'b', 0.5)]
    const candidate = [e(0, 'a', -0.02), e(1, 'a', 0.04), e(2, 'b', 0.01), e(9, 'c', 0.9)]
    const r = pairedChange(baseline, candidate)
    // rows 7 and 9 have one side only
    expect(r.velocity).toMatchObject({ rows: 3, cartridges: 2 })
    // 0.01, 0.03, 0.05 against 0.01, 0.02, 0.04
    expect(r.velocity?.median.baseline).toBeCloseTo(0.03, 12)
    expect(r.velocity?.median.candidate).toBeCloseTo(0.02, 12)
    expect(r.velocity?.median.change).toBeCloseTo(-0.01, 12)
    // rank 0.9 * 2 = 1.8: 0.03 + 0.8 * 0.02 and 0.02 + 0.8 * 0.02
    expect(r.velocity?.p90.baseline).toBeCloseTo(0.046, 12)
    expect(r.velocity?.p90.candidate).toBeCloseTo(0.036, 12)
    expect(r.pressure).toBeNull()
  })

  it('pairs a pressure only on the rows that print one', () => {
    const baseline = [e(0, 'a', 0.01, 0.2), e(1, 'a', 0.01), e(2, 'b', 0.01, -0.1)]
    const candidate = [e(0, 'a', 0.01, 0.1), e(1, 'a', 0.01), e(2, 'b', 0.01, -0.1)]
    const r = pairedChange(baseline, candidate)
    expect(r.velocity?.rows).toBe(3)
    expect(r.pressure).toMatchObject({ rows: 2, cartridges: 2 })
    // 0.1 and 0.2 against 0.1 and 0.1
    expect(r.pressure?.median.change).toBeCloseTo(-0.05, 12)
  })

  it('draws whole cartridges: cartridges with the same rows give no spread', () => {
    const r = pairedChange(rowsOf([0.01, 0.03, 0.05]), rowsOf([0.02, 0.02, 0.09]))
    // every draw of three cartridges holds each row equally often, so a draw of rows would spread and a draw of cartridges does not
    expect(r.velocity?.median).toMatchObject({
      change: expect.closeTo(-0.01, 12),
      standardError: expect.closeTo(0, 12),
    })
    expect(r.velocity?.p90.standardError).toEqual(expect.closeTo(0, 12))
  })

  it('gives the spread of the change over the draws of two unlike cartridges', () => {
    // a alone changes by -0.02, b alone by +0.02, both together by 0: the draws are -0.02, 0, 0, +0.02, each equally likely
    const r = pairedChange([e(0, 'a', 0.03), e(1, 'b', 0.03)], [e(0, 'a', 0.01), e(1, 'b', 0.05)])
    expect(r.velocity?.median.change).toBeCloseTo(0, 12)
    // the standard deviation of that distribution is the root of 0.0002; 2,000 draws estimate it to about 2 %
    expect(Math.abs((r.velocity?.median.standardError ?? 0) - Math.sqrt(0.0002))).toBeLessThan(
      0.001,
    )
  })
})

describe('pairedChange by barrel class', () => {
  it('pairs the rows of each class, the class of a baseline row without one from the candidate', () => {
    const baseline = [e(0, 'a', 0.1), e(1, 'b', -0.02)]
    const candidate: RowError[] = [
      { ...e(0, 'a', -0.05), barrel: 'handgun' },
      { ...e(1, 'b', 0.03), barrel: 'rifle' },
    ]
    const { byBarrel } = pairedChange(baseline, candidate)
    expect(byBarrel.handgun.velocity).toMatchObject({
      rows: 1,
      median: { baseline: 0.1, candidate: 0.05, change: expect.closeTo(-0.05, 12) },
    })
    expect(byBarrel.rifle.velocity).toMatchObject({
      rows: 1,
      p90: { baseline: 0.02, candidate: 0.03, change: expect.closeTo(0.01, 12) },
    })
    expect(byBarrel.rifle.pressure).toBeNull()
  })
})

const estimated = (x: RowError): RowError => ({ ...x, capacity: 'estimated' })

describe('pairedChange with estimated capacities', () => {
  it('leaves out a row whose capacity is estimated on either side', () => {
    const baseline = [e(0, 'a', 0.01), e(1, 'a', 0.02), estimated(e(2, 'b', 0.5))]
    const candidate = [e(0, 'a', 0.01), estimated(e(1, 'a', 0.9)), estimated(e(2, 'b', 0.4))]
    expect(pairedChange(baseline, candidate).velocity).toMatchObject({ rows: 1, cartridges: 1 })
  })
})

const cartridgeRows = (name: string, first: number) =>
  [0.01, -0.03, 0.05].map((error, i) => e(first + i, name, error))

describe('foldAggregate', () => {
  it('pools the absolute errors of every fold', () => {
    const r = foldAggregate([[e(0, 'a', 0.01), e(1, 'a', -0.03)], [e(2, 'b', 0.05, -0.2)]])
    // 0.01, 0.03, 0.05; P90 at rank 1.8: 0.03 + 0.8 * 0.02
    expect(r.velocity).toMatchObject({ rows: 3, cartridges: 2 })
    expect(r.velocity?.median.value).toBeCloseTo(0.03, 12)
    expect(r.velocity?.p90.value).toBeCloseTo(0.046, 12)
    // one cartridge is drawn in every draw, so the pooled value does not spread
    expect(r.pressure).toEqual({
      rows: 1,
      cartridges: 1,
      median: { value: expect.closeTo(0.2, 12), standardError: expect.closeTo(0, 12) },
      p90: { value: expect.closeTo(0.2, 12), standardError: expect.closeTo(0, 12) },
    })
  })

  it('draws whole cartridges: folds of cartridges with the same errors give no spread', () => {
    const r = foldAggregate([cartridgeRows('a', 0), cartridgeRows('b', 3), cartridgeRows('c', 6)])
    expect(r.velocity?.median).toEqual({
      value: expect.closeTo(0.03, 12),
      standardError: expect.closeTo(0, 12),
    })
    expect(r.velocity?.p90.standardError).toEqual(expect.closeTo(0, 12))
  })
})
