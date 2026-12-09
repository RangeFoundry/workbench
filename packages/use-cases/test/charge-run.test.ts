import { interior } from '@rangefoundry/ballistics'
import { describe, expect, it } from 'vitest'
import {
  type ChargeContext,
  chargeBody,
  chargeTargetExample,
  inlineRunner,
  runChargeTarget,
} from '../src/index.ts'

/** The charge solver's run configuration (`interiorApiDefaults`, `caps.chargeSteps`). */
const config = { maxTime: 0.04, maxSteps: 10000 }
const { load } = chargeTargetExample
const nominal = (() => {
  const r = interior(load, config)
  if (!r.valid) throw new Error(r.reason)
  return r
})()

// one CIP Pmax, bar, of twice the nominal peak: 50 % of the limit is the nominal peak pressure
const twiceRifle = {
  id: 'twice-rifle',
  name: 'twice-rifle',
  published: '2020-01-01',
  pressureMethod: 'transducer' as const,
  provenance: { kind: 'published' as const, sources: [{ title: 'Test sheet' }] },
  values: [{ symbol: 'Pmax' as const, value: (2 * nominal.peakBreechPressure) / 1e5 }],
}
const context: ChargeContext = {
  compute: inlineRunner,
  findCartridge: () => twiceRifle,
  findPowder: (id) => {
    throw new Error(`no powder ${id}`)
  },
}
/** The fields of an answer these tests read. */
type Answer = {
  limitingTarget?: string
  target: object
  secondTarget: { percentOfLimit?: number }
  achievedValue: number
  charge: number
  result: { muzzleVelocity: number }
}
const solve = async (request: unknown) => {
  const { status, payload } = await runChargeTarget(context, chargeBody.parse(request))
  return { status, body: payload as Answer }
}

describe('runChargeTarget with two targets', () => {
  it('answers the smaller charge of two targets and names the limiting one', async () => {
    const velocity = { kind: 'muzzleVelocity', value: nominal.muzzleVelocity }
    // 40 % of twice the nominal peak: below the nominal charge that gives the velocity
    const share = { kind: 'peakPressure', value: 40, unit: 'percentOfLimit' }
    const { status, body } = await solve({
      load,
      cartridge: 'twice-rifle',
      target: velocity,
      secondTarget: share,
    })
    expect(status).toBe(200)
    expect(body.limitingTarget).toBe('secondTarget')
    expect(body.target).toEqual(velocity)
    expect(body.secondTarget.percentOfLimit).toBe(40)
    const pressure = 0.8 * nominal.peakBreechPressure
    expect(Math.abs(body.achievedValue - pressure)).toBeLessThanOrEqual(1e-6 * pressure)
    expect(body.result.muzzleVelocity).toBeLessThan(nominal.muzzleVelocity)
    const swapped = await solve({
      load,
      cartridge: 'twice-rifle',
      target: share,
      secondTarget: velocity,
    })
    expect(swapped.body.limitingTarget).toBe('target')
    expect(swapped.body.charge).toBe(body.charge)
    // a pressure no allowed charge reaches sets no bound
    const unbound = await solve({
      load,
      target: velocity,
      secondTarget: { kind: 'peakPressure', value: 1e11 },
    })
    expect(unbound.status).toBe(200)
    expect(unbound.body.limitingTarget).toBe('target')
  })

  it('refuses two targets where one is not reached and names it', async () => {
    const { status, body } = await solve({
      load,
      target: { kind: 'peakPressure', value: 1e8 },
      secondTarget: { kind: 'muzzleVelocity', value: 1 },
    })
    expect(status).toBe(422)
    expect(body).toMatchObject({
      reason: 'belowRange',
      target: { kind: 'peakPressure', value: 1e8 },
      secondTarget: { kind: 'muzzleVelocity', value: 1 },
      refusedTarget: 'secondTarget',
      notice: 'simulation, not load data',
    })
  })
})
