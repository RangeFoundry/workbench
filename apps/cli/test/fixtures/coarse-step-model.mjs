import { interior as core } from '@rangefoundry/ballistics'

/** The core model with a largest step 10 times the default, about 10 times faster, for tests that run it hundreds of thousands of times. */
export function interior(load, options) {
  return core(load, { outputStep: 2e-5, ...options })
}
