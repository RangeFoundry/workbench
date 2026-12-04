/** The data sets this browser has switched on, every set off by default; kept apart from the set files so that Node scripts can import it. */
import { useSyncExternalStore } from 'react'
import { storedChoice } from './stored-choice.ts'

const setId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The stored ids, sorted and each once; anything that is not a list of set ids reads as none. */
export function parseOnSets(text: string | null): string[] {
  let value: unknown
  try {
    value = JSON.parse(text ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  const ids = value.filter((v): v is string => typeof v === 'string' && setId.test(v))
  return [...new Set(ids)].toSorted()
}

const onSets = storedChoice('dataSets', parseOnSets, (ids) =>
  ids.length > 0 ? JSON.stringify(ids) : null,
)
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
