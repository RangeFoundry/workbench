import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { startBundleApi, writeStaticApi } from '@rangefoundry/api/static'
import type { Bundle } from '@rangefoundry/catalog'
import { type CatalogueData, type CatalogueKind, openCatalogue } from '@rangefoundry/use-cases/catalog'
import { exportIds } from '../src/lib/prerender-sample.ts'
import { dataSets } from './data-sets.ts'

/** The page route of each record kind, its list in the catalogue's index, its kind in the sample and in the record file. */
const recordRoutes = [
  ['bullets', 'bullets', 'bullet', 'bullet'],
  ['cartridges', 'cartridges', 'cartridge', 'cartridge'],
  ['cases', 'cases', 'case', 'case'],
  ['disciplines', 'disciplines', 'discipline', 'discipline'],
  ['federations', 'federations', 'federation', 'federation'],
  ['powders', 'powders', 'powder', 'powder'],
  ['primers', 'primers', 'primer', 'primer'],
  ['targets', 'targetFaces', 'target-face', 'targetFace'],
] as const satisfies readonly (readonly [string, string, string, CatalogueKind])[]

/** What the `/disciplines/` and `/targets/` loaders read, one file each: the record fields their rows read and the index lists the rows join. */
function listFiles(data: CatalogueData) {
  const c = openCatalogue(data)
  const record = <K extends CatalogueKind>(kind: K, id: string) => {
    const found = c.get(kind, id)
    if (!found) throw new Error(`the ${kind} ${id} is missing`)
    return found
  }
  const disciplines = c.disciplines().items.map(({ id }) => {
    const { name, number, federation, distance, category, caliberClasses } = record('discipline', id)
    return { id, name, number, federation, distance, category, caliberClasses }
  })
  const faces = c.targetFaces().items.map(({ id }) => {
    const { name, federation, rings, events } = record('targetFace', id)
    const eventRows = events.map((e) => ({
      name: e.name,
      federation: e.federation,
      distance: e.distance,
    }))
    return { id, name, federation, rings, events: eventRows }
  })
  return {
    disciplines: {
      disciplines,
      federations: c.federations().items,
      mappings: c.targetMappings().items,
      classes: c.caliberClasses().items,
      faces: c.targetFaces().items.map(({ id, name }) => ({ id, name })),
    },
    targets: {
      faces,
      mappings: c.targetMappings().items,
      federations: c.federations().items,
      disciplines: c.disciplines().items,
    },
  }
}

type RecordsById = Record<(typeof recordRoutes)[number][3], Record<string, unknown>>

/** The path of every record page of a build, from its record file, or of the ones today's export keeps with `PRERENDER=sample`. */
export function recordPaths(records: RecordsById, env: Record<string, string | undefined>) {
  return recordRoutes.flatMap(([route, , what, kind]) =>
    exportIds(what, Object.keys(records[kind]), env).map((id) => `/${route}/${id}/`),
  )
}

if (import.meta.main) {
  const at = (file: string) => fileURLToPath(new URL(`../${file}`, import.meta.url))
  // E2E_DATA_SETS, relative to the repository: a further data sets folder with its own sets.json, for the e2e build only
  const extra = process.env.E2E_DATA_SETS
  const bundle = JSON.parse(
    readFileSync(fileURLToPath(import.meta.resolve('@rangefoundry/catalog/bundle.json')), 'utf8'),
  ) as Bundle
  const sets = dataSets([at('../../packages/catalog/sets'), ...(extra ? [at(`../../${extra}`)] : [])], bundle)
  const api = await startBundleApi()
  try {
    rmSync(at('public/api'), { recursive: true, force: true })
    await writeStaticApi(api.data, at('public/api'), sets)
    // the record file, as the data files: a retired record leaves the index but keeps its page
    const paths = recordPaths(api.data.records, process.env)
    // the home page's record count per list, so it fetches no whole index
    const counts = recordRoutes.map(([route, list]) => [`/${route}`, api.data.index[list].length])
    writeFileSync(at('public/api/catalogue/counts.json'), JSON.stringify(Object.fromEntries(counts)))
    mkdirSync(at('public/api/catalogue/lists'), { recursive: true })
    for (const [list, file] of Object.entries(listFiles(api.data)))
      writeFileSync(at(`public/api/catalogue/lists/${list}.json`), JSON.stringify(file))
    mkdirSync(at('dist'), { recursive: true })
    writeFileSync(at('dist/prerender.json'), JSON.stringify(paths))
  } finally {
    await api.close()
  }
}
