// #26 (c): the start force of (b) plus a case-neck friction over the seating depth, on every row

import { freeRun, neckFriction, neckStress } from '../free-run.mts'
import type { Variant } from '../variant-harness.mts'

export const variant: Variant = {
  part: 'free-run',
  parameters: { neckStress },
  interior: freeRun(neckFriction),
}
