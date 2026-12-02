import { describe, expect, it } from 'vitest'
import { nth } from '../src/errors.ts'
import { identifiability, logLeastSquares } from '../src/least-squares.ts'

/** One observation of y = e^t, its solution theta = 1, with the cost tolerance `tolerance`. */
const exponentialFit = (tolerance?: number) =>
  logLeastSquares({
    parameterCount: 1,
    observed: [Math.E],
    standardUncertainty: [1],
    weighted: true,
    floor: [0],
    first: [1],
    predict: (theta) => [Math.exp(nth(theta, 0))],
    maxIterations: 50,
    maxCondition: 1e3,
    ...(tolerance === undefined ? {} : { tolerance }),
    fail: (reason) => {
      throw new Error(reason)
    },
  })

/** Six observations of y = e^t, one far off; Huber loss on all of them when `huber` is set. */
const outlierFit = (extra: Partial<Parameters<typeof logLeastSquares>[0]> = {}) =>
  logLeastSquares({
    parameterCount: 1,
    observed: [1, 1.02, 0.98, 1.01, 0.99, 1.5],
    standardUncertainty: [0.02, 0.02, 0.02, 0.02, 0.02, 0.02],
    weighted: true,
    floor: [0, 0, 0, 0, 0, 0],
    first: [1, 1, 1, 1, 1, 1],
    predict: (theta) => Array.from({ length: 6 }, () => Math.exp(nth(theta, 0))),
    huber: { threshold: 1.5, count: 6 },
    maxIterations: 50,
    maxCondition: 1e3,
    fail: (reason) => {
      throw new Error(reason)
    },
    ...extra,
  })

/** Two observations that depend on theta_0 - theta_1 only. */
const differenceModel = (t: number[]) => [
  Math.exp(nth(t, 0) - nth(t, 1)),
  2 * Math.exp(nth(t, 0) - nth(t, 1)),
]

/** Run 0: y = exp(t0 + t1); run 1: y = exp(t1). */
const twoRuns = (t: number[], k: number) =>
  k === 0 ? [Math.exp(nth(t, 0) + nth(t, 1))] : [Math.exp(nth(t, 1))]

// two unit-variance columns with correlation rho of the information
const correlatedColumns = (rho: number) => [
  [1, rho],
  [0, Math.sqrt(1 - rho * rho)],
]

describe('shared least-squares loop: rejected candidates and the tolerance', () => {
  it('rejects a candidate without a prediction and recovers by raising lambda', () => {
    // y = exp(theta) with observation e: solution theta = 1; trials above 1.5 have no prediction
    const candidates: { trial: number; current: number; ok: boolean }[] = []
    const r = logLeastSquares({
      parameterCount: 1,
      observed: [Math.E],
      standardUncertainty: [1],
      weighted: true,
      floor: [0],
      first: [1],
      predict: (theta, accepted) => {
        const trial = nth(theta, 0)
        const current = nth(accepted, 0)
        const ok = trial <= 1.5
        // Jacobian calls sit one central-difference step (1e-3) from the accepted iterate
        if (Math.abs(Math.abs(trial - current) - 1e-3) > 1e-12)
          candidates.push({ trial, current, ok })
        return ok ? [Math.exp(trial)] : null
      },
      maxIterations: 50,
      maxCondition: 1e3,
      fail: (reason) => {
        throw new Error(reason)
      },
    })
    expect(Math.abs(nth(r.theta, 0) - 1)).toBeLessThan(1e-8)
    const rejected = candidates.filter((c) => !c.ok)
    expect(rejected.length).toBeGreaterThan(0)
    expect(r.iterations).toBeGreaterThan(candidates.length - rejected.length)
    // each candidate is predicted with the accepted iterate as `current`, not with itself
    expect(candidates[0]).toMatchObject({ current: 0, ok: false })
    expect(candidates.find((c) => c.ok)?.current).toBe(0)
  })

  it('stops at the tolerance of an accepted step that gains less than it', () => {
    // below 0.99, the predicted decrease of the third step, rejected with a cost 41 % up: at or above it the fit ends there
    const loose = exponentialFit(0.97)
    expect(loose.iterations).toBeLessThan(exponentialFit().iterations)
    expect(nth(loose.theta, 0)).toBeGreaterThan(0)
    expect(Math.abs(nth(loose.theta, 0) - 1)).toBeGreaterThan(1e-8)
  })
})

describe('shared least-squares loop: stop rules and Huber weights', () => {
  it('reports a step below 1e-8 as the stop rule', () => {
    const r = outlierFit()
    expect(r.stop).toBe('smallStep')
  })

  it('ends a large-residual fit at its first rejected step that no longer changes the cost', () => {
    // y = e^(t x), x = 1 to 4: the minimum is reached at iteration 9, after which 14 rejected steps grew the damping to a step below 1e-8
    const r = logLeastSquares({
      parameterCount: 1,
      observed: [0, 5.2, 0.9, 0.4],
      standardUncertainty: [1, 1, 1, 1],
      weighted: true,
      floor: [0, 0, 0, 0],
      first: [1, 1, 1, 1],
      predict: (theta) => [1, 2, 3, 4].map((x) => Math.exp(nth(theta, 0) * x)),
      maxIterations: 50,
      maxCondition: 1e3,
      fail: (reason) => {
        throw new Error(reason)
      },
    })
    expect([r.stop, r.iterations]).toEqual(['stalled', 10])
    expect(Math.abs(nth(r.theta, 0) - 0.10219114613349162)).toBeLessThan(1e-9)
  })

  it('reports a cost drop below the tolerance as the stop rule', () => {
    expect(outlierFit({ tolerance: 0.999 }).stop).toBe('stalled')
  })

  it('settles the down-weighted rows of a ladder with one outlier', () => {
    const r = outlierFit()
    expect(r.weightsSettled).toBe(true)
  })

  it('reports rows that changed weight over the last accepted step as not settled', () => {
    // two rows at the start value and four far above it: the one accepted step moves the iterate so that the first two, within the threshold before it, lie beyond it after
    const r = outlierFit({
      observed: [1, 1, 1.04, 1.04, 1.04, 1.04],
      huber: { threshold: 0.8, count: 6 },
      tolerance: 0.999,
    })
    expect(r.stop).toBe('stalled')
    expect(r.weightsSettled).toBe(false)
  })
})

describe('shared least-squares loop: conditioning', () => {
  it('reports the weak direction of an ill-conditioned fit', () => {
    // y depends on theta_0 - theta_1 only: J d = 0 for d = (1, 1)/sqrt(2)
    let failure: { reason: string; direction?: number[] | undefined } | undefined
    try {
      logLeastSquares({
        parameterCount: 2,
        observed: [2, 4],
        standardUncertainty: [1, 1],
        weighted: true,
        floor: [0, 0],
        first: differenceModel([0, 0]),
        predict: (trial) => differenceModel(trial),
        maxIterations: 10,
        maxCondition: 1e3,
        fail: (reason, _theta, extra) => {
          failure = { reason, direction: extra?.direction }
          throw new Error(reason)
        },
      })
    } catch {}
    expect(failure?.reason).toBe('ill-conditioned')
    const direction = failure?.direction ?? []
    const d0 = nth(direction, 0)
    const d1 = nth(direction, 1)
    expect(Math.abs(Math.abs(d0) - Math.SQRT1_2)).toBeLessThan(1e-9)
    expect(Math.abs(d0 - d1)).toBeLessThan(1e-9)
  })
})

describe('shared least-squares loop: runs', () => {
  it('evaluates a run only for the parameters that move it', () => {
    // run 0: y = exp(t0 + t1); run 1: y = exp(t1); parameter 0 does not move run 1
    const calls: { k: number; moved: number }[] = []
    const r = logLeastSquares({
      parameterCount: 2,
      observed: [Math.E, Math.exp(0.5)],
      standardUncertainty: [1, 1],
      weighted: true,
      floor: [0, 0],
      first: [1, 1],
      predict: (trial, current, k) => {
        if (k === undefined) return [...twoRuns(trial, 0), ...twoRuns(trial, 1)]
        calls.push({ k, moved: trial.findIndex((x, l) => x !== current[l]) })
        return twoRuns(trial, k)
      },
      runs: [1, 1],
      moves: (j, k) => j === 1 || k === 0,
      maxIterations: 50,
      maxCondition: 1e3,
      fail: (reason) => {
        throw new Error(reason)
      },
    })
    expect(Math.abs(nth(r.theta, 0) - 0.5)).toBeLessThan(1e-6)
    expect(Math.abs(nth(r.theta, 1) - 0.5)).toBeLessThan(1e-6)
    expect(calls.some((c) => c.k === 1 && c.moved === 1)).toBe(true)
    expect(calls.some((c) => c.k === 1 && c.moved === 0)).toBe(false)
  })
})

describe('shared least-squares loop: the solution', () => {
  it('reuses the accepted prediction and Jacobian at the solution', () => {
    // y_i = 2 e^t0 exp(-0.3 e^t1 x_i) with fixed noise; the loop ends on a step below 1e-8
    const xs = [0, 1, 2, 3, 4, 5]
    const model = (t: number[]) =>
      xs.map((x) => 2 * Math.exp(nth(t, 0) - 0.3 * Math.exp(nth(t, 1)) * x))
    const noise = [1, -1, 0.5, -1.5, 0.8, 0.3]
    const observed = model([0.4, -0.2]).map((v, i) => v + 0.01 * nth(noise, i))
    const returned: (readonly number[])[] = []
    let calls = 0
    const r = logLeastSquares({
      parameterCount: 2,
      observed,
      standardUncertainty: xs.map(() => 0.01),
      weighted: true,
      floor: xs.map(() => 0),
      first: model([0, 0]),
      predict: (trial) => {
        calls++
        const p = model(trial)
        returned.push(p)
        return p
      },
      maxIterations: 50,
      maxCondition: 1e3,
      fail: (reason) => {
        throw new Error(reason)
      },
    })
    // measured: 5 accepted candidates and 6 Jacobians of 4 calls; the sixth step is below 1e-8, calls nothing and leaves the Jacobian current, so none is recomputed at the solution
    expect([r.iterations, calls]).toEqual([6, 29])
    expect(returned).toContain(r.predicted)
    expect(r.predicted).toEqual(model(r.theta))
  })
})

describe('identifiability', () => {
  it('gives the two-parameter closed forms', () => {
    const rho = 0.9
    const r = identifiability(correlatedColumns(rho))
    expect(r.varianceInflation[0]).toBeCloseTo(1 / (1 - rho * rho), 9)
    expect(r.conditionNumber ** 2).toBeCloseTo((1 + rho) / (1 - rho), 9)
    expect(nth(r.correlation, 0)[1]).toBeCloseTo(-rho, 12)
    expect(r.conditionalSigma).toEqual([1, 1])
    expect(r.standardUncertainty[0]).toBeCloseTo(
      nth(r.conditionalSigma, 0) * Math.sqrt(nth(r.varianceInflation, 0)),
      12,
    )
  })

  it('gives independent columns unit inflation and a singular matrix a huge one', () => {
    expect(identifiability(correlatedColumns(0)).varianceInflation).toEqual([1, 1])
    const s = identifiability([[1, 2]])
    expect(s.varianceInflation).toEqual([Infinity, Infinity])
    expect(s.standardUncertainty).toEqual([Infinity, Infinity])
    expect(s.conditionNumber).toBe(Infinity)
    expect(s.correlation.flat().every((x) => Number.isFinite(x))).toBe(true)
  })

  it('leaves a parameter outside the null direction of a singular design finite', () => {
    // columns 0 and 1 are equal, column 2 is orthogonal to them
    const s = identifiability([
      [1, 1, 0],
      [0, 0, 1],
    ])
    expect(s.varianceInflation[0]).toBe(Infinity)
    expect(s.varianceInflation[1]).toBe(Infinity)
    expect(s.varianceInflation[2]).toBeCloseTo(1, 9)
    expect(s.standardUncertainty[2]).toBeCloseTo(1, 9)
    expect(s.conditionNumber).toBe(Infinity)
  })
})
