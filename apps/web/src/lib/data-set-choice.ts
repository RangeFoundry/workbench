/** The data sets this browser has switched on, `defaultSets` until the user chooses; kept apart from the set files so that Node scripts can import it. */
import { useSyncExternalStore } from 'react'
import { storedChoice } from './stored-choice.ts'

const setId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The sets on in a browser that never chose: none, a set is opt-in; a set this build does not list is skipped (`setIndexes`). */
export const defaultSets: readonly string[] = []

/** The stored ids, sorted and each once; no stored choice reads as `defaultSets`, anything that is not a list of set ids as none. */
export function parseOnSets(text: string | null): string[] {
  if (text === null) return [...defaultSets]
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  const ids = value.filter((v): v is string => typeof v === 'string' && setId.test(v))
  return [...new Set(ids)].toSorted()
}

// "none" is stored as `[]`, so it stays apart from "never chose"
const onSets = storedChoice('dataSets', parseOnSets, (ids) => JSON.stringify(ids))
const noSets: string[] = []

/** The ids of the sets switched on in this browser, read outside React. */
export const readOnSets = onSets.read

/** The ids switched on, following every tab of this browser. */
export function useOnSets(): readonly string[] {
  return useSyncExternalStore(onSets.subscribe, onSets.read, () => noSets)
}

/** Switches the set `id` on or off in every tab of this browser. */
export function switchSet(id: string, on: boolean) {
  const rest = onSets.read().filter((s) => s !== id)
  onSets.set(on ? [...rest, id].toSorted() : rest)
}
