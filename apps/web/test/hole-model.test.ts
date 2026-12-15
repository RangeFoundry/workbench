import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { holeDetector, modelManifest, type RunModel } from '@rangefoundry/target-recognition'
import { describe, expect, it } from 'vitest'
import { type ModelLoad, servedDetector } from '../src/lib/hole-model.ts'
import { editionRoot } from '../src/lib/model-root.ts'
import { wasmSettings } from '../src/lib/onnx-model.ts'

const site = new URL('../public/', import.meta.url)

it('the hole model manifest parses and names the size, SHA-256 and runtime version of the files the app serves', () => {
  const manifest = modelManifest.parse(JSON.parse(readFileSync(new URL('models/hole-model-0.1.0.json', site), 'utf8')))
  expect(manifest.file.url).toBe('models/hole-model-0.1.0.onnx')
  const file = readFileSync(new URL(manifest.file.url, site))
  expect(file.byteLength).toBe(manifest.file.bytes)
  expect(createHash('sha256').update(file).digest('hex')).toBe(manifest.file.sha256)
  const { dependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    dependencies: Record<string, string>
  }
  expect(manifest.runtime.package).toBe('onnxruntime-web')
  expect(manifest.runtime.version).toBe(dependencies['onnxruntime-web'])
})

const root = 'https://rangefoundry.github.io/workbench/next/'

/** A manifest of the 3-byte model file `abc` (SHA-256 the FIPS 180-2 test vector of `abc`). */
const manifest = {
  schemaVersion: 1,
  id: 'hole-model',
  version: '0.1.0',
  file: {
    name: 'hole-model-0.1.0.onnx',
    url: 'models/hole-model-0.1.0.onnx',
    sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    bytes: 3,
  },
  runtime: { package: 'onnxruntime-web', version: '1.31.1', opset: 17 },
  input: { holePx: 16, channels: 'rgb', range: [0, 1], sizeMultiple: 16 },
  output: { stride: 2, channels: 1, threshold: 0.35, sure: 0.6 },
  license: {
    model: 'CC0-1.0',
    training: { classes: { own: 0, 'third-party': 0, synthetic: 100 }, kinds: { printed: 100 } },
  },
  measured: {
    synthetic: { photos: 10, median: 0, p90: null, max: 1 },
    holdout: null,
    parity: 0,
  },
}

/** A 32 px white image with a 16 px expected hole: the working image is the image itself, its heatmap 16 x 16 cells. */
const request = {
  image: { width: 32, height: 32, data: new Uint8ClampedArray(32 * 32 * 4).fill(255) },
  pxPerM: 1600,
  expectedHoleDiameter: 0.01,
}

/** A heatmap with one sure peak, in cell (5, 5). */
const run: RunModel = async () => {
  const data = new Float32Array(16 * 16)
  data[5 * 16 + 5] = 1
  return { data, dims: [1, 1, 16, 16] }
}

type Serve = (url: string, signal: AbortSignal) => Promise<Response>

/** Serves the manifest and `model` under `base`, anything else as 404. */
const files =
  (base: string, model: string): Serve =>
  async (url) => {
    if (url === `${base}models/hole-model-0.1.0.json`) return Response.json(manifest)
    if (url === `${base}models/hole-model-0.1.0.onnx`) return new Response(model)
    return new Response(null, { status: 404 })
  }

function load(serve: Serve, open: ModelLoad['open'] = async () => run, signal = new AbortController().signal) {
  const fetched: string[] = []
  const opened: number[] = []
  const reported: unknown[] = []
  const loader: ModelLoad = {
    fetch: (url, s) => {
      fetched.push(url.href)
      return serve(url.href, s)
    },
    open: (model) => {
      opened.push(model.byteLength)
      return open(model)
    },
    signal,
    report: (error) => reported.push(error),
  }
  return { loader, fetched, opened, reported }
}

/** A request that never answers until its signal aborts, as a stalling host. */
const stalled: Serve = (_, signal) =>
  new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))

describe('servedDetector', () => {
  it('answers with the classical detector when no model is set', async () => {
    const { loader, fetched } = load(files(root, 'abc'))
    expect(await servedDetector(undefined, loader)).toEqual({
      detector: holeDetector,
      fellBack: false,
    })
    expect(fetched).toEqual([])
  })

  it.each([
    ['an example pick', { at: { x: 16, y: 16 } }],
    ["the example's polarity", { polarity: 'light' as const }],
    ["the example's backing color", { backing: { r: 40, g: 30, b: 20 } }],
  ])('answers %s with the classical detector without loading the model', async (_, request) => {
    const { loader, fetched } = load(files(root, 'abc'))
    expect(await servedDetector(root, loader, request)).toEqual({
      detector: holeDetector,
      fellBack: false,
    })
    expect(fetched).toEqual([])
  })

  it.each([
    ['', 'https://example.org/'],
    ['/workbench/next', 'https://rangefoundry.github.io/workbench/next/'],
  ])('with base path "%s" loads the manifest and the model under %s', async (base, at) => {
    const { loader, fetched, opened } = load(files(at, 'abc'))
    const { detector, fellBack } = await servedDetector(editionRoot(base, new URL(at).origin), loader)
    expect(fellBack).toBe(false)
    expect(fetched).toEqual([`${at}models/hole-model-0.1.0.json`, `${at}models/hole-model-0.1.0.onnx`])
    expect(opened).toEqual([3])
    expect((await detector.propose(request)).proposals).toMatchObject([{ x: 10.5, y: 10.5, confidence: 1 }])
  })

  it('answers a whole 4032 x 3024 photo of 16 px holes, which the model would see under its trained 8 px, with the classical detector', async () => {
    const [width, height] = [4032, 3024]
    const data = new Uint8ClampedArray(width * height * 4).fill(255)
    const holes = [
      { x: 1000, y: 1000 },
      { x: 2000, y: 1500 },
      { x: 3000, y: 2000 },
    ]
    for (const { x, y } of holes)
      for (let v = y - 8; v <= y + 8; v++)
        for (let u = x - 8; u <= x + 8; u++)
          if ((u - x) ** 2 + (v - y) ** 2 <= 64) data.fill(0, (v * width + u) * 4, (v * width + u) * 4 + 3)
    const nothing: RunModel = async ({ dims: [, , ph = 0, pw = 0] }) => ({
      data: new Float32Array((ph / 2) * (pw / 2)),
      dims: [1, 1, ph / 2, pw / 2],
    })
    const { loader } = load(files(root, 'abc'), async () => nothing)
    const { detector, fellBack } = await servedDetector(root, loader)
    expect(fellBack).toBe(false)
    const { proposals } = await detector.propose({
      image: { width, height, data },
      pxPerM: 1000,
      expectedHoleDiameter: 0.016,
    })
    expect(proposals.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }))).toEqual(expect.arrayContaining(holes))
    expect(proposals).toHaveLength(3)
  })

  it.each([
    ['size', 'abcd', 'hole-model-0.1.0.onnx: 4 bytes, the manifest names 3'],
    [
      'SHA-256',
      'xyz',
      'hole-model-0.1.0.onnx: SHA-256 3608bca1e44ea6c4d268eb6db02260269892c0b42b86bbf1e77a6fa16c3c9282, the manifest names ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    ],
  ])('falls back to the classical detector before opening a model of another %s', async (_, model, message) => {
    const { loader, opened, reported } = load(files(root, model))
    expect(await servedDetector(root, loader)).toEqual({ detector: holeDetector, fellBack: true })
    expect(opened).toEqual([])
    expect(reported).toEqual([new Error(message)])
  })

  it('falls back to the classical detector when the load passes its time limit on a stalled fetch', async () => {
    const limit = new AbortController()
    const { loader, opened, reported } = load(stalled, undefined, limit.signal)
    const result = servedDetector(root, loader)
    limit.abort(new DOMException('timed out', 'TimeoutError'))
    expect(await result).toEqual({ detector: holeDetector, fellBack: true })
    expect(opened).toEqual([])
    expect(String(reported)).toBe('TimeoutError: timed out')
  })

  it('falls back to the classical detector when the runtime does not open within the time limit', async () => {
    const { loader, reported } = load(files(root, 'abc'), () => new Promise(() => {}), AbortSignal.timeout(20))
    expect(await servedDetector(root, loader)).toEqual({ detector: holeDetector, fellBack: true })
    expect(reported).toMatchObject([{ name: 'TimeoutError' }])
  })

  it('falls back to the classical detector and reports the error when the runtime throws on load', async () => {
    const failure = new Error('no wasm')
    const { loader, reported } = load(files(root, 'abc'), async () => {
      throw failure
    })
    expect(await servedDetector(root, loader)).toEqual({ detector: holeDetector, fellBack: true })
    expect(reported).toEqual([failure])
  })

  it('falls back to the classical detector when the edition serves no manifest', async () => {
    const { loader, reported, opened } = load(files('https://example.org/', 'abc'))
    expect((await servedDetector(root, loader)).detector).toBe(holeDetector)
    expect(String(reported)).toBe(
      'Error: https://rangefoundry.github.io/workbench/next/models/hole-model-0.1.0.json: HTTP 404',
    )
    expect(opened).toEqual([])
  })
})

describe('wasmSettings', () => {
  it('runs the runtime on one thread from the bundled asset URLs', () => {
    const settings = wasmSettings()
    expect(settings.numThreads).toBe(1)
    expect(settings.wasmPaths.mjs).toMatch(/ort-wasm-simd-threaded\.mjs$/)
    expect(settings.wasmPaths.wasm).toMatch(/ort-wasm-simd-threaded\.wasm$/)
  })
})
