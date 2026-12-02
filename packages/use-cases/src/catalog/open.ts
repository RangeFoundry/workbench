import { bulletWindow } from '@rangefoundry/ballistics'
import { canonicalJson } from '@rangefoundry/schema'
import { byKey, revisionOf } from './derive.ts'
import { sha256 } from './hash.ts'
import { select } from './list.ts'
import {
  type Catalogue,
  type CatalogueData,
  type Catalogued,
  type CatalogueHeader,
  type CatalogueIndex,
  type CatalogueKind,
  catalogueFormat,
  deriveVersion,
  type SetIndex,
  setKinds,
} from './types.ts'

/** Refuses a file that another format or another version of the derivation built. */
function checkHeader(what: string, file: Partial<CatalogueHeader>) {
  if (file.format !== catalogueFormat)
    throw new Error(`catalogue ${what} format ${file.format} is not ${catalogueFormat}: rebuild it`)
  if (file.derive !== deriveVersion)
    throw new Error(
      `catalogue ${what} derive version ${file.derive} is not ${deriveVersion}: rebuild it`,
    )
}

/** The bullet list: a `cartridge` filter keeps the diameters of its bullet window (`bulletWindow`). */
function bulletList(index: CatalogueIndex): Catalogue['bullets'] {
  const cartridgeItems = new Map(index.cartridges.map((r) => [r.item.id, r.item]))
  return ({ manufacturer, cartridge, ...paging } = {}) => {
    let window: ReturnType<typeof bulletWindow> | undefined
    if (cartridge) {
      const c = cartridgeItems.get(cartridge)
      const { maxBulletDiameter: g1, boreDiameter: land, grooveDiameter: groove } = c ?? {}
      if (g1 === undefined || land === undefined || groove === undefined)
        return { total: 0, items: [] }
      window = bulletWindow({ g1, land, groove })
    }
    return select(
      index.bullets,
      paging,
      (b) =>
        (!manufacturer || b.manufacturer === manufacturer) &&
        (window === undefined ||
          (b.diameter !== null && b.diameter > window.above && b.diameter <= window.upTo)),
    )
  }
}

/** The lists of cartridges and components, with their filters. */
function componentLists(
  index: CatalogueIndex,
): Pick<Catalogue, 'cartridges' | 'manufacturers' | 'powders' | 'primers' | 'bullets' | 'cases'> {
  return {
    cartridges: ({ table, ...paging } = {}) =>
      select(index.cartridges, paging, (c) => !table || c.table === table),
    manufacturers: () => select(index.manufacturers, {}),
    powders: ({ manufacturer, ...paging } = {}) =>
      select(index.powders, paging, (p) => !manufacturer || p.manufacturer === manufacturer),
    primers: ({ manufacturer, size, compound, ...paging } = {}) =>
      select(
        index.primers,
        paging,
        (p) =>
          (!manufacturer || p.manufacturer === manufacturer) &&
          (!size || p.size === size) &&
          (!compound || p.compound === compound),
      ),
    bullets: bulletList(index),
    cases: ({ manufacturer, cartridge, ...paging } = {}) =>
      select(
        index.cases,
        paging,
        (c) =>
          (!manufacturer || c.manufacturer === manufacturer) &&
          (!cartridge || c.cartridge === cartridge),
      ),
  }
}

/** The lists of the competition records, with their filters. */
function competitionLists(
  index: CatalogueIndex,
): Pick<
  Catalogue,
  'targetFaces' | 'federations' | 'disciplines' | 'targetMappings' | 'caliberClasses' | 'eventTypes'
> {
  return {
    targetFaces: () => select(index.targetFaces, {}),
    federations: () => select(index.federations, {}),
    disciplines: ({ federation } = {}) =>
      select(index.disciplines, {}, (d) => !federation || d.federation === federation),
    targetMappings: ({ discipline, face } = {}) =>
      select(
        index.targetMappings,
        {},
        (m) => (!discipline || m.discipline === discipline) && (!face || m.face === face),
      ),
    caliberClasses: () => select(index.caliberClasses, {}),
    eventTypes: () => select(index.eventTypes, {}),
  }
}

/** `index` with the rows of the data sets `sets` in its lists, each list in its default order. */
function withSets(index: CatalogueIndex, sets: readonly SetIndex[]): CatalogueIndex {
  if (sets.length === 0) return index
  return {
    ...index,
    manufacturers: byKey([...index.manufacturers, ...sets.flatMap((s) => s.manufacturers)]),
    powders: byKey([...index.powders, ...sets.flatMap((s) => s.powders)]),
    bullets: byKey([...index.bullets, ...sets.flatMap((s) => s.bullets)]),
  }
}

/** The record file `what` that `read` gives, read on the first call and refused when another format or derivation built it. */
function readOnce<F extends Partial<CatalogueHeader>>(what: string, read: () => F) {
  let file: F | undefined
  return () => {
    if (!file) {
      const got = read()
      checkHeader(what, got)
      file = got
    }
    return file
  }
}

/**
 * Opens a catalogue on an index and a record file: no I/O, the index is used as it is. A record
 * file given as a function is read on the first `get`, so a page that only lists never loads it.
 * The rows of the data sets `sets` join the lists of manufacturers, powders and bullets in their
 * order, and a record that is not built in is looked up in the sets' record files.
 */
export function openCatalogue({ index: own, records, sets = [] }: CatalogueData): Catalogue {
  checkHeader('index', own)
  for (const s of sets) checkHeader(`index of the data set ${s.index.set}`, s.index)
  const index = withSets(
    own,
    sets.map((s) => s.index),
  )
  const load = readOnce('record file', typeof records === 'function' ? records : () => records)
  const setFiles = sets.map(({ index: { set }, records: file }) =>
    readOnce(`record file of the data set ${set}`, typeof file === 'function' ? file : () => file),
  )
  const stored = (kind: CatalogueKind, id: string): object | undefined => {
    const byId = load()[kind] as Record<string, object>
    if (Object.hasOwn(byId, id)) return byId[id]
    const setKind = Object.values(setKinds).find((k) => k === kind)
    if (!setKind) return undefined
    for (const file of setFiles) {
      const inSet: Record<string, object> = file()[setKind]
      if (Object.hasOwn(inSet, id)) return inSet[id]
    }
    return undefined
  }
  const get = <K extends CatalogueKind>(kind: K, id: string): Catalogued<K> | undefined => {
    const record = stored(kind, id)
    if (record === undefined) return undefined
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stored record of `kind` with the fields every answer adds
    return { ...record, kind, origin: 'catalogue', revision: revisionOf(record) } as Catalogued<K>
  }
  const hashed = () =>
    sets.length === 0 ? { records: load() } : { records: load(), sets: setFiles.map((f) => f()) }
  let dataHash: Promise<string> | undefined
  return {
    ...componentLists(index),
    ...competitionLists(index),
    get,
    capacities: (cartridge) => {
      const ids = Object.hasOwn(index.capacities, cartridge)
        ? index.capacities[cartridge]
        : undefined
      return (ids ?? []).flatMap((id) => get('caseCapacity', id) ?? [])
    },
    dataHash: () =>
      (dataHash ??= (async () => sha256(canonicalJson(hashed())))().catch((error) => {
        // a failed read is not kept: the next call tries again
        dataHash = undefined
        throw error
      })),
  }
}
