/** Whether this browser shows records of low confidence in lists, pickers and search; off until the user switches it on. */
import { useSyncExternalStore } from 'react'
import { storedChoice } from './stored-choice.ts'

const choice = storedChoice(
  'showLowConfidence',
  (text) => text === 'true',
  (on) => (on ? 'true' : null),
)

/** The choice, read outside React. */
export const readShowLow = choice.read

/** The choice, following every tab of this browser. */
export const useShowLow = () => useSyncExternalStore(choice.subscribe, choice.read, () => false)

/** Switches low-confidence records on or off in every tab of this browser. */
export const setShowLow = choice.set
