import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type StaticSets, startBundleApi, writeStaticApi } from '@rangefoundry/api/static'
import type { Bundle } from '@rangefoundry/catalog'
import { readDataSets } from '@rangefoundry/catalog-files'
import { buildSetCatalogue } from '@rangefoundry/use-cases/catalog'
import { exportIds } from '../src/lib/prerender-sample.ts'

/** The page route of each record kind, its list in the catalogue's index and its kind in the sample. */
const recordRoutes = [
  ['bullets', 'bullets', 'bullet'],
  ['cartridges', 'cartridges', 'cartridge'],
  ['cases', 'cases', 'case'],
  ['disciplines', 'disciplines', 'discipline'],
  ['federations', 'federations', 'federation'],
  ['powders', 'powders', 'powder'],
  ['primers', 'primers', 'primer'],
  ['targets', 'targetFaces', 'target-face'],
] as const

type RecordIndex = Record<(typeof recordRoutes)[number][1], readonly { item: { id: string } }[]>

/** The path of every record page of a build, or of the ones today's export keeps with `PRERENDER=sample`. */
export function recordPaths(index: RecordIndex, env: Record<string, string | undefined>) {
  return recordRoutes.flatMap(([route, list, what]) =>
    exportIds(
      what,
      index[list].map(({ item }) => item.id),
      env,
    ).map((id) => `/${route}/${id}/`),
  )
}

/** The data sets the switch `sets.json` of each folder of `dirs` ships, read and built against the bundle `base`; throws on any error of a switch or a set. */
function dataSets(dirs: readonly string[], base: Bundle): StaticSets {
  const read = dirs.map((dir) => readDataSets(dir, base))
  const errors = read.flatMap((r) => r.errors)
  if (errors.length > 0) throw new Error(`data sets: ${errors.join('; ')}`)
  return {
    sets: read
      .flatMap((r) => r.sets)
      .map((s) => ({ ...s, data: buildSetCatalogue({ set: s.set, ...s.records }, base) })),
    removed: read.flatMap((r) => r.removed),
  }
}

if (import.meta.main) {
  const at = (file: string) => fileURLToPath(new URL(`../${file}`, import.meta.url))
  // E2E_DATA_SETS, relative to the repository: a further data sets folder with its own sets.json, for the e2e build only
  const extra = process.env.E2E_DATA_SETS
  const bundle = JSON.parse(
    readFileSync(fileURLToPath(import.meta.resolve('@rangefoundry/catalog/bundle.json')), 'utf8'),
  ) as Bundle
  const sets = dataSets(
    [at('../../packages/catalog/sets'), ...(extra ? [at(`../../${extra}`)] : [])],
    bundle,
  )
  const api = await startBundleApi()
  try {
    rmSync(at('public/api'), { recursive: true, force: true })
    await writeStaticApi(api.data, at('public/api'), sets)
    const paths = recordPaths(api.data.index, process.env)
    // the home page's record count per list, so it fetches no whole index
    const counts = recordRoutes.map(([route, list]) => [`/${route}`, api.data.index[list].length])
    writeFileSync(
      at('public/api/catalogue/counts.json'),
      JSON.stringify(Object.fromEntries(counts)),
    )
    mkdirSync(at('dist'), { recursive: true })
    writeFileSync(at('dist/prerender.json'), JSON.stringify(paths))
  } finally {
    await api.close()
  }
}
