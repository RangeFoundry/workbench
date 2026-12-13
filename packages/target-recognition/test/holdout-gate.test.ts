import { createHash } from 'node:crypto'
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import {
  applied,
  freeze,
  type GatePaths,
  gate as gateWith,
  type HoleBarPart,
  holeBar,
  targetFaces,
} from '../scripts/holdout-gate.mts'
import type { InferencePort } from '../src/inference-port.ts'
import { type LabeledPhoto, labelSet } from '../src/label-set.ts'
import { photoScene } from './face-photos.ts'
import { faceById, project, render } from './face-render.ts'
import { writePhotos } from './fixtures/target-photos/make-synthetic.mts'

const dirs: string[] = []
// the synthetic photos show no face; an empty list keeps the face search short
const gate = (paths: GatePaths, detectors: Record<string, InferencePort>) => gateWith(paths, detectors, [])
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true })
})

/** A generated photo's hash and size with hand-written marks. */
const label = (photo: LabeledPhoto, facts: Partial<LabeledPhoto>): LabeledPhoto => ({
  ...photo,
  source: 'own photo',
  author: 'Test Labeler',
  usable: true,
  complete: true,
  visibleDiameterPx: 10,
  ...facts,
})

/** Three generated photos, a hand-written label set of them and its freeze file in a new folder. */
async function frozenFolder(): Promise<GatePaths & { names: [string, string, string]; hashes: string[] }> {
  const dir = mkdtempSync(join(tmpdir(), 'holdout-gate-'))
  dirs.push(dir)
  const photos = join(dir, 'photos')
  await writePhotos(photos, 7, 3, { size: 64, diameter: [8, 12], holes: [0, 3] })
  const made = labelSet.parse(JSON.parse(readFileSync(join(photos, 'holes.json'), 'utf8')))
  const [a, b, c] = Object.entries(made.photos)
  if (!a || !b || !c) throw new Error('three photos expected')
  const labels = join(dir, 'labels.json')
  const set = {
    photos: {
      [a[0]]: label(a[1], {
        kind: 'printed',
        holes: [
          { x: 10, y: 10, uncertain: false },
          { x: 40, y: 40, uncertain: true },
        ],
      }),
      [b[0]]: label(b[1], { kind: 'grid', holes: [{ x: 20, y: 20, uncertain: false }] }),
      [c[0]]: label(c[1], { kind: 'printed', usable: false, holes: [] }),
    },
  }
  writeFileSync(labels, JSON.stringify(set))
  const paths = { photos, labels, freeze: join(dir, 'freeze.json') }
  freeze(paths)
  const hashes = [a, b, c].map(([, p]) => p.sha256)
  hashes.push(createHash('sha256').update(readFileSync(labels)).digest('hex'))
  return { ...paths, names: [a[0], b[0], c[0]], hashes }
}

/** A port that answers the runs of photo i, which start with its label-size run at 1 px per m, with the given proposals. */
function scripted(calls: [x: number, y: number, confidence: number][][]): InferencePort {
  let photo = -1
  return {
    propose: async ({ pxPerM }) => ({
      proposals: (calls[pxPerM === 1 ? ++photo : photo] ?? []).map(([x, y, confidence]) => ({
        x,
        y,
        confidence,
        clusterSize: 1,
        clusterId: 0,
        diameter: 10,
      })),
      flagged: [],
    }),
  }
}

/** Generated photos of the given kinds, labeled without holes unless `facts` gives them, and their freeze file in a new folder. */
async function emptyFolder(
  kinds: string[],
  facts: Partial<LabeledPhoto> = {},
): Promise<GatePaths & { names: string[] }> {
  const dir = mkdtempSync(join(tmpdir(), 'holdout-gate-'))
  dirs.push(dir)
  const photos = join(dir, 'photos')
  await writePhotos(photos, 3, kinds.length, { size: 32, diameter: [8, 8], holes: [0, 0] })
  const made = labelSet.parse(JSON.parse(readFileSync(join(photos, 'holes.json'), 'utf8')))
  const entries = Object.entries(made.photos).map(([name, p], i): [string, LabeledPhoto] => [
    name,
    label(p, { kind: kinds[i] ?? 'printed', holes: [], ...facts }),
  ])
  const labels = join(dir, 'labels.json')
  writeFileSync(labels, JSON.stringify({ photos: Object.fromEntries(entries) }))
  const paths = { photos, labels, freeze: join(dir, 'freeze.json') }
  freeze(paths)
  return { ...paths, names: entries.map(([name]) => name) }
}

/** A port that makes `counts[i]` sure proposals on both runs of photo i; on a photo without holes each one is a correction. */
const proposing = (counts: number[]) =>
  scripted(counts.map((n) => Array.from({ length: n }, (_, i): [number, number, number] => [2 + 3 * i, 2, 0.9])))

// near the first hole, a maybe on the second, one far off; none on the second photo: 1 and 1 corrections
const near = () =>
  scripted([
    [
      [11, 10, 0.9],
      [40, 40, 0.3],
      [60, 5, 0.6],
    ],
    [],
  ])
// five sure proposals far from every hole on both photos: 5 and 5 corrections
const far = () => {
  const off: [number, number, number][] = [50, 52, 54, 56, 58].map((x) => [x, 60, 0.8])
  return scripted([off, off])
}

const kinds = { grid: { photos: 1 }, printed: { photos: 1 } }
// near: 1 and 1 corrections, within the bar, 1 of 2 sure marks on 1 of 3 isolated holes; far: 5 and 5, none on a hole
const NEAR = {
  overall: { photos: 2, median: 1, max: 1 },
  kinds,
  precision: 0.5,
  recall: 1 / 3,
  spacing: { touching: null, close: null, isolated: 1 / 3 },
  holeBar: {
    precision: { value: 0.5, met: false },
    recall: { value: 1 / 3, met: false },
    touching: { value: null, met: null },
    median: { value: 1, met: true },
    p90: { value: 1, met: true },
    met: false,
  },
}
const FAR = {
  overall: { photos: 2, median: 5, max: 5 },
  kinds,
  precision: 0,
  recall: 0,
  spacing: { touching: null, close: null, isolated: 0 },
  holeBar: {
    precision: { value: 0, met: false },
    recall: { value: 0, met: false },
    touching: { value: null, met: null },
    median: { value: 5, met: false },
    p90: { value: 5, met: false },
    met: false,
  },
}
// the automatic path's sizing run refuses the first photo, which then has no marks: near 2 and 1 corrections, far 2 and 5
const AUTO_NEAR = {
  overall: { photos: 2, median: 1.5, max: 2 },
  kinds,
  precision: null,
  recall: 0,
  spacing: { touching: null, close: null, isolated: 0 },
  holeBar: {
    precision: { value: null, met: null },
    recall: { value: 0, met: false },
    touching: { value: null, met: null },
    median: { value: 1.5, met: false },
    p90: { value: 2, met: true },
    met: false,
  },
  refused: 1,
  falseOutside: 0,
}
const AUTO_FAR = {
  ...FAR,
  overall: { photos: 2, median: 3.5, max: 5 },
  holeBar: { ...FAR.holeBar, median: { value: 3.5, met: false } },
  refused: 1,
  falseOutside: 0,
}
// with no face and no reference object the automatic path takes the paper as A4
const FIRST_LOOK = {
  look: 1,
  photos: 3,
  unusable: 1,
  incomplete: 0,
  bar: expect.any(Object),
  sources: { detected: 0, guessed: 0, object: 0, 'object-guessed': 0, paper: 1, holes: 0, none: 0 },
  applied: 0,
  ringScore: 0,
  label: { near: NEAR, far: FAR },
  auto: { near: AUTO_NEAR, far: AUTO_FAR },
}

describe('holdout gate score', () => {
  it('prints the aggregates of each detector against the hole bar and counts each look', async () => {
    const folder = await frozenFolder()
    const first = await gate(folder, { near: near(), far: far() })
    expect(first).toEqual(FIRST_LOOK)
    const second = await gate(folder, { near: near() })
    expect(second.look).toBe(2)
    const printed = JSON.stringify([first, second])
    for (const text of [...folder.names, ...folder.hashes]) expect(printed).not.toContain(text)
  })

  it('misses the bar on a maximum above 3 below 20 photos', async () => {
    const folder = await emptyFolder(['grid', 'grid', 'grid'])
    const { label: run } = await gate(folder, { d: proposing([0, 1, 5]) })
    expect(run['d']).toMatchObject({
      overall: { photos: 3, median: 1, max: 5 },
      kinds: { grid: { photos: 3 } },
      holeBar: { median: { value: 1, met: true }, p90: { value: 5, met: false }, met: false },
    })
  })

  it('splits the recall by the spacing of the labeled holes', async () => {
    // 4 px holes: the first two 3 px apart, the third 6 px from the second, the fourth far off; marks on the first and the fourth
    const holes = [
      { x: 4, y: 4, uncertain: false },
      { x: 7, y: 4, uncertain: false },
      { x: 13, y: 4, uncertain: false },
      { x: 25, y: 25, uncertain: false },
    ]
    const folder = await emptyFolder(['grid'], { visibleDiameterPx: 4, holes })
    const { label: run } = await gate(folder, {
      d: scripted([
        [
          [4, 4, 0.9],
          [25, 25, 0.9],
        ],
      ]),
    })
    expect(run['d']?.spacing).toEqual({ touching: 0.5, close: 0, isolated: 1 })
  })

  it('meets the bar on a 90th percentile of 3 or fewer from 20 photos', async () => {
    const folder = await emptyFolder([...Array.from({ length: 20 }, () => 'printed'), 'grid'])
    const counts = Array.from({ length: 21 }, (_, i) => (i === 0 ? 5 : 0))
    const { label: run } = await gate(folder, { d: proposing(counts) })
    expect(run['d']).toMatchObject({
      overall: { photos: 21, median: 0, p90: 0, max: 5 },
      kinds: { grid: { photos: 1 }, printed: { photos: 20, median: 0, p90: 0, max: 5 } },
      holeBar: { median: { value: 0, met: true }, p90: { value: 0, met: true } },
    })
  })
})

const onBar = { precision: 0.95, recall: 0.9, touching: 0.75, median: 1, p90: 3 }
/** The hole bar on the figures with every part met but `missed`. */
const judged = (figures: Record<HoleBarPart, number | null>, missed?: HoleBarPart) => ({
  precision: { value: figures.precision, met: missed !== 'precision' },
  recall: { value: figures.recall, met: missed !== 'recall' },
  touching: { value: figures.touching, met: missed !== 'touching' },
  median: { value: figures.median, met: missed !== 'median' },
  p90: { value: figures.p90, met: missed !== 'p90' },
  met: missed === undefined,
})

describe('hole bar', () => {
  it('meets every part on its bar', () => {
    expect(holeBar(onBar)).toEqual(judged(onBar))
  })

  it.each([
    ['precision', 0.96, 0.94],
    ['recall', 0.91, 0.89],
    ['touching', 0.76, 0.74],
    ['median', 0.5, 1.5],
    ['p90', 2, 4],
  ] as const)('meets the %s part just inside its bar and misses it alone just outside', (part, inside, outside) => {
    expect(holeBar({ ...onBar, [part]: inside })).toEqual(judged({ ...onBar, [part]: inside }))
    expect(holeBar({ ...onBar, [part]: outside })).toEqual(judged({ ...onBar, [part]: outside }, part))
  })

  it('leaves a part without its figure and the whole bar open unless another part misses', () => {
    expect(holeBar({ ...onBar, touching: null })).toMatchObject({ touching: { value: null, met: null }, met: null })
    expect(holeBar({ ...onBar, touching: null, p90: 4 })).toMatchObject({ met: false })
  })
})

/** A 9 mm hole at shares of the pistol face's outer radius. */
const pistolHole = (x: number, y: number) => ({ x: 250 * x, y: 250 * y, diameter: 9 })

it('prints the share of ring-target photos with a ring score without a question and the false marks outside the rings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'holdout-gate-'))
  dirs.push(dir)
  const photos = join(dir, 'photos')
  await writePhotos(photos, 5, 2, { size: 32, diameter: [8, 8], holes: [0, 0] })
  const made = labelSet.parse(JSON.parse(readFileSync(join(photos, 'holes.json'), 'utf8')))
  const [b, c] = Object.entries(made.photos)
  if (!b || !c) throw new Error('two photos expected')
  // the 25 m pistol face, outer ring radius 250 mm, which the face search applies without a question on the whole sheet
  const face = faceById('issf-25m-precision-50m-pistol')
  const holes = [pistolHole(0.1, 0.1), pistolHole(1.1, 0)]
  const { image, h } = render({ ...photoScene(face, 'whole', 9), holes })
  const png = await sharp(Buffer.from(image.data.buffer), {
    raw: { width: image.width, height: image.height, channels: 4 },
  })
    .png()
    .toBuffer()
  writeFileSync(join(photos, 'face.png'), png)
  const px = (x: number, y: number) => project(h, pistolHole(x, y))
  const set = {
    photos: {
      'face.png': label(b[1], {
        sha256: createHash('sha256').update(png).digest('hex'),
        kind: 'printed',
        size: [image.width, image.height],
        // 9 mm at the whole sheet's 1.28 px per mm
        visibleDiameterPx: 12,
        holes: holes.map((q) => ({ ...project(h, q), uncertain: false })),
      }),
      [b[0]]: label(b[1], { kind: 'printed', holes: [] }),
      [c[0]]: label(c[1], { kind: 'reactive', holes: [] }),
    },
  }
  const labels = join(dir, 'labels.json')
  writeFileSync(labels, JSON.stringify(set))
  const paths = { photos, labels, freeze: join(dir, 'freeze.json') }
  freeze(paths)
  const sure = (x: number, y: number, confidence = 0.9): [number, number, number] => {
    const p = px(x, y)
    return [p.x, p.y, confidence]
  }
  // on the face: both holes found, a false mark inside the rings, a false one outside them and a maybe outside them; on the photo taken as paper a false mark without rings
  const port = scripted([
    [sure(0.1, 0.1), sure(1.1, 0), sure(0.5, -0.3), sure(-1.1, 0), sure(0, -1.1, 0.3)],
    [[16, 16, 0.9]],
    [],
  ])
  const result = await gateWith(paths, { d: port }, [face])
  expect(result.sources).toMatchObject({ detected: 1 / 3, paper: 2 / 3 })
  expect(result.ringScore).toBe(0.5)
  expect(result.auto['d']?.falseOutside).toBe(1)
})

it('counts a target as applied only from a sure face fit or a sure reference object', () => {
  expect(applied('detected')).toBe(true)
  expect(applied('object')).toBe(true)
  expect(applied('guessed')).toBe(false)
  expect(applied('object-guessed')).toBe(false)
  expect(applied('paper')).toBe(false)
  expect(applied('none')).toBe(false)
})

it('reads every target face record of the catalog', () => {
  expect(targetFaces().map((f) => `${f.id}.json`)).toEqual(
    readdirSync(new URL('../../catalog/records/target-faces/', import.meta.url)).toSorted(),
  )
})

describe('holdout gate freeze file', () => {
  it('refuses to overwrite a freeze file', async () => {
    const folder = await frozenFolder()
    const before = readFileSync(folder.freeze, 'utf8')
    appendFileSync(folder.labels, ' ')
    expect(() => freeze(folder)).toThrow('EEXIST')
    expect(readFileSync(folder.freeze, 'utf8')).toBe(before)
  })

  it('refuses to score without a freeze file', async () => {
    const folder = await frozenFolder()
    rmSync(folder.freeze)
    await expect(gate(folder, { near: near() })).rejects.toThrow('No freeze file')
  })

  it('refuses to score when the freeze file lists other photos', async () => {
    const folder = await emptyFolder(['grid'])
    const frozen: { labels: string; photos: Record<string, string> } = JSON.parse(readFileSync(folder.freeze, 'utf8'))
    frozen.photos['extra.png'] = frozen.labels
    writeFileSync(folder.freeze, JSON.stringify(frozen))
    await expect(gate(folder, { d: proposing([]) })).rejects.toThrow(
      'The label set lists other photos than the freeze file',
    )
  })

  it('refuses to score when a label set byte changed', async () => {
    const folder = await frozenFolder()
    appendFileSync(folder.labels, ' ')
    await expect(gate(folder, { near: near() })).rejects.toThrow('The label set file differs from the freeze file')
  })
})

describe('holdout gate photos', () => {
  it('refuses to score when a photo byte changed', async () => {
    const folder = await frozenFolder()
    const photo = join(folder.photos, folder.names[1])
    const bytes = readFileSync(photo)
    const at = bytes.length - 3
    bytes.writeUInt8(bytes.readUInt8(at) ^ 1, at)
    writeFileSync(photo, bytes)
    await expect(gate(folder, { near: near() })).rejects.toThrow('A photo differs from the freeze file')
  })

  it('refuses to score when a photo differs from its label', async () => {
    const folder = await emptyFolder(['grid', 'grid'])
    const set = labelSet.parse(JSON.parse(readFileSync(folder.labels, 'utf8')))
    const [a] = folder.names
    const [first, second] = Object.values(set.photos)
    if (!a || !first || !second) throw new Error('two photos expected')
    writeFileSync(
      folder.labels,
      JSON.stringify({ photos: { ...set.photos, [a]: { ...first, sha256: second.sha256 } } }),
    )
    rmSync(folder.freeze)
    freeze(folder)
    await expect(gate(folder, { d: proposing([]) })).rejects.toThrow('A photo differs from its label')
  })

  it('names the position of a missing photo, not its name', async () => {
    const folder = await emptyFolder(['grid', 'grid'])
    const [, b] = folder.names
    if (!b) throw new Error('two photos expected')
    rmSync(join(folder.photos, b))
    await expect(gate(folder, { d: proposing([]) })).rejects.toThrow(
      /^Photo 2 of the label set cannot be read \(ENOENT\)$/,
    )
  })
})
