// The accuracy gate (apps/docs/docs/models/hole-detection.md, "Accuracy gate"), local only: node scripts/holdout-gate.mts freeze|score ...
import { createHash } from 'node:crypto'
import {
  closeSync,
  constants,
  existsSync,
  ftruncateSync,
  openSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import type { Point } from '@rangefoundry/shot-groups'
import { nth } from '@rangefoundry/statistics'
import * as ort from 'onnxruntime-web'
import sharp from 'sharp'
import { z } from 'zod'
import { paired } from '../src/hole-matching.ts'
import {
  type BestTarget,
  bestTarget,
  type CorrectionStats,
  correctionStats,
  corrections,
  FACE_LONG,
  type FaceLabel,
  type FaceSearch,
  faceLabel,
  fallbackHole,
  type HoleProposal,
  holeDetector,
  type InferencePort,
  type LabeledPhoto,
  labelSet,
  learnedDetector,
  MAYBE_BELOW,
  matchHoles,
  modelManifest,
  onPhoto,
  type PrintedFace,
  paperEdge,
  paperOutline,
  type RgbaImage,
  type RunModel,
  referenceObjectOnPhoto,
  searchFaceAndObject,
  sizeByHoles,
  type TargetSource,
} from '../src/index.ts'
import { insidePolygon } from '../src/raster-ops.ts'

/** The photo folder, the labeler's label set file and the freeze file. */
export type GatePaths = { photos: string; labels: string; freeze: string }

/** A hole by the distance from its center to the nearest other one: under one hole diameter, under two, or farther. */
export type Spacing = 'touching' | 'close' | 'isolated'

/** A detector's figure for one part of the hole bar and whether it meets it; both null without the figure. */
export type BarPart = { value: number | null; met: boolean | null }

/** The figures the hole bar judges: sure-mark precision, recall over all holes and over touching ones, the corrections' median and 90th percentile (below 20 photos, the maximum). */
export type HoleBarPart = 'precision' | 'recall' | 'touching' | 'median' | 'p90'

/** Each part of the hole bar, and `met`: false when a part misses, null when a part has no figure and none misses. */
export type HoleBar = Record<HoleBarPart, BarPart> & { met: boolean | null }

/** One detector's corrections over the scored photos, overall and per kind, its sure marks' precision and recall, overall and per spacing (null without marks or holes), and the hole bar. */
export type DetectorScores = {
  overall: CorrectionStats | null
  kinds: Record<string, CorrectionStats | { photos: number }>
  holeBar: HoleBar
  precision: number | null
  recall: number | null
  spacing: Record<Spacing, number | null>
}

/** Where the automatic path's first chip takes the scale from; `none` when it ends without one. */
export type GateSource = TargetSource | 'none'

/** The printed result: the look number, the photo counts, the automatic path's share of photos per source and applied, its share of ring-target photos with a ring score without a question, the hole bar, and each detector's scores on the label-size run and on the automatic run (`refused`: runs the detector or a sizing run before them rejected; `falseOutside`: sure marks outside the scoring area that match no labeled hole); no file name, hash or per-photo figure. */
export type GateResult = {
  look: number
  photos: number
  unusable: number
  incomplete: number
  bar: typeof BAR
  sources: Record<GateSource, number | null>
  applied: number | null
  ringScore: number | null
  label: Record<string, DetectorScores>
  auto: Record<string, DetectorScores & { refused: number; falseOutside: number }>
}

// the hole bar of RangeFoundry/workbench#58
const BAR = { atLeast: { precision: 0.95, recall: 0.9, touching: 0.75 }, atMost: { median: 1, p90: 3 } }
const LOOKS = '.gate-looks'
// the docs' minimum for a 90th percentile; a smaller kind's figures would show single photos
const KIND_MIN = 20

/** The label kinds that count as ring targets: a printed face has scoring rings, a reactive one need not. */
export const RING_KINDS: readonly string[] = ['printed']

/** True when the app applies the target without a warning on its chip: one sure face fit or a sure reference object. */
export const applied = (source: GateSource): boolean => source === 'detected' || source === 'object'

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const hash = z.string().regex(/^[0-9a-f]{64}$/)
const freezeFile = z.strictObject({ labels: hash, photos: z.record(z.string(), hash) })

/** The text's JSON checked against the schema; the error gives the count of problems, never a key or a snippet, since keys are photo names. */
function parsed<T>(schema: z.ZodType<T>, text: string, file: string): T {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error(`The ${file} is not JSON`)
  }
  const result = schema.safeParse(json)
  if (!result.success) throw new Error(`The ${file} has ${result.error.issues.length} invalid fields`)
  return result.data
}

/** The photo's bytes; the error gives the photo's position in the label set, not its name. */
function readPhoto(photos: string, name: string, position: number): Buffer {
  try {
    return readFileSync(join(photos, name))
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : 'unknown'
    // oxlint-disable-next-line preserve-caught-error -- the cause's message holds the photo's name
    throw new Error(`Photo ${position} of the label set cannot be read (${code})`)
  }
}

/** Writes the SHA-256 of the label set file and of every photo it lists; refuses an existing freeze file. */
export function freeze({ photos, labels, freeze: out }: GatePaths): void {
  const labelBytes = readFileSync(labels)
  const set = parsed(labelSet, labelBytes.toString('utf8'), 'label set file')
  const frozen = {
    labels: sha256(labelBytes),
    photos: Object.fromEntries(
      Object.keys(set.photos).map((name, i) => [name, sha256(readPhoto(photos, name, i + 1))]),
    ),
  }
  writeFileSync(out, `${JSON.stringify(frozen, null, 2)}\n`, { flag: 'wx' })
}

/** Each listed photo with its bytes when the files match the freeze file and the photos their labels; error texts name no photo. */
function frozenSet({ photos, labels, freeze: path }: GatePaths): {
  photo: LabeledPhoto
  bytes: Buffer
}[] {
  if (!existsSync(path)) throw new Error('No freeze file: write one before any model runs')
  const frozen = parsed(freezeFile, readFileSync(path, 'utf8'), 'freeze file')
  const labelBytes = readFileSync(labels)
  if (sha256(labelBytes) !== frozen.labels) throw new Error('The label set file differs from the freeze file')
  const set = parsed(labelSet, labelBytes.toString('utf8'), 'label set file')
  const names = Object.keys(set.photos)
  if (names.length !== Object.keys(frozen.photos).length || names.some((n) => !(n in frozen.photos)))
    throw new Error('The label set lists other photos than the freeze file')
  return Object.entries(set.photos).map(([name, photo], i) => {
    const bytes = readPhoto(photos, name, i + 1)
    const h = sha256(bytes)
    if (h !== frozen.photos[name]) throw new Error('A photo differs from the freeze file')
    if (h !== photo.sha256) throw new Error('A photo differs from its label')
    return { photo, bytes }
  })
}

/** Counts this look in the photo folder and returns its number. */
function nextLook(photos: string): number {
  // one descriptor for the read and the write, so no other file can come between them
  const fd = openSync(join(photos, LOOKS), constants.O_RDWR | constants.O_CREAT)
  try {
    const text = readFileSync(fd, 'utf8')
    const look = (text === '' ? 0 : Number.parseInt(text, 10)) + 1
    if (!Number.isSafeInteger(look)) throw new Error('The look counter is not a number')
    ftruncateSync(fd)
    writeSync(fd, `${look}\n`, 0)
    return look
  } finally {
    closeSync(fd)
  }
}

/** The photo as an RGBA buffer, EXIF rotation applied as a label tool shows it, resized to `size` when given. */
async function decode(bytes: Buffer, size?: [number, number]): Promise<RgbaImage> {
  const turned = sharp(bytes).rotate()
  const { data, info } = await (size ? turned.resize(size[0], size[1], { fit: 'fill' }) : turned)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return {
    width: info.width,
    height: info.height,
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
  }
}

/** `refused`: a sizing run rejected its input, and the app submits no run. */
type AutoPath = { source: GateSource; pxPerM?: number; face?: FaceLabel; refused?: boolean }
type Target = BestTarget<PrintedFace>

/** The source, scale and face of the app's automatic path on a new sheet: no known scale, no catalogue cartridge, `fallbackHole` as the hole size; without a paper edge the classical detector's run at the paper's scale gives the holes. */
async function autoPath(image: RgbaImage, bytes: Buffer, faces: readonly PrintedFace[]): Promise<AutoPath> {
  const fk = Math.min(1, FACE_LONG / Math.max(image.width, image.height))
  const shot = fk < 1 ? await decode(bytes, [Math.round(image.width * fk), Math.round(image.height * fk)]) : image
  const paper = paperOutline(shot)
  const holeMm = fallbackHole * 1000
  const { found, foundObject } = searchFaceAndObject(shot, paper, { faces, holeMm })
  const edge = paperEdge(paper, shot.width, shot.height)
  const search = onPhoto(found, fk, 0, 0)
  const onImage = paper.map((q) => ({ x: q.x / fk, y: q.y / fk }))
  const first = bestTarget(search, onImage, foundObject && referenceObjectOnPhoto(foundObject, fk, 0, 0), {
    calibrated: false,
    faces,
    paperEdge: edge,
  })
  if (!first) return { source: 'none' }
  const best = first.source === 'paper' && !edge ? await fromHoles(image, search, onImage, first) : first
  if (!best) return { source: first.source, refused: true }
  if (best.source === 'paper' || best.source === 'holes')
    return { source: best.source, pxPerM: (1000 * best.long) / best.longMm }
  if ('object' in best) return { source: best.source, pxPerM: 1000 * best.object.pxPerMm }
  const { fit } = best
  const geometry = {
    toFace: fit.toFace,
    outer: fit.outer,
    black: fit.face.blackDiameter.value / 2,
    rings: fit.face.rings.map((r) => r.diameter.value / 2),
  }
  return { source: best.source, pxPerM: 1000 * fit.pxPerMm, face: faceLabel(geometry, holeMm) }
}

/** The target the classical detector's holes give from the paper's scale on, as the app sizes them, else the paper; undefined when a sizing run refuses, as the app then ends with an error. */
async function fromHoles(
  image: RgbaImage,
  search: FaceSearch,
  paper: readonly Point[],
  guess: Extract<Target, { source: 'paper' }>,
): Promise<Target | undefined> {
  const propose = async (pxPerMm: number) =>
    (await holeDetector.propose({ image, pxPerM: 1000 * pxPerMm, expectedHoleDiameter: fallbackHole, auto: true }))
      .proposals
  try {
    const scale = { pxPerMm: guess.long / guess.longMm, bulletMm: fallbackHole * 1000 }
    return (await sizeByHoles(search, paper, scale, propose)) ?? guess
  } catch (error) {
    if (!refusal(error)) throw error
    return undefined
  }
}

/** Each hole's spacing by its nearest other hole, `diameter` px across. */
function spacings(holes: readonly { x: number; y: number }[], diameter: number): Spacing[] {
  return holes.map((h, i) => {
    const near = Math.min(...holes.filter((_, j) => j !== i).map((o) => Math.hypot(o.x - h.x, o.y - h.y)))
    if (near < diameter) return 'touching'
    return near < 2 * diameter ? 'close' : 'isolated'
  })
}

/** A run's sure marks against the photo's holes; `falseOutside` counts those outside the face's scoring area that match no hole. */
type Scored = {
  kind: string
  count: number
  marks: number
  holes: { spacing: Spacing; paired: boolean }[]
  falseOutside: number
}

function scored(
  proposals: readonly HoleProposal[],
  p: LabeledPhoto,
  spacing: readonly Spacing[],
  face?: FaceLabel,
): Scored {
  // the sure tier is what Accept sure takes over
  const marks = proposals.filter((q) => q.confidence >= MAYBE_BELOW)
  const pairs = paired(marks, p.holes, p.visibleDiameterPx)
  return {
    kind: p.kind,
    count: corrections(matchHoles(marks, p.holes, p.visibleDiameterPx)),
    marks: marks.length,
    holes: pairs.holes.map((hit, i) => ({ spacing: nth(spacing, i), paired: hit })),
    falseOutside: face ? marks.filter((m, j) => !pairs.marks[j] && !insidePolygon(m, face.outline)).length : 0,
  }
}

/** The port's rejection of invalid input (its `RangeError` or `Error`), as the app shows it for a run on a scale it found. */
const refusal = (error: unknown) =>
  error instanceof RangeError || (error instanceof Error && error.constructor === Error)

/** The detector's label-size run and its automatic run on the photo; `refused` when it rejects the automatic one or a sizing run refused, and no automatic run follows. */
async function runs(
  port: InferencePort,
  { image, p, spacing }: { image: RgbaImage; p: LabeledPhoto; spacing: Spacing[] },
  path: AutoPath,
) {
  const label = await port.propose({ image, pxPerM: 1, expectedHoleDiameter: p.visibleDiameterPx, auto: true })
  const { pxPerM, face } = path
  let refused = path.refused === true
  const found = pxPerM
    ? await port
        .propose({ image, pxPerM, expectedHoleDiameter: fallbackHole, auto: true, face })
        .catch((error: unknown) => {
          if (!refusal(error)) throw error
          refused = true
          return null
        })
    : null
  return {
    label: scored(label.proposals, p, spacing),
    auto: scored(found?.proposals ?? [], p, spacing, face),
    refused,
  }
}

/** Checks the freeze, counts the look, then scores each detector on the usable, complete photos at their labeled hole size and on the automatic path with `faces`; a ring-target photo (`RING_KINDS`) gets a ring score without a question when that path ends on `detected`. */
export async function gate(
  paths: GatePaths,
  detectors: Record<string, InferencePort>,
  faces: readonly PrintedFace[],
): Promise<GateResult> {
  const all = frozenSet(paths)
  const look = nextLook(paths.photos)
  const ports = Object.entries(detectors)
  const label = ports.map((): Scored[] => [])
  const auto = ports.map(() => ({ rows: [] as Scored[], refused: 0 }))
  const sources: GateSource[] = []
  const ringSources: GateSource[] = []
  for (const { photo: p, bytes } of all.filter(({ photo }) => photo.usable && photo.complete)) {
    const image = await decode(bytes)
    if (image.width !== p.size[0] || image.height !== p.size[1]) throw new Error('A photo size differs from its label')
    const path = await autoPath(image, bytes, faces)
    sources.push(path.source)
    if (RING_KINDS.includes(p.kind)) ringSources.push(path.source)
    const photo = { image, p, spacing: spacings(p.holes, p.visibleDiameterPx) }
    for (const [i, [, port]] of ports.entries()) {
      const run = await runs(port, photo, path)
      nth(label, i).push(run.label)
      const a = nth(auto, i)
      a.rows.push(run.auto)
      if (run.refused) a.refused++
    }
  }
  const share = (n: number) => (sources.length > 0 ? n / sources.length : null)
  const of = (k: GateSource) => share(sources.filter((s) => s === k).length)
  return {
    look,
    photos: all.length,
    unusable: all.filter(({ photo }) => !photo.usable).length,
    incomplete: all.filter(({ photo }) => photo.usable && !photo.complete).length,
    bar: BAR,
    sources: {
      detected: of('detected'),
      guessed: of('guessed'),
      object: of('object'),
      'object-guessed': of('object-guessed'),
      paper: of('paper'),
      holes: of('holes'),
      none: of('none'),
    },
    applied: share(sources.filter(applied).length),
    ringScore: ringSources.length > 0 ? ringSources.filter((s) => s === 'detected').length / ringSources.length : null,
    label: Object.fromEntries(ports.map(([d], i) => [d, scoresOf(nth(label, i))])),
    auto: Object.fromEntries(ports.map(([d], i) => [d, autoScores(nth(auto, i))])),
  }
}

/** The automatic run's scores with its refused runs and its false marks outside the scoring area. */
const autoScores = ({ rows, refused }: { rows: readonly Scored[]; refused: number }) => ({
  ...scoresOf(rows),
  refused,
  falseOutside: rows.reduce((n, r) => n + r.falseOutside, 0),
})

/** The corrections overall and per kind, kinds in name order, a kind below `KIND_MIN` photos giving only its count; precision over all sure marks, recall over all holes and per spacing; the hole bar. */
function scoresOf(rows: readonly Scored[]): DetectorScores {
  const overall = rows.length > 0 ? correctionStats(rows.map((r) => r.count)) : null
  const kinds = [...new Set(rows.map((r) => r.kind))].toSorted()
  const holes = rows.flatMap((r) => r.holes)
  const hits = holes.filter((h) => h.paired).length
  const marks = rows.reduce((n, r) => n + r.marks, 0)
  const precision = marks > 0 ? hits / marks : null
  const recall = (s?: Spacing) => {
    const of = s ? holes.filter((h) => h.spacing === s) : holes
    return of.length > 0 ? of.filter((h) => h.paired).length / of.length : null
  }
  const all = recall()
  const spacing = { touching: recall('touching'), close: recall('close'), isolated: recall('isolated') }
  return {
    overall,
    kinds: Object.fromEntries(
      kinds.map((k) => {
        const counts = rows.filter((r) => r.kind === k).map((r) => r.count)
        return [k, counts.length >= KIND_MIN ? correctionStats(counts) : { photos: counts.length }]
      }),
    ),
    precision,
    recall: all,
    spacing,
    holeBar: holeBar({
      precision,
      recall: all,
      touching: spacing.touching,
      median: overall?.median ?? null,
      p90: overall ? (overall.p90 ?? overall.max) : null,
    }),
  }
}

const part = (value: number | null, meets: (v: number) => boolean): BarPart => ({
  value,
  met: value === null ? null : meets(value),
})

/** Each figure against its part of the hole bar: precision and the recalls at least their bar, the corrections at most theirs. */
export function holeBar(figures: Record<HoleBarPart, number | null>): HoleBar {
  const { atLeast, atMost } = BAR
  const parts = {
    precision: part(figures.precision, (v) => v >= atLeast.precision),
    recall: part(figures.recall, (v) => v >= atLeast.recall),
    touching: part(figures.touching, (v) => v >= atLeast.touching),
    median: part(figures.median, (v) => v <= atMost.median),
    p90: part(figures.p90, (v) => v <= atMost.p90),
  }
  const met = Object.values(parts).map((p) => p.met)
  if (met.includes(false)) return { ...parts, met: false }
  return { ...parts, met: met.includes(null) ? null : true }
}

const faceLength = z.object({ value: z.number().positive() })
// the fields the face search reads: a record cites its sources by id, which only the catalog build resolves
const printedFace: z.ZodType<PrintedFace> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  rings: z.array(z.object({ value: z.number(), diameter: faceLength })).min(1),
  innerTen: z.object({ diameter: faceLength }).optional(),
  blackDiameter: faceLength,
  photoSearch: z.boolean().optional(),
  paper: z.object({ width: faceLength, height: faceLength }).optional(),
})

/** The target face records of the catalog, as the app's face search gets them. */
export function targetFaces(): PrintedFace[] {
  const dir = new URL('../../catalog/records/target-faces/', import.meta.url)
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .toSorted()
    .map((f) => parsed(printedFace, readFileSync(new URL(f, dir), 'utf8'), `target face record ${f}`))
}

/** A run function on onnxruntime-web, single-threaded in Node. */
export async function onnxRun(model: Uint8Array): Promise<RunModel> {
  ort.env.wasm.numThreads = 1
  const session = await ort.InferenceSession.create(model)
  return async ({ data, dims }) => {
    const { heat } = await session.run({ image: new ort.Tensor('float32', data, dims) })
    if (!heat || !(heat.data instanceof Float32Array)) throw new Error('The model has no float32 output named heat')
    return { data: heat.data, dims: heat.dims }
  }
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      photos: { type: 'string' },
      labels: { type: 'string' },
      freeze: { type: 'string' },
      model: { type: 'string' },
      manifest: { type: 'string' },
    },
  })
  const [command] = positionals
  const { photos, labels, freeze: frozen, model, manifest } = values
  const paths = photos && labels && frozen ? { photos, labels, freeze: frozen } : null
  if (command === 'freeze' && paths) freeze(paths)
  else if (command === 'score' && paths && model && manifest) {
    const m = modelManifest.parse(JSON.parse(readFileSync(manifest, 'utf8')))
    const bytes = readFileSync(model)
    if (sha256(bytes) !== m.file.sha256) throw new Error('The model file differs from its manifest')
    const learned = learnedDetector(m, await onnxRun(bytes))
    const result = await gate(paths, { classical: holeDetector, learned }, targetFaces())
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.error(
      'usage: holdout-gate.mts freeze --photos <dir> --labels <set.json> --freeze <out.json>\n' +
        '       holdout-gate.mts score --photos <dir> --labels <set.json> --freeze <freeze.json> --model <model.onnx> --manifest <manifest.json>',
    )
    process.exit(2)
  }
}
