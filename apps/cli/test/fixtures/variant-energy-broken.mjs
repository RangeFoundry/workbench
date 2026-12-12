import { interior as core } from '@rangefoundry/ballistics'

/** A harness variant whose muzzle velocity is 0.1 % above the one its energy terms carry. */
export const variant = {
  part: 'test',
  parameters: {},
  interior(load, options) {
    const result = core(load, options)
    return result.valid ? { ...result, muzzleVelocity: result.muzzleVelocity * 1.001 } : result
  },
}
