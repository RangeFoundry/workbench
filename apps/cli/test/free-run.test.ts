import type { InteriorLoad } from '@rangefoundry/ballistics'
import { describe, expect, it } from 'vitest'
import { freeRuns } from '../src/free-run.ts'

/** What the variants read of a load: the start pressure and the bore resistance, Pa and m. */
const loadWith = (resistance: InteriorLoad['resistance'], startPressure = 30e6) =>
  ({ startPressure, resistance }) as InteriorLoad

// a ramp of 20 MPa over 5 mm from travel 0 and a friction pressure of 10 MPa
const ramped = loadWith({
  friction: 10e6,
  engraving: [
    { travel: 0, pressure: 20e6 },
    { travel: 0.005, pressure: 0 },
  ],
})
// the record law of every catalogue powder: friction alone
const frictionOnly = loadWith({ friction: 10e6 })
const seated = { depth: 0.01, length: 0.04 }

/** The engraving profile of `load`, each point as [travel mm, pressure MPa] rounded to 6 places. */
const profile = (load: InteriorLoad) =>
  (load.resistance?.engraving ?? []).map((p) => [
    Number((p.travel * 1e3).toFixed(6)),
    Number((p.pressure / 1e6).toFixed(6)),
  ])

describe('ramp', () => {
  it('starts the ramp at the jump and keeps the friction', () => {
    const load = freeRuns.ramp(ramped, { ...seated, jump: 0.001 })
    expect(profile(load)).toEqual([
      [1, 20],
      [6, 0],
    ])
    expect(load.resistance?.friction).toBe(10e6)
  })

  it('starts it at 0 for a jammed bullet and for an unknown jump', () => {
    for (const jump of [-0.0003, undefined])
      expect(profile(freeRuns.ramp(ramped, { ...seated, jump }))).toEqual([
        [0, 20],
        [5, 0],
      ])
  })
})

describe('start', () => {
  it('holds the start pressure less the friction over the free run of a law without a ramp', () => {
    expect(profile(freeRuns.start(frictionOnly, { ...seated, jump: 0.001 }))).toEqual([
      [0, 20],
      [1, 20],
    ])
  })

  it('steps down to the ramp at the lands where the hold is above its first pressure', () => {
    const load = freeRuns.start(loadWith(ramped.resistance, 40e6), { ...seated, jump: 0.001 })
    expect(profile(load)).toEqual([
      [0, 30],
      [1, 30],
      [1.000001, 20],
      [6, 0],
    ])
  })

  it('holds the ramp first pressure where it is above the start pressure less the friction', () => {
    expect(profile(freeRuns.start(loadWith(ramped.resistance, 25e6), { ...seated, jump: 0.001 }))).toEqual([
      [0, 20],
      [1, 20],
      [6, 0],
    ])
  })

  it('leaves a jammed load as it is', () => {
    expect(profile(freeRuns.start(ramped, { ...seated, jump: 0 }))).toEqual([
      [0, 20],
      [5, 0],
    ])
    expect(freeRuns.start(frictionOnly, { ...seated, jump: 0 }).resistance?.engraving).toBeUndefined()
  })
})

describe('neck', () => {
  it('adds the friction per bullet length over the seating depth, falling to 0, at a jump of 0', () => {
    expect(profile(freeRuns.neck(frictionOnly, { ...seated, jump: 0 }))).toEqual([
      [0, 2.5],
      [10, 0],
    ])
  })

  it('adds the moved ramp on top, with a step at the lands', () => {
    expect(profile(freeRuns.neck(ramped, { ...seated, jump: 0.001 }))).toEqual([
      [0, 2.5],
      [1, 2.25],
      [1.000001, 22.25],
      [6, 1],
      [10, 0],
    ])
  })

  it('keeps one point where a step lies closer to the next travel than its width', () => {
    // the second depth lies one rounded step width after the lands
    for (const [depth, jump] of [
      [0.005 + 0.5e-9, 0.005],
      [0.004000001, 0.004],
    ] as const) {
      const travels = (freeRuns.neck(ramped, { depth, length: 0.04, jump }).resistance?.engraving ?? []).map(
        (p) => p.travel,
      )
      expect(travels.every((t, i) => i === 0 || t > (travels[i - 1] ?? t))).toBe(true)
      expect(travels).toHaveLength(4)
    }
  })

  it('takes at most the bullet length as the depth, and no neck term for a bullet above the mouth', () => {
    expect(profile(freeRuns.neck(frictionOnly, { depth: 0.05, length: 0.04 }))).toEqual([
      [0, 10],
      [40, 0],
    ])
    expect(freeRuns.neck(frictionOnly, { depth: -0.001, length: 0.04 }).resistance?.engraving).toBeUndefined()
  })
})
