// RangeFoundry/workbench#26 (b): the jammed load's shot-start resistance held over the free run, then the ramp from the jump
import { interior } from '@rangefoundry/ballistics'
import { freeRuns } from '../../src/free-run.ts'
import type { Variant } from '../variant-harness.mts'

export const variant: Variant = { part: 'free-run', parameters: {}, interior, freeRun: freeRuns.start }
