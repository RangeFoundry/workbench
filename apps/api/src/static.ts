/** The API over the catalogue of the data bundle, and the data files the web app serves in its place (`@rangefoundry/api/static`, build time only). */
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Bundle } from '@rangefoundry/catalog'
import type { DataSet, SourceRecord } from '@rangefoundry/schema'
import { inlineRunner } from '@rangefoundry/use-cases'
import {
  buildCatalogue,
  type Catalogue,
  type CatalogueData,
  type Catalogued,
  type CatalogueKind,
  openCatalogue,
  type SetData,
  type SetRecordFile,
  setKinds,
} from '@rangefoundry/use-cases/catalog'
import { buildApp } from './app.ts'
import { loadBundle } from './bundle.ts'
import { cartridgeAnswer } from './routes/cartridges.ts'
import { originated, revised, stored } from './routes/record-answers.ts'

/** The records `writeStaticApi` writes, by the name of their route and the list of the index. */
const recordFiles = [
  ['cartridges', 'cartridge', 'cartridges'],
  ['bullets', 'bullet', 'bullets'],
  ['powders', 'powder', 'powders'],
  ['primers', 'primer', 'primers'],
  ['cases', 'case', 'cases'],
  ['manufacturers', 'manufacturer', 'manufacturers'],
  ['target-faces', 'targetFace', 'targetFaces'],
  ['federations', 'federation', 'federations'],
  ['disciplines', 'discipline', 'disciplines'],
  ['target-mappings', 'targetMapping', 'targetMappings'],
  ['caliber-classes', 'caliberClass', 'caliberClasses'],
  ['event-types', 'eventType', 'eventTypes'],
] as const satisfies readonly (readonly [string, CatalogueKind, keyof CatalogueData['index']])[]

/** On 127.0.0.1 at a free port, compute in this thread; `url` is its origin, `close` stops it, `data` the catalogue's index and records of `bundle`, by default the installed catalog's. */
export async function startBundleApi(bundle: Bundle = loadBundle()) {
  const data = buildCatalogue(bundle)
  const app = buildApp({ catalogue: openCatalogue(data), compute: inlineRunner })
  const url = await app.listen({ host: '127.0.0.1', port: 0 })
  return { app, url, data, close: () => app.close() }
}

/** The body the API's `GET /<kind>/<id>` answers for a record of the catalogue. */
function recordAnswer(catalogue: Catalogue, kind: CatalogueKind, id: string) {
  if (kind === 'cartridge') return cartridgeAnswer(catalogue, id)
  const found = catalogue.get(kind, id)
  if (!found) return
  if (kind === 'bullet') return revised(found as Catalogued<'bullet'>)
  return kind === 'case' ? originated(found) : stored(found)
}

/** A data set as the static build publishes it: its manifest, its source record, the ids its ledger excludes, and its index and record file (`buildSetCatalogue`). */
export interface StaticSet {
  /** The manifest `set.json`. */
  set: DataSet
  /** The source record every record of the set cites. */
  source: SourceRecord
  /** The ids the set's ledger marks as removed on request. */
  excluded: string[]
  /** The set's index and record file. */
  data: SetData & { records: SetRecordFile }
}

/** The data sets the static build publishes, and the entries of the sets removed on request (`removed` of `sets.json`). */
export interface StaticSets {
  /** The sets to publish, in switch order. */
  sets: StaticSet[]
  /** The sets removed on request: id, id prefix, title, request URL and date. */
  removed: { id: string; idPrefix: string; title: string; request: string; date: string }[]
}

/**
 * `catalogue/index.json` (the index the browser opens with `openCatalogue` and answers every list
 * from) and `<kind>/<id>.json` per record, the body of the API's `GET /<kind>/<id>`. Beside them,
 * `catalogue/sets/index.json` lists the data sets of `dataSets` (with the ids their ledgers
 * exclude) and the sets removed on request, and `catalogue/sets/<id>/` holds each set's manifest
 * `set.json`, its `index.json`, its source record and one file per record, retired ones included.
 */
export async function writeStaticApi(
  data: CatalogueData,
  dir: string,
  dataSets: StaticSets = { sets: [], removed: [] },
) {
  const catalogue = openCatalogue(data)
  const write = async (file: string, value: unknown) => {
    const to = path.join(dir, `${file}.json`)
    await mkdir(path.dirname(to), { recursive: true })
    await writeFile(to, JSON.stringify(value))
  }
  await write('catalogue/index', data.index)
  for (const [route, kind, list] of recordFiles)
    for (const { item } of data.index[list])
      await write(`${route}/${item.id}`, recordAnswer(catalogue, kind, item.id))
  await write('catalogue/sets/index', {
    sets: dataSets.sets.map(({ set, excluded }) => ({
      id: set.id,
      title: set.title,
      label: set.label,
      idPrefix: set.idPrefix,
      license: set.license,
      excluded,
    })),
    removed: dataSets.removed,
  })
  const withSets = openCatalogue({ ...data, sets: dataSets.sets.map((s) => s.data) })
  for (const { set, source, data: setData } of dataSets.sets) {
    const at = `catalogue/sets/${set.id}`
    await write(`${at}/set`, set)
    await write(`${at}/index`, setData.index)
    await write(`${at}/sources/${source.id}`, source)
    for (const [list, kind] of Object.entries(setKinds))
      for (const id of Object.keys(setData.records[kind]))
        await write(`${at}/${list}/${id}`, recordAnswer(withSets, kind, id))
  }
}
