// RangeFoundry/workbench#26 (c): the ramp at the jump plus the record friction still in the case neck over the seating depth
import { interior } from '@rangefoundry/ballistics'
import { freeRuns } from '../../src/free-run.ts'
import type { Variant } from '../variant-harness.mts'

export const variant: Variant = { part: 'free-run', parameters: {}, interior, freeRun: freeRuns.neck }
