import { existsSync, globSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import sharp from 'sharp'
import { defineConfig, type Plugin } from 'vite'
import packageJson from './package.json' with { type: 'json' }
import { englishOnce } from './scripts/english-once.ts'
import { headCommit } from './scripts/git-head.ts'
import { type Build, buildLine, buildTag } from './src/lib/build-line.ts'
import { isModelFile } from './src/lib/offline.ts'
import { sourceUrl } from './src/lib/repository-url.ts'
import { webManifest } from './src/lib/web-manifest.ts'
import { checkRecordPaths, staticPaths } from './src/routes/-static-paths.ts'

/** A file of the Workbench folder of `@rangefoundry/brand`. */
const brandFile = (file: string) =>
  readFileSync(createRequire(import.meta.url).resolve(`@rangefoundry/brand/workbench/${file}`))

/** The web app manifest, the icons it and the root's head name, scaled from the brand icon, and the social image, at the site root. */
const appManifest = (basePath: string): Plugin => ({
  name: 'app-manifest',
  applyToEnvironment: (environment) => environment.name === 'client',
  async generateBundle() {
    const icon = brandFile('workbench-icon-1024.png')
    const sizes = { 'icon.png': 512, 'apple-icon.png': 180, 'icon-192.png': 192 }
    for (const [fileName, size] of Object.entries(sizes))
      this.emitFile({ type: 'asset', fileName, source: await sharp(icon).resize(size).png().toBuffer() })
    this.emitFile({ type: 'asset', fileName: 'opengraph-image.png', source: brandFile('workbench-light-1280x640.png') })
    const manifest = JSON.stringify(webManifest(basePath))
    this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest })
  },
})

/** Fails a client output that holds a WebAssembly or ONNX file other than the served model files copied from public/models/ and the lazily loaded runtimes of sql.js and onnxruntime-web: a bundled one would join the script output the offline layer precaches. */
const noModelFiles: Plugin = {
  name: 'no-model-files',
  applyToEnvironment: (environment) => environment.name === 'client',
  writeBundle({ dir }) {
    const served = (file: string) =>
      (file.startsWith('models/') && existsSync(path.join(import.meta.dirname, 'public', file))) ||
      /^assets\/(sql-wasm-browser|ort-wasm-simd-threaded)-[\w-]+\.wasm$/.test(file)
    const found = dir ? globSync('**/*', { cwd: dir }).filter((f) => isModelFile(f) && !served(f)) : []
    if (found.length) this.error(`the client output holds ${found.join(', ')}`)
  },
}

/** The built ui package, which Vite reads through the workspace link. */
const uiDist = path.join(import.meta.dirname, '../../packages/ui/dist')

/** A page's prerender path: Start's `withBase` skips a path that starts like the base, so `/workbench` would overwrite home. */
const prerenderPath = (page: string, base: string) =>
  base && (page === base || page.startsWith(`${base}/`)) ? `${base}${page}` : page

/** The ONNX Runtime Web build that loads its WASM files from `wasmPaths`, which `src/lib/onnx-model.ts` supplies through Vite `?url` imports. */
const onnxWasm = 'node_modules/onnxruntime-web/dist/ort.wasm.min.mjs'

export default defineConfig(({ command }) => {
  // the site's path: '' at a domain root, /workbench on the project site
  const base = process.env.PAGES_BASE_PATH ?? ''
  const site = process.env.PAGES_URL
  // written by scripts/prerender-list.mts; the dev server renders any path and needs no list
  const records: string[] =
    command === 'build'
      ? checkRecordPaths(JSON.parse(readFileSync(path.join(import.meta.dirname, 'dist/prerender.json'), 'utf8')))
      : []
  const head = headCommit(path.join(import.meta.dirname, '../..'))
  const build: Build = {
    // a Pages build runs in CI (`CI` set there); anything else is a local build
    development: !process.env.CI,
    version: packageJson.version,
    commit: head.slice(0, 7),
    day: new Date().toISOString().slice(0, 10),
  }
  // the literals of src/platform/build-env.ts and the site's origin: the browser has no process.env
  const values = {
    NEXT_PUBLIC_PAGES_BASE_PATH: base,
    NEXT_PUBLIC_BUILD_LINE: buildLine(build),
    NEXT_PUBLIC_BUILD_TAG: buildTag(build),
    NEXT_PUBLIC_DOCS_URL: process.env.NEXT_PUBLIC_DOCS_URL,
    NEXT_PUBLIC_NO_DOCS: process.env.NEXT_PUBLIC_NO_DOCS,
    NEXT_PUBLIC_REPOSITORY_URL: process.env.NEXT_PUBLIC_REPOSITORY_URL,
    NEXT_PUBLIC_SOURCE_URL: sourceUrl(process.env.NEXT_PUBLIC_REPOSITORY_URL, head, packageJson.version),
    PAGES_URL: site,
  }
  return {
    base: `${base}/`,
    define: Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        `process.env.${name}`,
        value === undefined ? 'undefined' : JSON.stringify(value),
      ]),
    ),
    resolve: {
      alias: {
        '@': path.join(import.meta.dirname, 'src'),
        'onnxruntime-web/wasm': path.join(import.meta.dirname, onnxWasm),
      },
    },
    // the prerender fetches its preview server: on `localhost` that binds ::1 alone, and a blocked event loop makes fetch fall back to 127.0.0.1
    preview: { host: '127.0.0.1' },
    build: {
      modulePreload: {
        // pages read the in-browser API on mount: preloads of its imports wait for its chunk to run, and WebKit warns about a preload still unused a few seconds after load
        resolveDependencies: (file, deps) =>
          path.basename(file).startsWith('static-api-') ? deps.filter((dep) => dep === file) : deps,
      },
    },
    environments: {
      // scripts/service-worker.mts picks the precached files from the manifest and moves it out of the published output
      client: { build: { manifest: true } },
      // Start's prerender imports server.js; Vite names it .mjs in a package without "type": "module"
      ssr: { build: { rolldownOptions: { output: { entryFileNames: '[name].js' } } } },
    },
    plugins: [
      englishOnce(path.join(import.meta.dirname, 'src'), [
        // src/i18n/lingui.ts sets up each language with ui's messages
        { dir: uiDist, catalog: path.join(uiDist, 'locales/en.json') },
      ]),
      appManifest(base),
      noModelFiles,
      tanstackStart({
        // Start preloads every chunk of a route file: a not-found chunk of its own goes unused on a found record, which WebKit warns about
        router: {
          codeSplittingOptions: {
            defaultBehavior: [['component', 'notFoundComponent'], ['errorComponent']],
          },
        },
        // no link's path, so the shell marks none as the current page
        spa: { enabled: true, maskPath: '/_shell' },
        prerender: {
          enabled: true,
          crawlLinks: false,
          failOnError: true,
          autoStaticPathsDiscovery: false,
        },
        pages: [
          // the shell takes `/`, so a query gives home its own entry until TanStack/router#8741 closes
          { path: '/?root', prerender: { onSuccess: () => ({ path: '/' }) } },
          ...[...staticPaths, ...records].map((page) => ({ path: prerenderPath(page, base) })),
        ],
        // a sitemap holds absolute addresses, which need the site's origin
        sitemap: site ? { enabled: true, host: `${site}${base}` } : { enabled: false },
      }),
      viteReact(),
    ],
  }
})
