// RangeFoundry/workbench#26 (a): the engraving ramp at the jump, only the friction over the free run
import { interior } from '@rangefoundry/ballistics'
import { freeRuns } from '../../src/free-run.ts'
import type { Variant } from '../variant-harness.mts'

export const variant: Variant = { part: 'free-run', parameters: {}, interior, freeRun: freeRuns.ramp }
