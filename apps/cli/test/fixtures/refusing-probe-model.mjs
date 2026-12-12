import { interior as gamma } from './gamma-model.mjs'

/** The gamma variant that gives no valid run for charges from 2.446 to 2.449 g: no row's, only the 1.02 probe of the 2.4 g rows. */
export function interior(load, options) {
  return load.charge > 2.446e-3 && load.charge <= 2.449e-3 ? { valid: false, reason: 'maxTime' } : gamma(load, options)
}
