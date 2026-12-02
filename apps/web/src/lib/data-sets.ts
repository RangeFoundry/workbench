/** The data sets of this build (`catalogue/sets/index.json` of the static output), their indexes, and of them the ones this browser has switched on. */
import type { SetIndex } from '@rangefoundry/use-cases/catalog'
import { useEffect, useState } from 'react'
import { dataFile } from './data-file.ts'
import { useOnSets } from './data-set-choice.ts'

/** A data set as the build lists it. */
export interface ListedSet {
  id: string
  title: string
  /** The short mark of its rows, such as "CSR". */
  label: string
  idPrefix: string
  excluded: string[]
}

/** The sets this build lists, none when it lists none; read once per page load. */
async function listedSets(): Promise<ListedSet[]> {
  const listing = await dataFile<{ sets: ListedSet[] }>('catalogue/sets/index')
  return listing?.sets ?? []
}

/** The indexes of the sets `ids` that this build lists; an id it does not list, or whose index cannot be read, is skipped, so the built-in catalogue still opens. */
export async function setIndexes(ids: readonly string[]): Promise<SetIndex[]> {
  if (ids.length === 0) return []
  // the worker's records cache can still hold the index of a set a later build dropped
  const listed = await listedSets().catch(() => [])
  const read = await Promise.all(
    listed
      .filter((s) => ids.includes(s.id))
      .map((s) => dataFile<SetIndex>(`catalogue/sets/${s.id}/index`).catch(() => undefined)),
  )
  return read.filter((i) => i !== undefined)
}

/** The listed sets that `src` names and that are off: a shared link that asks for them. */
export const linkedOffSets = (
  src: string | undefined,
  listed: readonly ListedSet[],
  on: readonly string[],
) => {
  const named = (src ?? '').split(',')
  return listed.filter((s) => named.includes(s.id) && !on.includes(s.id))
}

/** The sets this build lists (none until read) and, of them, the ones switched on. */
export function useDataSets() {
  const [listed, setListed] = useState<ListedSet[]>([])
  const ids = useOnSets()
  useEffect(() => {
    let live = true
    listedSets().then(
      (l) => live && setListed(l),
      // without the listing the app shows no set, as on a build without sets
      () => {},
    )
    return () => {
      live = false
    }
  }, [])
  const on = listed.filter((s) => ids.includes(s.id))
  return { listed, on }
}

/** The sources a list offers: RangeFoundry, Mine where `withUser`, and each set switched on. */
export const listOrigins = (on: readonly ListedSet[], withUser = true) => [
  'rangefoundry',
  ...(withUser ? ['user'] : []),
  ...on.map((s) => s.id),
]
