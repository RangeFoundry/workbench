/** Builds the service worker into `dist/sw/` after `vite build`: bundles `src/sw.ts`, picks the precached files of the client output and injects their list; node scripts/service-worker.mts */
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { injectManifest } from '@serwist/build'
import { build } from 'vite'
import { isModelFile } from '../src/lib/offline.ts'
import { webManifest } from '../src/lib/web-manifest.ts'
import { databaseName } from '../src/platform/user-db.ts'

/** A chunk of Vite's client manifest (https://vite.dev/guide/backend-integration). */
interface ManifestChunk {
  file: string
  isEntry?: boolean
  isDynamicEntry?: boolean
  imports?: string[]
  css?: string[]
  assets?: string[]
}

/** The sum of the gzip level 9 sizes of the precached files, the unit of the route budgets. */
const budget = 1_500_000

const sum = (sizes: Map<string, number>) => [...sizes.values()].reduce((a, b) => a + b, 0)

const precachedPages = ['_shell.html', 'index.html', 'offline/index.html']
const startPages = ['src/routes/index.tsx?', 'src/routes/offline.tsx?']

/** The files that load with these chunks: their own, their static imports' and the styles and assets of both. */
function loadedFiles(manifest: Record<string, ManifestChunk>, keys: string[]) {
  const files = new Set<string>()
  const seen = new Set<string>()
  const visit = (key: string) => {
    const chunk = manifest[key]
    if (!chunk || seen.has(key)) return
    seen.add(key)
    for (const file of [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])]) files.add(file)
    for (const imported of chunk.imports ?? []) visit(imported)
  }
  for (const key of keys) visit(key)
  return files
}

/** The precache of the shell, home and offline pages (`core`), and the route chunks the tools add (`tools`); never a model file. */
export function precacheFiles(manifest: Record<string, ManifestChunk>) {
  const keys = Object.keys(manifest)
  const icons = webManifest('').icons.map((icon) => icon.src.replace(/^\//, ''))
  const core = new Set([
    ...precachedPages,
    'manifest.webmanifest',
    ...icons,
    'apple-icon.png',
    'api/catalogue/index.json',
    // the data set listing of this build: an older one in the records cache could name a dropped set
    'api/catalogue/sets/index.json',
    ...loadedFiles(
      manifest,
      keys.filter((k) => manifest[k]?.isEntry || startPages.some((p) => k.startsWith(p))),
    ),
  ])
  const routes = keys.filter((k) => k.startsWith('src/routes/') && manifest[k]?.isDynamicEntry)
  const tools = [...loadedFiles(manifest, routes)].filter((file) => !core.has(file))
  return {
    core: [...core].filter((file) => !isModelFile(file)),
    tools: tools.filter((file) => !isModelFile(file)),
  }
}

/** The core files, and the tools while the sum stays within the budget; fails a core above it. */
export function withinBudget(core: Map<string, number>, tools: Map<string, number>) {
  const coreTotal = sum(core)
  if (coreTotal > budget)
    throw new Error(
      `the precache holds ${coreTotal} gzip bytes, above ${budget}: ${[...core].map(([file, size]) => `${file} ${size}`).join(', ')}`,
    )
  const withTools = coreTotal + sum(tools) <= budget
  return {
    files: [...core.keys(), ...(withTools ? tools.keys() : [])],
    total: withTools ? coreTotal + sum(tools) : coreTotal,
    tools: withTools,
  }
}

/** Fails a worker that names the user store's database: it belongs to the page. Serwist's unused background sync keeps an `indexedDB.open` of its own in the bundle. */
export function checkWorker(text: string) {
  if (text.includes(databaseName)) throw new Error(`the service worker names ${databaseName}`)
}

/** Bundles `src/sw.ts` into `<outDir>/sw.js`, a classic script as a service worker registers by default. */
export async function buildWorker(outDir: string) {
  await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      outDir,
      emptyOutDir: true,
      lib: {
        entry: path.join(import.meta.dirname, '../src/sw.ts'),
        formats: ['iife'],
        name: 'serviceWorker',
        fileName: () => 'sw.js',
      },
    },
  })
}

if (import.meta.main) {
  const dist = path.join(import.meta.dirname, '../dist')
  const client = path.join(dist, 'client')
  const worker = path.join(dist, 'sw')
  // out of the published output: pages.ts publishes all of dist/client
  renameSync(path.join(client, '.vite/manifest.json'), path.join(dist, 'client-manifest.json'))
  rmSync(path.join(client, '.vite'), { recursive: true })
  const manifest = JSON.parse(readFileSync(path.join(dist, 'client-manifest.json'), 'utf8'))
  const { core, tools } = precacheFiles(manifest)
  const gzip = (file: string) =>
    gzipSync(readFileSync(path.join(client, file)), { level: 9 }).length
  const sizes = (files: string[]) => new Map(files.map((file) => [file, gzip(file)]))
  const coreSizes = sizes(core)
  const toolSizes = sizes(tools)
  const picked = withinBudget(coreSizes, toolSizes)
  await buildWorker(worker)
  const swFile = path.join(worker, 'sw.js')
  checkWorker(readFileSync(swFile, 'utf8'))
  const { count, warnings } = await injectManifest({
    swSrc: swFile,
    swDest: swFile,
    globDirectory: client,
    // literal paths: a glob character in a file name matches only itself
    globPatterns: picked.files.map((file) => file.replace(/[[\]{}()*?!+@\\]/g, '\\$&')),
    // Vite's hashed file names carry their revision
    dontCacheBustURLsMatching: /^assets\//,
  })
  if (warnings.length > 0) throw new Error(warnings.join('\n'))
  if (count !== picked.files.length)
    throw new Error(`the precache list holds ${count} of ${picked.files.length} files`)
  const all = new Map([...coreSizes, ...toolSizes])
  writeFileSync(
    path.join(worker, 'precache.json'),
    `${JSON.stringify({ total: picked.total, tools: picked.tools, files: Object.fromEntries(picked.files.map((file) => [file, all.get(file)])) }, null, 2)}\n`,
  )
  console.log(
    `precache: ${picked.files.length} files, ${picked.total} gzip bytes of ${budget} (shell, home and offline pages ${sum(coreSizes)}, tool routes ${sum(toolSizes)}${picked.tools ? '' : ', left out'})`,
  )
}
