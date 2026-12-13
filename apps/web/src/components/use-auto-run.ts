import { useSyncExternalStore } from 'react'
import { readAutoRun, subscribeAutoRun } from '../lib/workbench-defaults.ts'
import type { Outcome } from './workbench-outcome.ts'

/** Whether Run automatically is switched on in Settings. */
export const useAutoRun = () => useSyncExternalStore(subscribeAutoRun, readAutoRun, () => true)

/** Run shows while Run automatically is off, or after a failed run. */
export const useRunShown = (outcome: Outcome | undefined) => !useAutoRun() || outcome?.kind === 'error'
