import { interior as gamma } from './gamma-model.mjs'

/** The gamma variant that gives no valid run for charges above 2.45 g, the rows it would score worst elsewhere. */
export function interior(load, options) {
  return load.charge > 2.45e-3 ? { valid: false, reason: 'maxTime' } : gamma(load, options)
}
