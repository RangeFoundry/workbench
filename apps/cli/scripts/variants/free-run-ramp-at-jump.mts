// #26 (a): the free run as the workbench runs it, the engraving ramp moved to the jump
import { rampAtJump } from '@rangefoundry/ballistics'
import { freeRun } from '../free-run.mts'
import type { Variant } from '../variant-harness.mts'

export const variant: Variant = {
  part: 'free-run',
  parameters: {},
  interior: freeRun((load, facts) => rampAtJump(load.resistance, facts.jump)),
}
