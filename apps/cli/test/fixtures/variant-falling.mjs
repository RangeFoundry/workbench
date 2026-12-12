import { interior as core } from '@rangefoundry/ballistics'

/** A harness variant whose muzzle velocity drops by 10 % above 2.5 g of charge, so it falls from 2.4 to 2.6 g. */
export const variant = {
  part: 'test',
  parameters: {},
  interior(load, options) {
    const result = core(load, options)
    return result.valid && load.charge > 0.0025 ? { ...result, muzzleVelocity: result.muzzleVelocity * 0.9 } : result
  },
}
