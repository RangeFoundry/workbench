export const offlinePage = '/offline'

/** A WebAssembly or ONNX file: the model runtime and the model load from outside the client output (`src/lib/onnx-model.ts`), so no script output holds one. */
export const isModelFile = (file: string) => /\.(wasm|onnx)$/.test(file)

/** The prefix of the service worker's caches: Serwist names its precache `rangefoundry-workbench-precache-v2-<scope>`. */
export const workbenchCacheId = 'rangefoundry-workbench'
/** Records fetched through `/api/`, by the worker and by the page it does not control yet: JSON that stays valid across builds, so no build in the name. */
export const workbenchRecordsCache = `${workbenchCacheId}-records`

/** The precaches of earlier builds at this scope; Serwist's own cleanup matches the scope as a substring, which also takes a nested edition's precache at `<scope>next/`. */
export const outdatedPrecaches = (names: string[], scope: string, current: string) =>
  names.filter(
    (name) => name.startsWith(`${workbenchCacheId}-precache-`) && name.endsWith(`-${scope}`) && name !== current,
  )

/** A cache that the worker at `scope` deletes on activate: one of the worker an earlier edition registered at the site root, and at a `next/` scope also one of the earlier edition there, whose worker the root worker leaves alone. */
export const isLegacyCache = (scope: string) => (name: string) =>
  (name.startsWith('rangefoundry-') && !name.startsWith(`${workbenchCacheId}-`)) ||
  (scope.endsWith('/next/') && name.startsWith('next:rangefoundry-'))

/** The most entries each runtime cache keeps: a cache-first route never replaces the hashed assets and model files of earlier builds. */
export const runtimeCacheLimits = { assets: 400, models: 6 }

/** Deletes the oldest entries of `cache` beyond `limit`; a cache lists its entries in the order they were stored. */
export async function trimCache(cache: Pick<Cache, 'keys' | 'delete'>, limit: number) {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)))
}
