import { interior as core } from '@rangefoundry/ballistics'

/** The core model run at 5.29e-6 kg2 over the charge, so its velocity falls as the charge rises. */
export function interior(load, options) {
  return core({ ...load, charge: 5.29e-6 / load.charge }, options)
}
