/** The data sets of this build (`catalogue/sets/index.json` of the static output), their indexes, and of them the ones this browser has switched on. */
import { catalogueFormat, deriveVersion, type SetIndex } from '@rangefoundry/use-cases/catalog'
import { useEffect, useState } from 'react'
import { dataFile } from './data-file.ts'
import { readOnSets, useOnSets } from './data-set-choice.ts'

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
  // the records cache outlives a build: an older index of another format or derivation would make `openCatalogue` refuse every list
  return read.filter(
    (i): i is SetIndex => i?.format === catalogueFormat && i.derive === deriveVersion,
  )
}

/** The data file of the record `<list>/<id>` among the sets `listed`: a bullet or powder of a set lies in its folder, every other record in `<list>/`. */
export function recordFileIn(listed: readonly ListedSet[], list: string, id: string) {
  const set =
    (list === 'bullets' || list === 'powders') &&
    listed.find((s) => id.startsWith(`${s.idPrefix}-`))
  return set ? `catalogue/sets/${set.id}/${list}/${id}` : `${list}/${id}`
}

/** The data file of the record `<list>/<id>` (`recordFileIn`), whether its set is on or off. */
export const recordFile = async (list: string, id: string) =>
  recordFileIn(await listedSets().catch(() => []), list, id)

/** `read` once per page load and per data sets read, again after a failure: a set whose index failed is read again on the next call. */
export function perSetsRead<T>(read: () => Promise<T>): () => Promise<T> {
  let kept: { sets: string; value: Promise<T> } | undefined
  return async () => {
    const sets = (await setIndexes(readOnSets())).map((i) => i.set).join(',')
    if (kept?.sets !== sets) {
      const value = read()
      kept = { sets, value }
      value.catch(() => {
        if (kept?.value === value) kept = undefined
      })
    }
    return kept.value
  }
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

/** `text` of a row of a field's list with the mark of the set the row comes from, when `listed` holds it. */
export const markedText = (
  text: string,
  row: { id: string; origin?: string | undefined },
  listed: readonly ListedSet[],
) => {
  const set = listed.find((s) => s.id === row.origin)
  return set ? `${text} (${set.label})` : text
}

/** The sources a list offers: RangeFoundry, Mine where `withUser`, and each set switched on. */
export const listOrigins = (on: readonly ListedSet[], withUser = true) => [
  'rangefoundry',
  ...(withUser ? ['user'] : []),
  ...on.map((s) => s.id),
]
