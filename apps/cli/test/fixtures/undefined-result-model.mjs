import { interior as core } from '@rangefoundry/ballistics'

/** The core model with no result at all for charges above 2.3 g. */
export function interior(load, options) {
  return load.charge > 2.3e-3 ? undefined : core(load, options)
}
