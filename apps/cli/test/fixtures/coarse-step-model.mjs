import { interior as core } from '@rangefoundry/ballistics'

/** The core model with a largest step 50 times the default, several times faster, for tests that run it hundreds of thousands of times. */
export function interior(load, options) {
  return core(load, { outputStep: 1e-4, ...options })
}
