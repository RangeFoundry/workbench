/** Hole proposals from one example hole (`apps/docs/docs/models/hole-detection.md`); pure, so it runs in a worker. */
import type { Point } from '@rangefoundry/shot-groups'
import { nth } from '@rangefoundry/statistics'
import { boxBlur, NMS, type Peak, peaksOf, radiiOf, type Space, sigmaAt, space } from './blob-detector.ts'
import {
  axisOf,
  DISC,
  type LogRgb,
  logLuma,
  lumaOf,
  project,
  rescale,
  type Seed,
  type WorkImage,
} from './color-axis.ts'
import type { RgbaImage } from './image.ts'
import { clamp, components, distanceSquared, insidePolygon, median1, open, rectangle } from './raster-ops.ts'
import { paperOutline } from './target-paper.ts'

// Unchecked pixel-buffer reads inside loops whose bounds keep the index in range; module-local so the calls inline.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the loop bounds keep the index in range
const f32 = (a: Float32Array, i: number) => a[i] as number
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the loop bounds keep the index in range
const f64 = (a: Float64Array, i: number) => a[i] as number
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the loop bounds keep the index in range
const i32 = (a: Int32Array, i: number) => a[i] as number
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the loop bounds keep the index in range
const u8 = (a: Uint8Array | Uint8ClampedArray, i: number) => a[i] as number

/** A polygon or a rectangle in image px. */
export type Region = readonly Point[] | { x: number; y: number; width: number; height: number }

/** The image buffer of a detection run and its options. */
export type HoleDetectionInput = {
  image: RgbaImage
  region?: Region
  /** Image px per m of the target near the region. */
  pxPerM: number
  /** Expected hole diameter, m (the bullet diameter, a typed or a learned hole size). */
  expectedHoleDiameter: number
  /** Default 0.15; the peak cutoff and the least color separation scale with it. */
  minContrast?: number
  /** Visible hole diameter over the bullet diameter. */
  holeScale?: number
  /** The axis runs from the region's surroundings to it; absent, `autoDetect` finds it. */
  backing?: { r: number; g: number; b: number }
  /** Holes darker (`dark`) or lighter (`light`) than their surroundings only; absent: both. */
  polarity?: 'dark' | 'light'
  /** Called with the share of the work done, 0..1, between the steps. */
  onProgress?: (done: number) => void
  /** Dark marks on the black area and light marks on the paper are print, so a run drops them. */
  face?: FaceLabel | undefined
  /** A mark far from the others is a shot, as on a sheet of several faces; absent: only on a face without a region. */
  fliers?: boolean | undefined
}

/** The printed face as the detection sees it. */
export type FaceLabel = {
  /** Polygon of the outermost ring, image px, grown by what a hole at its edge needs. */
  outline: Point[]
  /** True for a point on the black area. */
  black: (p: Point) => boolean
  /** Between two ring lines on an axis turned by `roll` (rad). */
  numeral?: ((p: Point, roll?: number) => boolean) | undefined
  /** Near the black area's edge on an axis turned by `roll` (rad). */
  quarter?: ((p: Point, roll?: number) => boolean) | undefined
  /** Distance of a point from the face center (mm) and its angle from the face's x axis (rad). */
  polar?: (p: Point) => { radius: number; angle: number }
}

/** A hole the run proposes. */
export type HoleProposal = {
  /** Image px. */
  x: number
  y: number
  /** Peak response over the median response of the 5 strongest peaks, capped at 1. */
  confidence: number
  /** Shots counted in the cluster this proposal belongs to. */
  clusterSize: number
  clusterId: number
  /** Image px: diameter of a disc of the cluster's area over its shot count. */
  diameter: number
}

/** A region the detector cannot count (image px); the editor draws it as "place by hand". */
export type FlaggedRegion = {
  x: number
  y: number
  width: number
  height: number
  holeAreas: number
}

/** Hole diameter in working px the photo is averaged to (about; a hole is 4 to 24 px). */
export const WORK_DIAMETER = 16
/** Most working px of a region: larger blocks keep memory and time bounded on a large photo. */
export const MAX_WORK_PIXELS = 2_000_000
/** Least hole diameter in working px once the cap forces larger blocks. */
const MIN_WORK_DIAMETER = 4

/** A RangeError when the cap leaves a hole fewer than 4 working px. */
export function workBlockSize(holePx: number, width: number, height: number, work: number = WORK_DIAMETER): number {
  const s = Math.max(1, Math.round(holePx / work), Math.ceil(Math.sqrt((width * height) / MAX_WORK_PIXELS)))
  if (holePx / s < MIN_WORK_DIAMETER)
    throw new RangeError('The region is too large for holes this small; mark a smaller region')
  return s
}

/** The proposals of a run (image px) and the hole diameter it found, m. */
export type Found = { proposals: HoleProposal[]; flagged: FlaggedRegion[]; holeDiameter: number }

/** The hole size of a run stays within these multiples of the expected size. */
const SIZE_MIN = 0.7
const SIZE_MAX = 1.4
/** Blob scales (sigma over the hole diameter D), and the wider set that sizes a picked hole. */
const SIGMAS = [0.12, 0.17, 0.24, 0.34]
const WIDE = [0.12, 0.17, 0.24, 0.34, 0.48]
/** A disc of radius r peaks the scale-normalized Hessian at sigma = r / sqrt 2: D = 2 sqrt 2 sigma. */
const D_OVER_SIGMA = 2 * Math.SQRT2
/** Peak tests (own thresholds, a starting point from a prototype): strength against the strongest, inscribed radius, fill share. */
const KEEP = 0.35
const INSCRIBED = 0.2
const FILL = 0.3
/** The top-hat is thresholded at this share of the median contrast of the 5 strongest peaks. */
const HAT = 0.35
/** Least separation of a hole from its ring along the color axis, in log RGB units. */
const MIN_SEP = 0.02
/** The opening of the top-hat runs on the working image shrunk by this factor. */
const OPEN_SHRINK = 2
/** Least top-hat contrast of a peak, on the scale where the picked hole stands 128 above its ring. */
const FLOOR = 40
/** A part whose area per peak is more than a disc of this many D across is print, not holes. */
const MAX_PART = 3
/** A part with a disc of this radius, in D, inside it is thicker than a hole or holes joined by lines. */
const THICK = 0.92
/** Most axis ratio of a hole outside the rings: a round hole seen up to 45 degrees off square. */
const ROUND = Math.SQRT2
/** With a face, a mark of the wrong polarity for its surface is dropped unless its confidence reaches this. */
const PRINT_CONFIDENCE = 0.8
/** Marks where the ring numerals stand that make a run's marks there print: fewer are holes. */
const NUMERALS_MIN = 3
/** Of the marks where print stands, one whose part is more than this many times the lower median disc diameter of them is a hole on the print. */
const HOLE_ON_PRINT = 1.2
/** Marks on the turned axes agree on the turn within this angle, rad (2 degrees). */
const ROLL_SPREAD = Math.PI / 90
/** A seed run whose strongest peaks are smaller than this share of the expected hole size shows grain, not holes. */
const SEED_MIN_SIZE = 0.5
/** Peaks of the auto run per polarity that seed a run. */
const AUTO_SEEDS = 4

/** Shots of a run, in work px. */
type Run = {
  shots: HoleProposal[]
  /** Hole diameter the strongest peaks show, work px (before the clamp). */
  size: number
  /** Their diameters, work px. */
  sizes: number[]
  mu: LogRgb
  ring: LogRgb
  /** The shots where the ring numerals stand (a face label with rings), also in `shots`. */
  zone?: HoleProposal[]
  /** The shots of filled print areas with holes in them (`THICK`, `enclosesHoles`), also in `shots`. */
  filled?: HoleProposal[]
}
type Ctx = WorkImage & {
  blockSize: number
  x0: number
  y0: number
  /** Image px a mark is kept at (`searchArea`). */
  within: (p: Point) => boolean
  /** Blocks searched for holes beyond `inside`, which alone seeds a run and sets its references. */
  beyond?: Uint8Array
  /** Expected hole diameter, work px. */
  prior: number
  keep: number
  progress: (done: number) => void
  face?: FaceLabel | undefined
}
/** A seed run of the auto detection. */
type SeedRun = { found: Found; run: Run; at: Point; holeDiameter: number }

/** The picked hole as the run measured it. */
export type HoleExample = {
  /** Visible hole diameter, image px. */
  diameter: number
  /** The hole's color. */
  backing: { r: number; g: number; b: number }
  /** Darker or lighter than its surroundings. */
  polarity: 'dark' | 'light'
}

/** Without a backing color, `autoDetect`'s axis. */
export function findHoles(input: HoleDetectionInput): {
  proposals: HoleProposal[]
  flagged: FlaggedRegion[]
} {
  const found = input.backing ? solved(input, undefined)?.found : autoDetect(input)
  return { proposals: found?.proposals ?? [], flagged: [] }
}

/** Proposes the run whose shots the other seed runs find most often, its holes alike (at least 2, sizes within 35 % of their median); undefined when none agrees, and the user picks a hole (`apps/docs/docs/models/hole-detection.md`, "Detection without a picked hole"). */
export function autoDetect(raw: HoleDetectionInput): Found | undefined {
  // the coarse and the full pass each report from 0: only the rises count
  let seen = 0
  const input = {
    ...raw,
    // with a face no region is set, so `searchArea` adds its black area to the paper
    ...(!raw.region && !raw.face && { region: paperOutline(raw.image) }),
    onProgress: (done: number) => {
      if (done <= seen) return
      seen = done
      raw.onProgress?.(done)
    },
  }
  // the seeds are tried on a copy with holes of 12 px, the winner on the full one (16 px); print on the paper would agree in every seed run, so they keep to the core
  const ctx = prepare(input, 0.75 * WORK_DIAMETER, false)
  if (!ctx) return undefined
  const runs = runSeeds(input, ctx, seedPeaks(ctx, input.polarity))
  const printed = dropNumeralMarks(runs, ctx.prior)
  const best = chooseAgreeingRun(runs, ctx)
  const again = best && refineWinner(input, ctx, best, printed)
  ctx.progress(1)
  return again?.found ?? best?.found
}

/** The strongest blobs of the log luma per polarity, the strongest of each polarity first. */
function seedPeaks(ctx: Ctx, polarity: HoleDetectionInput['polarity']): (Peak | undefined)[] {
  const lum = logLuma(ctx)
  const sides = polarity ? [polarity] : (['dark', 'light'] as const)
  const peaks = sides.map((side) => {
    const sign = side === 'dark' ? -1 : 1
    const P = rescale(
      Float32Array.from(lum, (v) => sign * v),
      ctx.inside,
    )
    const scales = space(P, ctx.w, ctx.h, radiiOf(ctx.prior, SIGMAS))
    return peaksOf(scales, ctx.inside, ctx.prior).slice(0, AUTO_SEEDS)
  })
  return Array.from({ length: AUTO_SEEDS }, (_, k) => peaks.map((p) => p[k])).flat()
}

/** A run per seed whose strongest peaks show alike holes (at least 2 shots). */
function runSeeds(input: HoleDetectionInput, ctx: Ctx, seeds: (Peak | undefined)[]): SeedRun[] {
  const runs: SeedRun[] = []
  for (const [i, peak] of seeds.entries()) {
    if (!peak) continue
    ctx.progress(0.1 + (0.9 * i) / seeds.length)
    const at = { x: peak.x, y: peak.y }
    const got = solved(input, at, { shared: ctx, last: false, refine: false })
    if (!got || got.run.shots.length < 2) continue
    const sizes = got.run.sizes.toSorted((a, b) => a - b)
    // no sizes: NaN, as arithmetic on a missing entry has it
    const mid = sizes[sizes.length >> 1] ?? Number.NaN
    if (mid < SEED_MIN_SIZE * ctx.prior) continue
    // the strongest peaks show alike holes
    if (sizes.filter((v) => Math.abs(v / mid - 1) > 0.35).length > sizes.length / 4) continue
    runs.push({ ...got, at })
  }
  return runs
}

/** Marks in the numeral zone at three places or more over all runs are print and leave every run. */
function dropNumeralMarks(runs: SeedRun[], prior: number): boolean {
  const spots: Point[] = []
  for (const r of runs)
    for (const z of r.run.zone ?? [])
      if (!spots.some((q) => Math.hypot(q.x - z.x, q.y - z.y) <= 0.5 * prior)) spots.push(z)
  const printed = spots.length >= NUMERALS_MIN
  if (printed) for (const r of runs) r.run = { ...r.run, shots: r.run.shots.filter((q) => !r.run.zone?.includes(q)) }
  return printed
}

/** The run whose shots most other runs find again: print and stains differ from seed to seed. */
function chooseAgreeingRun(runs: SeedRun[], ctx: Ctx): (SeedRun & { score: number }) | undefined {
  const agree = (a: Run, b: Run) =>
    a.shots.filter((p) => b.shots.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= 0.5 * ctx.prior)).length
  let best: (SeedRun & { score: number }) | undefined
  for (const r of runs) {
    const score = runs.reduce((sum, o) => (o === r ? sum : sum + agree(r.run, o.run)), 0)
    // with a face the numerals no longer pad the runs, so equal agreement is common: more shots
    const tie = ctx.face && best && score === best.score && r.run.shots.length > best.run.shots.length
    if (score > 0 && (!best || score > best.score || tie)) best = { ...r, score }
  }
  return best
}

/** The winner on the full working image, with the size its strongest peaks show. */
function refineWinner(input: HoleDetectionInput, ctx: Ctx, best: SeedRun, printed: boolean) {
  const fine = prepare(input)
  return fine && solved(input, fromImage(fine, toImage(ctx, best.at)), { shared: fine, printed })
}

/** An RGB channel of a log(RGB + 8) value. */
const rgb = (v: number) => Math.min(255, Math.max(0, Math.round(Math.exp(v) - 8)))

/** `at` in image px: the color axis is the picked hole's against its ring, the size starts from its scale-space maximum (0.7 to 1.4 of `expectedHoleDiameter`) and the region's strongest peaks refine it (own rule); the pick never sets the peaks' strength reference. */
export function detectFromExample(
  input: HoleDetectionInput,
  at: Point,
): (Found & { example: HoleExample }) | undefined {
  const ctx = prepare(input)
  if (!ctx || !(Number.isFinite(at.x) && Number.isFinite(at.y))) return undefined
  const got = solved(input, fromImage(ctx, at), { shared: ctx })
  if (!got) return undefined
  const { found, run } = got
  return {
    ...found,
    example: {
      diameter: found.holeDiameter * input.pxPerM,
      backing: { r: rgb(run.mu[0]), g: rgb(run.mu[1]), b: rgb(run.mu[2]) },
      polarity: lumaOf(run.mu) < lumaOf(run.ring) ? 'dark' : 'light',
    },
  }
}

/** The options of `solved`: the working image to reuse, whether this is the last run, whether the size is refined. */
type Solve = {
  shared?: Ctx
  last?: boolean
  refine?: boolean
  /** The marks where the ring numerals stand are print: set from the runs of all seeds; absent: when there are three or more. */
  printed?: boolean
}

/** Sizes the hole, runs the pipeline and maps the shots to the image; undefined without a result. */
function solved(
  input: HoleDetectionInput,
  at: Point | undefined,
  { shared, last = true, refine = true, printed }: Solve = {},
): { found: Found; run: Run; holeDiameter: number } | undefined {
  const ctx = shared ?? prepare(input)
  if (!ctx) return undefined
  const sized = estimateHoleSize(ctx, seedOf(at, input.backing), refine)
  if (!sized) return undefined
  const { holeDiameter } = sized
  // A seed on a filled area's light holes may find only the area at the seeds' scale, so the seed runs keep it.
  const run = last ? { ...sized.run, shots: sized.run.shots.filter((q) => !sized.run.filled?.includes(q)) } : sized.run
  const { marks, zone } = dropPrintMarks(ctx, run, printed)
  const found = foundOf(ctx, input, marks, holeDiameter)
  if (last) ctx.progress(1)
  return { found, run: { ...run, shots: marks.map((m) => m.shot), zone }, holeDiameter }
}

/** The pick, or the backing color in log RGB without a pick. */
function seedOf(at: Point | undefined, backing: HoleDetectionInput['backing']): Seed {
  return at || !backing ? { at } : { mu: [Math.log(backing.r + 8), Math.log(backing.g + 8), Math.log(backing.b + 8)] }
}

/** The run's marks as proposals in image px, and its hole diameter in m. */
function foundOf(
  ctx: Ctx,
  input: HoleDetectionInput,
  marks: { shot: HoleProposal; c: Point }[],
  holeDiameter: number,
): Found {
  return {
    // on a face without a drawn region the region is the paper: a flier on it is a shot
    proposals: toProposals(ctx, marks, holeDiameter, input.fliers ?? (!!ctx.face && !input.region)),
    flagged: [],
    holeDiameter: (holeDiameter * ctx.blockSize) / input.pxPerM / (input.holeScale ?? 1),
  }
}

/** `holeDiameter` in work px, clamped to `SIZE_MIN` to `SIZE_MAX` of the prior, then once by the run's strongest peaks. */
function estimateHoleSize(ctx: Ctx, seed: Seed, refine: boolean): { run: Run; holeDiameter: number } | undefined {
  const lo = SIZE_MIN * ctx.prior
  const hi = SIZE_MAX * ctx.prior
  let holeDiameter = ctx.prior
  if (seed.at) {
    const first = pickedSize(ctx, seed, holeDiameter)
    if (first === undefined) return undefined
    holeDiameter = clamp(first, lo, hi)
  }
  ctx.progress(0.3)
  const run = pipeline(ctx, holeDiameter, seed)
  if (!run) return undefined
  return refine ? resized(ctx, seed, { run, holeDiameter }, [lo, hi]) : { run, holeDiameter }
}

/** The run again at the size the first run's peaks show, when it differs by more than 12 %. */
function resized(
  ctx: Ctx,
  seed: Seed,
  first: { run: Run; holeDiameter: number },
  [lo, hi]: [number, number],
): { run: Run; holeDiameter: number } {
  const refined = clamp(first.run.size, lo, hi)
  if (!(Math.abs(refined / first.holeDiameter - 1) > 0.12)) return first
  const second = pipeline(ctx, refined, seed)
  const again = second && clamp(second.size, lo, hi)
  // With a face, when the new size's peaks show the old size again, the estimate moves with D and the first run stays.
  if (ctx.face && again && Math.abs(again - first.holeDiameter) < Math.abs(again - refined)) return first
  return { run: second ?? first.run, holeDiameter: refined }
}

/** Edge marks and print go: dark on the black area, light on paper, numeral-zone marks when `printed` or `NUMERALS_MIN` of them, and quarter marks standing on `NUMERALS_MIN` axes. */
function dropPrintMarks(ctx: Ctx, run: Run, printed: boolean | undefined) {
  const dark = lumaOf(run.mu) < lumaOf(run.ring)
  // a line that meets the photo's edge leaves a blob there
  const [lo, hiX, hiY] = [ctx.prior / 2, ctx.w - 1 - ctx.prior / 2, ctx.h - 1 - ctx.prior / 2]
  let marks = run.shots
    .filter((s) => s.x >= lo && s.y >= lo && s.x <= hiX && s.y <= hiY)
    .map((shot) => ({ shot, c: toImage(ctx, shot) }))
    .filter(({ shot, c }) => !(ctx.face?.black(c) === dark && shot.confidence < PRINT_CONFIDENCE))
  const roll = numeralRoll(ctx.face, marks)
  const numerals = printAmong(
    ctx,
    marks.filter(({ c }) => ctx.face?.numeral?.(c, roll)),
  )
  const zone = numerals.map((m) => m.shot)
  if (printed || numerals.length >= NUMERALS_MIN) marks = marks.filter((m) => !numerals.includes(m))
  const quarter = printAmong(
    ctx,
    marks.filter(({ c }) => ctx.face?.quarter?.(c, roll)),
  )
  const axes = new Set(quarter.map(({ c }) => quarterTurn(ctx.face, c, roll)))
  if (axes.size >= NUMERALS_MIN) marks = marks.filter((m) => !quarter.includes(m))
  return { marks, zone }
}

/** The quarter turns (0 to 3) from the face's x axis, turned by `roll`, to the direction of `c`. */
function quarterTurn(face: FaceLabel | undefined, c: Point, roll: number): number {
  const turn = Math.round(((face?.polar?.(c).angle ?? 0) - roll) / (Math.PI / 2))
  return ((turn % 4) + 4) % 4
}

/** A mark above `HOLE_ON_PRINT` times the group's lower median but within a hole's size is a hole on the print; a larger part is merged print. */
function printAmong<T extends { shot: HoleProposal }>(ctx: Ctx, group: readonly T[]): T[] {
  if (!group.length) return []
  const sizes = group.map((m) => m.shot.diameter).toSorted((a, b) => a - b)
  const alike = HOLE_ON_PRINT * nth(sizes, (sizes.length - 1) >> 1)
  return group.filter((m) => m.shot.diameter <= alike || m.shot.diameter > SIZE_MAX * ctx.prior)
}

/** The angle most numeral-zone marks share, when `NUMERALS_MIN` do and two stand at one radius (within 3 %) on two axes as ring numerals do; else 0. */
function numeralRoll(face: FaceLabel | undefined, marks: readonly { c: Point }[]): number {
  const { numeral, quarter, polar } = face ?? {}
  if (!(numeral || quarter) || !polar) return 0
  const q = Math.PI / 2
  // the axes repeat every quarter turn
  const offset = (a: number) => a - Math.round(a / q) * q
  const apart = (a: number, b: number) => Math.abs(offset(a - b))
  const turned = marks.map(({ c }) => ({ c, ...polar(c) })).map((m) => ({ ...m, a: offset(m.angle) }))
  const rollOf = (zone: (p: Point, roll: number) => boolean): number | undefined => {
    const cands = turned.filter((m) => zone(m.c, m.a))
    const paired = (group: typeof cands) =>
      group.some((m) =>
        group.some(
          (o) =>
            Math.abs(o.radius / m.radius - 1) <= 0.03 &&
            Math.abs(((o.angle - m.angle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) >= q / 2,
        ),
      )
    let [roll, most] = [undefined as number | undefined, NUMERALS_MIN - 1]
    for (const m of cands) {
      const group = cands.filter((o) => apart(o.a, m.a) <= ROLL_SPREAD)
      if (group.length > most && paired(group)) [roll, most] = [m.a, group.length]
    }
    return roll
  }
  // the quarter marks give the turn of a face whose numerals do not
  return (numeral && rollOf(numeral)) ?? (quarter && rollOf(quarter)) ?? 0
}

/** Most confident first; strays dropped unless `fliers`, where a flier is a shot. */
function toProposals(
  ctx: Ctx,
  marks: { shot: HoleProposal; c: Point }[],
  holeDiameter: number,
  fliers: boolean,
): HoleProposal[] {
  const out: HoleProposal[] = []
  for (const { shot, c } of marks)
    if (ctx.within(c)) out.push({ ...shot, ...c, diameter: shot.diameter * ctx.blockSize })
  out.sort((a, b) => b.confidence - a.confidence)
  return fliers ? out : dropStrays(out, holeDiameter * ctx.blockSize)
}

/** Image px of the working point `p`, and back. */
const toImage = (ctx: Ctx, p: Point): Point => ({
  x: ctx.x0 + p.x * ctx.blockSize + (ctx.blockSize - 1) / 2,
  y: ctx.y0 + p.y * ctx.blockSize + (ctx.blockSize - 1) / 2,
})
const fromImage = (ctx: Ctx, p: Point): Point => ({
  x: (p.x - ctx.x0 - (ctx.blockSize - 1) / 2) / ctx.blockSize,
  y: (p.y - ctx.y0 - (ctx.blockSize - 1) / 2) / ctx.blockSize,
})

/** The working image of the region with its margin, searched `beyond` its core or not; undefined when the region is off the photo. */
function prepare(input: HoleDetectionInput, work = WORK_DIAMETER, beyond = true): Ctx | undefined {
  const { image, minContrast = 0.15 } = input
  const { holePx, area } = validateInput(input)
  // the region plus a margin that holds the ring of a hole at its edge, averaged to ~16 px holes
  const { x0, y0, x1, y1 } = cropBox(area.points, 3 * holePx, image)
  if (x1 <= x0 || y1 <= y0) return undefined
  const s = workBlockSize(holePx, x1 - x0, y1 - y0, work)
  const w = Math.ceil((x1 - x0) / s)
  const h = Math.ceil((y1 - y0) / s)
  const grid = { x0, y0, s, w, h }
  const ctx: Ctx = {
    w,
    h,
    blockSize: s,
    x0,
    y0,
    logRgb: blockAverageLogRgb(image, { x0, y0, x1, y1 }, { s, w, h }),
    inside: insideMask(area.core, grid),
    within: area.within,
    prior: holePx / s,
    keep: clamp((KEEP * minContrast) / 0.15, 0.05, 0.9),
    contrast: (MIN_SEP * minContrast) / 0.15,
    progress: (done) => input.onProgress?.(done),
  }
  if (beyond && area.within !== area.core)
    ctx.beyond = insideMask(area.within, grid).map((v, j) => (v && !ctx.inside[j] ? 1 : 0))
  if (input.face) {
    ctx.face = input.face
    ctx.blackMask = faceClassMask(ctx, input.face)
  }
  ctx.progress(0.05)
  return ctx
}

/** The hole diameter in image px and the search area; a RangeError or Error for invalid input. */
function validateInput(input: HoleDetectionInput): { holePx: number; area: SearchArea } {
  checkScales(input)
  const { pxPerM, expectedHoleDiameter, holeScale = 1 } = input
  const holePx = expectedHoleDiameter * pxPerM * holeScale
  if (!(holePx >= 4)) throw new Error('The hole must be at least 4 px across')
  return { holePx, area: searchArea(input) }
}

/** The points whose box a run crops (image px), whether a mark at a point is kept, and the core that seeds a run and sets its references. */
type SearchArea = { points: Point[]; within: (p: Point) => boolean; core: (p: Point) => boolean }

/** The region; else the paper, with a face also its black area, so a hole outside the rings is a miss, while the face's part of it is the core. A paper hull leaving 5 % of the black out is a lit patch, not the sheet: the face's outline is the area. An Error or RangeError for an invalid region or outline. */
export function searchArea({ image, region, face }: HoleDetectionInput): SearchArea {
  const poly = polygonOf(region ?? paperOutline(image))
  const inPoly = (p: Point) => insidePolygon(p, poly)
  if (region || !face) return { points: poly, within: inPoly, core: inPoly }
  const outline = polygonOf(face.outline)
  const onFace = (p: Point) => insidePolygon(p, outline)
  if (leavesBlackOut(face, poly, image)) return { points: outline, within: onFace, core: onFace }
  const within = (p: Point) => inPoly(p) || face.black(p)
  return { points: [...poly, ...outline], within, core: (p) => onFace(p) && within(p) }
}

/** `r` as a polygon; an Error for fewer than 3 points, a RangeError for one not finite. */
function polygonOf(r: Region): Point[] {
  const poly = 'width' in r ? rectangle(r) : [...r]
  if (poly.length < 3) throw new Error('A region needs at least 3 points')
  if (!poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)))
    throw new RangeError('The region points must be finite')
  return poly
}

/** Points per side of the grid over the face's outline that samples its black area. */
const BLACK_GRID = 64

/** More than 5 % of the face's black area on the photo off `paper`. */
function leavesBlackOut(face: FaceLabel, paper: Point[], image: RgbaImage): boolean {
  const { x0, y0, x1, y1 } = cropBox(face.outline, 0, image)
  let [black, out] = [0, 0]
  for (let i = 0; i < BLACK_GRID; i++)
    for (let j = 0; j < BLACK_GRID; j++) {
      const p = { x: x0 + ((i + 0.5) * (x1 - x0)) / BLACK_GRID, y: y0 + ((j + 0.5) * (y1 - y0)) / BLACK_GRID }
      if (face.black(p)) [black, out] = [black + 1, out + (insidePolygon(p, paper) ? 0 : 1)]
    }
  return out > 0.05 * black
}

/** A RangeError for an image other than width x height RGBA pixels, a scale that is not finite or a backing channel outside 0 to 255. */
export function checkScales(input: HoleDetectionInput): void {
  const { image, pxPerM, expectedHoleDiameter, minContrast = 0.15, holeScale = 1, backing } = input
  if (
    !Number.isInteger(image.width) ||
    !Number.isInteger(image.height) ||
    image.data.length !== image.width * image.height * 4
  )
    throw new RangeError('The image must hold width x height RGBA pixels')
  if (![pxPerM, expectedHoleDiameter, holeScale, minContrast].every(Number.isFinite))
    throw new RangeError('Scale, bullet diameter, hole scale and contrast must be finite')
  if (backing && ![backing.r, backing.g, backing.b].every((c) => c >= 0 && c <= 255))
    throw new RangeError('A backing color channel must be a number from 0 to 255')
}

/** The bounding box of `poly` grown by `margin`, whole px, cut at the image edge. */
export function cropBox(
  poly: Point[],
  margin: number,
  image: RgbaImage,
): { x0: number; y0: number; x1: number; y1: number } {
  return {
    x0: clamp(Math.floor(Math.min(...poly.map((p) => p.x)) - margin), 0, image.width),
    y0: clamp(Math.floor(Math.min(...poly.map((p) => p.y)) - margin), 0, image.height),
    x1: clamp(Math.ceil(Math.max(...poly.map((p) => p.x)) + margin), 0, image.width),
    y1: clamp(Math.ceil(Math.max(...poly.map((p) => p.y)) + margin), 0, image.height),
  }
}

/** Planar log(mean RGB + 8) over `s` x `s` blocks of the crop, `w` x `h` blocks. */
function blockAverageLogRgb(
  image: RgbaImage,
  { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number },
  { s, w, h }: { s: number; w: number; h: number },
): Float32Array {
  const n = w * h
  const sum = new Float32Array(3 * n)
  const count = new Float32Array(n)
  for (let y = y0; y < y1; y++) {
    const row = Math.floor((y - y0) / s) * w
    for (let x = x0; x < x1; x++) {
      const i = (y * image.width + x) * 4
      const j = row + Math.floor((x - x0) / s)
      sum[j] = f32(sum, j) + u8(image.data, i)
      sum[n + j] = f32(sum, n + j) + u8(image.data, i + 1)
      sum[2 * n + j] = f32(sum, 2 * n + j) + u8(image.data, i + 2)
      count[j] = f32(count, j) + 1
    }
  }
  for (let c = 0; c < 3; c++)
    for (let j = 0; j < n; j++) sum[c * n + j] = Math.log(f32(sum, c * n + j) / f32(count, j) + 8)
  return sum
}

/** 1 for a block whose middle is `within` the area, else 0. */
function insideMask(
  within: (p: Point) => boolean,
  { x0, y0, s, w, h }: { x0: number; y0: number; s: number; w: number; h: number },
): Uint8Array {
  const n = w * h
  const inside = new Uint8Array(n)
  for (let j = 0; j < n; j++)
    inside[j] = within({ x: x0 + (j % w) * s + (s - 1) / 2, y: y0 + Math.floor(j / w) * s + (s - 1) / 2 }) ? 1 : 0
  return inside
}

/** 1 for a block on the black area of the printed face, else 0. */
function faceClassMask(ctx: Ctx, face: FaceLabel): Uint8Array {
  const { w, h } = ctx
  const mask = new Uint8Array(w * h)
  for (let j = 0; j < w * h; j++) mask[j] = face.black(toImage(ctx, { x: j % w, y: Math.floor(j / w) })) ? 1 : 0
  return mask
}

/** The hole diameter at the strongest wide-scale peak within one D of the pick, or undefined. */
function pickedSize(ctx: Ctx, seed: Seed, holeDiameter: number): number | undefined {
  // a disc that fits the smallest hole allowed, as the size is not known yet
  const axis = axisOf(ctx, holeDiameter, seed, DISC * SIZE_MIN * holeDiameter)
  if (!axis || !seed.at) return undefined
  // the scales of the pick only: a window of 2.5 D around it
  const reach = Math.ceil(2.5 * holeDiameter)
  const x0 = Math.max(0, Math.floor(seed.at.x) - reach)
  const y0 = Math.max(0, Math.floor(seed.at.y) - reach)
  const win = {
    x0,
    y0,
    w: Math.min(ctx.w, Math.floor(seed.at.x) + reach + 1) - x0,
    h: Math.min(ctx.h, Math.floor(seed.at.y) + reach + 1) - y0,
  }
  // a pick outside the working image has no window
  if (win.w < 3 || win.h < 3) return undefined
  const scales = space(project(ctx, axis, win), win.w, win.h, radiiOf(holeDiameter, WIDE))
  const at = seed.at
  const peaks = peaksOf(scales, new Uint8Array(win.w * win.h).fill(1), holeDiameter).filter(
    (p) => Math.hypot(p.x + x0 - at.x, p.y + y0 - at.y) <= holeDiameter,
  )
  const [first] = peaks
  return first ? D_OVER_SIGMA * first.sigma : undefined
}

/** Calls `f` with the index of every pixel of a `w` x `h` image within `r` of `p`. */
function around({ w, h }: { w: number; h: number }, p: Peak, r: number, f: (i: number) => void) {
  for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(h - 1, Math.ceil(p.y + r)); y++)
    for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(w - 1, Math.ceil(p.x + r)); x++)
      if ((x - p.x) ** 2 + (y - p.y) ** 2 <= r * r) f(y * w + x)
}

/** `holeDiameter` in work px; the strength and contrast references are the median of the region's 5 strongest peaks, never the picked hole. */
function pipeline(ctx: Ctx, holeDiameter: number, seed: Seed): Run | undefined {
  const { w, h, inside } = ctx
  const axis = axisOf(ctx, holeDiameter, seed)
  if (!axis) return undefined
  const P = project(ctx, axis)
  const run: Run = { shots: [], size: holeDiameter, sizes: [], mu: axis.mu, ring: axis.ring }
  const hat = topHat(P, w, h, holeDiameter)
  const contrast = (p: Peak) => {
    let [sum, n] = [0, 0]
    around(ctx, p, 0.25 * holeDiameter, (i) => {
      sum += f32(hat, i)
      n++
    })
    return n ? sum / n : 0
  }
  // only peaks that stand out from their surroundings count: noise is no reference
  const standsOut = (p: Peak) => contrast(p) >= FLOOR
  const scales = space(P, w, h, radiiOf(holeDiameter, WIDE))
  // the first scales of the set, `SIGMAS`, find the peaks; all of them size the holes
  const found = (area: Uint8Array) =>
    peaksOf(scales, area, holeDiameter, radiiOf(holeDiameter, SIGMAS).length).filter(standsOut)
  const core = found(inside)
  if (!core.length) return run
  ctx.progress(0.6)
  const top = core.slice(0, 5)
  const r5 = median1(top.map((p) => p.response))
  const threshold = HAT * median1(top.map(contrast))
  const far = (p: Peak) => core.every((q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 >= (NMS * holeDiameter) ** 2)
  const beyond = ctx.beyond ? found(ctx.beyond).filter(far) : []
  const peaks = [...core, ...beyond].toSorted((a, b) => b.response - a.response)
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) mask[i] = f32(hat, i) > threshold && (inside[i] || ctx.beyond?.[i]) ? 1 : 0
  const parts = components(mask, w, h)
  const depth = distanceSquared(mask, w, h, 0)
  const masks = { mask, depth, parts }
  const kept = testPeaks(peaks, masks, { w, h, keep: ctx.keep, r5, holeDiameter })
  dropBeyondPrint(ctx, kept, parts)
  run.sizes = estimateSize(kept, scales, w)
  run.size = run.sizes.length ? median1(run.sizes) : holeDiameter
  Object.assign(run, shotsFromParts(kept, masks, { r5, holeDiameter, w }))
  return run
}

/** The hole mask, its squared distance to the nearest pixel off it, and its parts. */
type Masks = { mask: Uint8Array; depth: Float64Array; parts: number[][] }

/** Top-hat of `P` (blurred by radius 1) against its opening by a square of 2 D, on a copy shrunk by `OPEN_SHRINK`. */
function topHat(P: Float32Array, w: number, h: number, holeDiameter: number): Float32Array {
  const smooth = new Float32Array(w * h)
  boxBlur(P, { w, h, r: 1 }, new Float32Array(w * h), smooth)
  // the background changes slowly, so the opening runs on a copy shrunk by OPEN_SHRINK
  const f = OPEN_SHRINK
  const [w2, h2] = [Math.ceil(w / f), Math.ceil(h / f)]
  const small = new Float32Array(w2 * h2)
  const cells = { w, h, f }
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) small[y * w2 + x] = cellMean(smooth, cells, x, y)
  const opened = open(small, w2, h2, Math.max(1, Math.round(holeDiameter / f)))
  return smooth.map((v, i) => v - f32(opened, Math.floor(Math.floor(i / w) / f) * w2 + Math.floor((i % w) / f)))
}

/** The mean of the `f` x `f` cell (x, y) of a `w` x `h` image, cut at its edge. */
function cellMean(src: Float32Array, { w, h, f }: { w: number; h: number; f: number }, x: number, y: number): number {
  let [sum, n] = [0, 0]
  for (let v = y * f; v < Math.min(h, (y + 1) * f); v++)
    for (let u = x * f; u < Math.min(w, (x + 1) * f); u++) {
      sum += f32(src, v * w + u)
      n++
    }
  return sum / n
}

/** Strongest first until one is under `keep` of `r5`; kept peaks by their part of `mask`. */
function testPeaks(
  peaks: Peak[],
  { mask, depth, parts }: Masks,
  o: { w: number; h: number; keep: number; r5: number; holeDiameter: number },
): Map<number, Peak[]> {
  const { w, h, holeDiameter } = o
  const label = new Int32Array(w * h).fill(-1)
  parts.forEach((c, k) => {
    for (const i of c) label[i] = k
  })
  const kept = new Map<number, Peak[]>()
  for (const p of peaks) {
    if (p.response < o.keep * o.r5) break
    let [deep, at] = [0, -1]
    around(o, p, 0.3 * holeDiameter, (i) => {
      if (mask[i] && f64(depth, i) > deep) [deep, at] = [f64(depth, i), i]
    })
    if (at < 0 || Math.sqrt(deep) < INSCRIBED * holeDiameter) continue
    let [filled, total] = [0, 0]
    around(o, p, 0.5 * holeDiameter, (i) => {
      total++
      filled += u8(mask, i)
    })
    if (filled < FILL * total) continue
    const part = i32(label, at)
    kept.set(part, [...(kept.get(part) ?? []), p])
  }
  return kept
}

/** Outside the rings a miss stands alone: print, pasters, tape, staples and the paper's edge make long or merged parts, which leave `kept`; a part with a peak on the target stays. */
function dropBeyondPrint({ beyond, w }: Ctx, kept: Map<number, Peak[]>, parts: number[][]): void {
  if (!beyond) return
  for (const [k, list] of kept)
    if (
      list.every((p) => beyond[Math.round(p.y) * w + Math.round(p.x)]) &&
      (list.length > 1 || !(axisRatio(nth(parts, k), w) <= ROUND))
    )
      kept.delete(k)
}

/** Long over short axis of the ellipse with the second moments of `part`. */
function axisRatio(part: readonly number[], w: number): number {
  let [sx, sy, sxx, syy, sxy] = [0, 0, 0, 0, 0]
  for (const i of part) {
    const [x, y] = [i % w, Math.floor(i / w)]
    ;[sx, sy, sxx, syy, sxy] = [sx + x, sy + y, sxx + x * x, syy + y * y, sxy + x * y]
  }
  const n = part.length
  const [a, b, c] = [sxx / n - (sx / n) ** 2, syy / n - (sy / n) ** 2, sxy / n - (sx / n) * (sy / n)]
  const spread = Math.hypot((a - b) / 2, c)
  return Math.sqrt(((a + b) / 2 + spread) / ((a + b) / 2 - spread))
}

/** The hole diameters (work px) at the scale-space maxima of the 5 strongest kept peaks over the wide set of scales. */
function estimateSize(kept: Map<number, Peak[]>, scales: Space, w: number): number[] {
  return [...kept.values()]
    .flat()
    .toSorted((a, b) => b.response - a.response)
    .slice(0, 5)
    .map((p) => D_OVER_SIGMA * sigmaAt(scales, Math.round(p.y) * w + Math.round(p.x)))
}

/** A part far larger than its holes is print; `filled` marks a print area thicker than a hole that `enclosesHoles`. */
function shotsFromParts(
  kept: Map<number, Peak[]>,
  { parts, depth }: Masks,
  { r5, holeDiameter, w }: { r5: number; holeDiameter: number; w: number },
): { shots: HoleProposal[]; filled: HoleProposal[] } {
  const shots: HoleProposal[] = []
  const filled: HoleProposal[] = []
  let clusterId = 0
  for (const [k, list] of kept) {
    const part = nth(parts, k)
    const diameter = Math.sqrt((4 * part.length) / (Math.PI * list.length))
    // print: a part with far more area than its peaks have holes
    if (diameter > MAX_PART * holeDiameter) continue
    const print = part.some((i) => f64(depth, i) > (THICK * holeDiameter) ** 2) && enclosesHoles(part, w, holeDiameter)
    for (const p of list) {
      const shot = {
        x: p.x,
        y: p.y,
        confidence: clamp(p.response / r5, 0, 1),
        clusterSize: list.length,
        clusterId,
        diameter,
      }
      shots.push(shot)
      if (print) filled.push(shot)
    }
    clusterId++
  }
  return { shots, filled }
}

/** At least one enclosed area of a hole's size and none larger: a print line around paper encloses more. */
function enclosesHoles(part: readonly number[], w: number, holeDiameter: number): boolean {
  let [x0, y0, x1, y1] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, -1, -1]
  for (const i of part) {
    const [x, y] = [i % w, Math.floor(i / w)]
    ;[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
  }
  const [bw, bh] = [x1 - x0 + 1, y1 - y0 + 1]
  // 1: the part, 2: reached from the edge
  const box = new Uint8Array(bw * bh)
  for (const i of part) box[(Math.floor(i / w) - y0) * bw + (i % w) - x0] = 1
  fillFromEdges(box, bw, bh)
  const across = components(
    box.map((v) => (v ? 0 : 1)),
    bw,
    bh,
  ).map((c) => Math.sqrt((4 * c.length) / Math.PI) / holeDiameter)
  return across.some((d) => d >= SIZE_MIN) && across.every((d) => d <= SIZE_MAX)
}

/** Sets to 2 the 0 pixels of the `bw` x `bh` box that a 4-connected fill from its edge reaches. */
function fillFromEdges(box: Uint8Array, bw: number, bh: number): void {
  const stack: number[] = []
  const visit = (j: number) => {
    if (box[j]) return
    box[j] = 2
    stack.push(j)
  }
  for (let x = 0; x < bw; x++) {
    visit(x)
    visit((bh - 1) * bw + x)
  }
  for (let y = 0; y < bh; y++) {
    visit(y * bw)
    visit(y * bw + bw - 1)
  }
  for (let j = stack.pop(); j !== undefined; j = stack.pop()) {
    const x = j % bw
    if (x > 0) visit(j - 1)
    if (x < bw - 1) visit(j + 1)
    if (j >= bw) visit(j - bw)
    if (j < (bh - 1) * bw) visit(j + bw)
  }
}

/** Own rule: farther than 4 median nearest distances plus 2 hole diameters is print, a stain or background, not a flier or a second group. */
function dropStrays(list: HoleProposal[], holePx: number): HoleProposal[] {
  if (list.length < 4) return list
  const nearest = list.map((p) => Math.min(...list.filter((q) => q !== p).map((q) => Math.hypot(q.x - p.x, q.y - p.y))))
  const m = nth(
    nearest.toSorted((a, b) => a - b),
    nearest.length >> 1,
  )
  return list.filter((_, i) => nth(nearest, i) <= 4 * m + 2 * holePx)
}
