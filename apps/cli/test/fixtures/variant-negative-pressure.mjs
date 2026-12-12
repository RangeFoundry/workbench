import { interior as core } from '@rangefoundry/ballistics'

/** A harness variant whose last curve point has a breech pressure below 0. */
export const variant = {
  part: 'test',
  parameters: {},
  interior(load, options) {
    const result = core(load, options)
    if (!result.valid) return result
    const last = result.points.at(-1)
    return { ...result, points: [...result.points.slice(0, -1), { ...last, breechPressure: -1 }] }
  },
}
