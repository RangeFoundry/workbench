/** The data sets of this build (`catalogue/sets/index.json` of the static output), their indexes, and of them the ones this browser has switched on. */
import { checkedAgainstBullet, type Provenance } from '@rangefoundry/schema'
import { catalogueFormat, deriveVersion, type SetIndex } from '@rangefoundry/use-cases/catalog'
import { useEffect, useMemo, useState } from 'react'
import { dataFile } from './data-file.ts'
import { readOnSets, useOnSets } from './data-set-choice.ts'
import { recentKeptIds } from './kept-records.ts'
import { readShowLow } from './low-confidence-choice.ts'

/** A data set as the build lists it. */
export interface ListedSet {
  id: string
  title: string
  /** The short mark of its rows, such as "CSR". */
  label: string
  idPrefix: string
  /** SPDX id of the license of its records; absent in the listing of an older build. */
  license?: string | undefined
  excluded: string[]
}

/** The sets this build lists, none when it lists none; read once per page load. */
export async function listedSets(): Promise<ListedSet[]> {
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
  return read.filter((i): i is SetIndex => i?.format === catalogueFormat && i.derive === deriveVersion)
}

/** Whether a record of `list` can lie in a data set: only a bullet or powder can. */
const inSetScope = (list: string) => list === 'bullets' || list === 'powders'

/** The set among `listed` whose id prefix the record `<list>/<id>` carries; only a bullet or powder can lie in one. */
export const setOfRecord = (listed: readonly ListedSet[], list: string, id: string) =>
  inSetScope(list) ? listed.find((s) => id.startsWith(`${s.idPrefix}-`)) : undefined

/** The data file of the record `<list>/<id>` among the sets `listed`: a bullet or powder of a set lies in its folder, every other record in `<list>/`. */
export function recordFileIn(listed: readonly ListedSet[], list: string, id: string) {
  const set = setOfRecord(listed, list, id)
  return set ? `catalogue/sets/${set.id}/${list}/${id}` : `${list}/${id}`
}

/** The record `<list>/<id>` that `read` gives for a data file: from its set's folder (`recordFileIn`), else from `<list>/`, as a built-in id can start with a set's prefix; only a bullet or powder reads the sets that `listed` gives. */
export async function readRecordIn<T>(
  read: (file: string) => Promise<T | undefined>,
  listed: () => Promise<readonly ListedSet[]>,
  list: string,
  id: string,
) {
  const file = recordFileIn(inSetScope(list) ? await listed() : [], list, id)
  const found = await read(file)
  return found === undefined && file !== `${list}/${id}` ? read(`${list}/${id}`) : found
}

/** The record `<list>/<id>` from its data file (`readRecordIn`), whether its set is on or off; a failed read of the set listing fails a bullet or powder. */
export const recordData = <T>(list: string, id: string) => readRecordIn(dataFile<T>, listedSets, list, id)

/** `read` once per page load and per data sets read, again after a failure: a set whose index failed is read again on the next call. */
export function perSetsRead<T>(read: () => Promise<T>): () => Promise<T> {
  let kept: { sets: string; value: Promise<T> } | undefined
  return async () => {
    const read1 = `${[...(await recentKeptIds())].toSorted().join(',')}:${(await setIndexes(readOnSets())).map((i) => i.set).join(',')}`
    // the choice read last, next to the read it keys
    const sets = `${readShowLow()}:${read1}`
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

/** The sets `on` and those whose rows a list holds anyway, as saved records name them: their sources show in the list's filter. */
export const heldSets = (
  listed: readonly ListedSet[],
  on: readonly ListedSet[],
  rows: readonly { origin?: string | undefined }[],
) => [...on, ...listed.filter((s) => !on.some((o) => o.id === s.id) && rows.some((r) => r.origin === s.id))]

/** The listed sets that `src` names and that are off: a shared link that asks for them. */
export const linkedOffSets = (src: string | undefined, listed: readonly ListedSet[], on: readonly string[]) => {
  const named = (src ?? '').split(',')
  return listed.filter((s) => named.includes(s.id) && !on.includes(s.id))
}

/** The sets this build lists (none until read) and, of them, the ones switched on; `unread`: sets are on but the listing could not be read (offline before the first visit, say). */
export function useDataSets() {
  const [listed, setListed] = useState<ListedSet[]>([])
  const [failed, setFailed] = useState(false)
  const ids = useOnSets()
  useEffect(() => {
    let live = true
    listedSets().then(
      (l) => live && setListed(l),
      // without the listing the app shows no set, as on a build without sets
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [])
  const on = useMemo(() => listed.filter((s) => ids.includes(s.id)), [listed, ids])
  return { listed, on, unread: failed && ids.length > 0 }
}

/** `text` of a row with the short name of the set it comes from, "Name (CSR)", when `listed` holds it: the text form of `SourceMark`. */
export const sourceText = (
  text: string,
  row: { id: string; origin?: string | undefined },
  listed: readonly ListedSet[],
) => {
  const set = listed.find((s) => s.id === row.origin)
  return set ? `${text} (${set.label})` : text
}

/** A set's bullet that a user of the set's project checked against a real bullet, as its published source notes. */
export const checkedBullet = (b: { provenance?: Provenance | undefined }) =>
  b.provenance?.sources.some((s) => s.note === checkedAgainstBullet) ?? false

/** The sources a list offers: RangeFoundry, Mine where `withUser`, and each set switched on. */
export const listOrigins = (on: readonly ListedSet[], withUser = true) => [
  'rangefoundry',
  ...(withUser ? ['user'] : []),
  ...on.map((s) => s.id),
]
