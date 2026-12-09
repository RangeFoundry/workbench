// #26 (b): the shot-start resistance held as a constant force over the free run, then the ramp from the jump

import { freeRun, startForce } from '../free-run.mts'
import type { Variant } from '../variant-harness.mts'

export const variant: Variant = {
  part: 'free-run',
  parameters: {},
  interior: freeRun((load, facts) => startForce(load.resistance, facts.jump)),
}
