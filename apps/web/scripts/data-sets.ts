import type { StaticSets } from '@rangefoundry/api/static'
import type { Bundle } from '@rangefoundry/catalog'
import { readDataSets } from '@rangefoundry/catalog-files'
import { buildSetCatalogue } from '@rangefoundry/use-cases/catalog'

/** The data sets the switch `sets.json` of each folder of `dirs` ships, read and built against the bundle `base`; throws on any error of a switch or a set. */
export function dataSets(dirs: readonly string[], base: Bundle): StaticSets {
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
