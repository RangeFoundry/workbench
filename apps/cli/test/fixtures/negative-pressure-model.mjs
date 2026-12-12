import { interior as core } from '@rangefoundry/ballistics'

/** The core model with a breech pressure below 0 at the first point of its curve. */
export function interior(load, options) {
  const result = core(load, options)
  if (!result.valid) return result
  const [first, ...rest] = result.points
  return { ...result, points: [{ ...first, breechPressure: -1 }, ...rest] }
}
