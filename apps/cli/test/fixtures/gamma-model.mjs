import { interior as core } from '@rangefoundry/ballistics'

/** The core model with the ratio of specific heats of the gas 0.05 higher. */
export function interior(load, options) {
  return core({ ...load, propellant: { ...load.propellant, gamma: load.propellant.gamma + 0.05 } }, options)
}
