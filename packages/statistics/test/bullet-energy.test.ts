import { describe, expect, it } from 'vitest'
import { ipscPowerFactor, kineticEnergy, minimumImpulse } from '../src/index.ts'

const grain = 6.479891e-5

describe('bullet energy and power factors', () => {
  it('gives 0.5 m v^2: 10 g at 800 m/s is 3200 J', () => {
    expect(kineticEnergy(0.01, 800)).toBeCloseTo(3200, 9)
  })

  it('gives the IPSC power factor: 124 gr at 1100 ft/s is 136.4', () => {
    expect(ipscPowerFactor(124 * grain, 1100 * 0.3048)).toBeCloseTo(136.4, 9)
  })

  it('gives the minimum impulse: 124 gr at 360 m/s is 0.1 * 8.03506 g * 360 m/s', () => {
    expect(minimumImpulse(124 * grain, 360)).toBeCloseTo(289.26, 2)
  })
})
