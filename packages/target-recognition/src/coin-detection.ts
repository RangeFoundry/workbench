/** Euro coin detector: finds metallic elliptical coins on target paper and classifies them by color and bimetal ring. */
import {
  type Ellipse,
  ellipsePoint,
  meanRadius,
  type Point,
  ransacEllipse,
} from '@rangefoundry/shot-groups'
import { nth, seededUniforms } from '@rangefoundry/statistics'
import {
  type ColorGrid,
  colorGridToImage,
  type ForegroundPart,
  foregroundParts,
  paperScaleHint,
  sampleRgb,
} from './foreground-grid.ts'
import type { RgbaImage } from './image.ts'
import { clamp, median1, upperMedian } from './raster-ops.ts'
import {
  EURO_COINS,
  type EuroCoinId,
  type EuroCoinSpec,
  ellipseSquareCorners,
  type ReferenceObjectChoice,
  type ReferenceObjectFit,
} from './reference-types.ts'

type Rgb = [number, number, number]

type ColorStats = {
  r: number
  g: number
  b: number
  luma: number
  yellow: number
  red: number
  sat: number
}

/** Finds the best Euro coin candidate on the target plane; undefined when none stands out cleanly. */
export function findCoin(
  image: RgbaImage,
  grid: ColorGrid,
  paper?: readonly Point[],
): ReferenceObjectFit | undefined {
  const area = grid.width * grid.height
  const parts = foregroundParts(grid, {
    thresholds: [22, 34, 50, 72, 100],
    minArea: Math.max(80, Math.round(0.0004 * area)),
    maxArea: Math.round(0.14 * area),
  })
  const coarse = collectCoarseEllipses(parts, grid)
  const hint = paperScaleHint(paper, image.width, image.height)
  let best: ReferenceObjectFit | undefined
  for (const cand of coarse) {
    const refined = refineColorEllipse(image, cand.ellipse)
    if (!refined) continue
    const fit = classifyCoin(image, refined, hint)
    if (fit && (!best || fit.score > best.score)) best = fit
  }
  return best
}

/** Fits coarse ellipses to compact foreground parts and keeps distinct candidates, best first. */
function collectCoarseEllipses(
  parts: readonly ForegroundPart[],
  grid: ColorGrid,
): Array<{ ellipse: Ellipse; score: number }> {
  const rnd = seededUniforms(19)
  const out: Array<{ ellipse: Ellipse; score: number }> = []
  for (const p of parts) {
    const cand = fitCoarseEllipse(p, grid, rnd)
    if (!cand) continue
    const existing = out.find((o) => sameEllipse(o.ellipse, cand.ellipse))
    if (!existing) out.push(cand)
    else if (cand.score > existing.score) Object.assign(existing, cand)
  }
  return out.toSorted((a, b) => b.score - a.score).slice(0, 6)
}

function fitCoarseEllipse(
  p: ForegroundPart,
  grid: ColorGrid,
  rnd: () => number,
): { ellipse: Ellipse; score: number } | undefined {
  if (!(p.l2 > 0) || Math.sqrt(p.l2 / p.l1) < 0.7) return undefined
  const r0 = Math.sqrt(p.area / Math.PI)
  const step = Math.max(1, Math.floor(p.outline.length / 240))
  const sparse = p.outline.filter((_, i) => i % step === 0)
  const fit = ransacEllipse(
    sparse,
    {
      tolerance: Math.max(1, 0.018 * r0),
      minPoints: Math.ceil(0.55 * sparse.length),
      rounds: 60,
      accept: (e) => e.semiMinor / e.semiMajor >= 0.7 && meanRadius(e) >= 5,
    },
    rnd,
  )
  if (!fit) return undefined
  const el = fit.ellipse
  const fill = p.area / (Math.PI * el.semiMajor * el.semiMinor)
  const inlierShare = fit.inliers.length / sparse.length
  const relRms = fit.rms / meanRadius(el)
  if (fill < 0.82 || fill > 1.18 || inlierShare < 0.72 || relRms > 0.03) return undefined
  const c = colorGridToImage(grid, { x: el.centreX, y: el.centreY })
  return {
    ellipse: {
      centreX: c.x,
      centreY: c.y,
      semiMajor: el.semiMajor * grid.blockSize,
      semiMinor: el.semiMinor * grid.blockSize,
      angle: el.angle,
    },
    score: inlierShare * Math.exp(-relRms / 0.015),
  }
}

function sameEllipse(a: Ellipse, b: Ellipse): boolean {
  const r = meanRadius(a)
  return (
    Math.hypot(a.centreX - b.centreX, a.centreY - b.centreY) < 0.18 * r &&
    Math.abs(meanRadius(b) / r - 1) < 0.18
  )
}

/** Refines the coin boundary on full-resolution RGB rays by color distance from the local outer paper. */
function refineColorEllipse(
  image: RgbaImage,
  start: Ellipse,
): { ellipse: Ellipse; support: number; relRms: number } | undefined {
  const r = meanRadius(start)
  if (r < 12) return undefined
  const span = Math.max(6, 0.14 * r)
  const rays = 180
  const pts: Point[] = []
  for (let k = 0; k < rays; k++) {
    const p = colorEdgeAlongRay(image, start, (2 * Math.PI * k) / rays, span)
    if (p) pts.push(p)
  }
  if (pts.length < 0.55 * rays) return undefined
  const fit = ransacEllipse(
    pts,
    {
      tolerance: Math.max(0.8, 0.008 * r),
      minPoints: Math.floor(0.55 * pts.length),
      rounds: 80,
      accept: (e) => e.semiMinor / e.semiMajor >= 0.72 && e.semiMajor >= 14,
    },
    seededUniforms(23),
  )
  if (!fit) return undefined
  const support = fit.inliers.length / rays
  const relRms = fit.rms / meanRadius(fit.ellipse)
  if (support < 0.62 || relRms > 0.02) return undefined
  return { ellipse: fit.ellipse, support, relRms }
}

/** Subpixel crossing along one outward ellipse normal where RGB distance from local paper drops through half contrast. */
function colorEdgeAlongRay(
  image: RgbaImage,
  start: Ellipse,
  t: number,
  span: number,
): Point | undefined {
  const [cs, sn] = [Math.cos(start.angle), Math.sin(start.angle)]
  const nx = (Math.cos(t) * cs) / start.semiMajor - (Math.sin(t) * sn) / start.semiMinor
  const ny = (Math.cos(t) * sn) / start.semiMajor + (Math.sin(t) * cs) / start.semiMinor
  const nl = Math.hypot(nx, ny)
  const [dx, dy] = [nx / nl, ny / nl]
  const p0 = ellipsePoint(start, t)
  const bg = sampleOuterRay(image, p0, [dx, dy], span)
  if (!bg) return undefined
  const distAt = (o: number) => {
    const [rv, gv, bv] = sampleRgb(image, p0.x + dx * o, p0.y + dy * o)
    return Math.hypot(rv - bg[0], gv - bg[1], bv - bg[2])
  }
  const crossing = findDownwardCrossing(distAt, span)
  return crossing === undefined ? undefined : { x: p0.x + dx * crossing, y: p0.y + dy * crossing }
}

function sampleOuterRay(
  image: RgbaImage,
  p0: Point,
  dir: [number, number],
  span: number,
): Rgb | undefined {
  const [rs, gs, bs]: [number[], number[], number[]] = [[], [], []]
  for (let o = 0.55 * span; o <= span; o += 0.75) {
    const [x, y] = [p0.x + dir[0] * o, p0.y + dir[1] * o]
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return undefined
    const [rv, gv, bv] = sampleRgb(image, x, y)
    rs.push(rv)
    gs.push(gv)
    bs.push(bv)
  }
  return rs.length >= 3 ? [upperMedian(rs), upperMedian(gs), upperMedian(bs)] : undefined
}

function findDownwardCrossing(distAt: (o: number) => number, span: number): number | undefined {
  const inner: number[] = []
  const outer: number[] = []
  for (let o = -span; o <= -0.45 * span; o += 0.75) inner.push(distAt(o))
  for (let o = 0.55 * span; o <= span; o += 0.75) outer.push(distAt(o))
  const [hi, lo] = [upperMedian(inner), upperMedian(outer)]
  if (hi - lo < 22) return undefined
  const mid = (hi + lo) / 2
  const step = 0.25
  let found: number | undefined
  let prev = distAt(-span)
  for (let o = -span + step; o <= span; o += step) {
    const v = distAt(o)
    if (prev >= mid && v < mid && outsideLow(distAt, o, span, mid)) {
      const cand = o - step + ((prev - mid) / (prev - v)) * step
      if (found === undefined || Math.abs(cand) < Math.abs(found)) found = cand
    }
    prev = v
  }
  return found
}

/** Ensures the paper side stays below half contrast so a thin dark ring line is not taken for the coin rim. */
function outsideLow(distAt: (o: number) => number, o: number, span: number, mid: number): boolean {
  let [below, total] = [0, 0]
  for (let q = o; q <= Math.min(span, o + span / 2); q += 0.5) {
    total++
    if (distAt(q) <= mid) below++
  }
  return below >= 0.7 * total
}

/** Samples median RGB in an annular band of normalized ellipse radii `[r0, r1]`. */
function bandRgb(image: RgbaImage, e: Ellipse, r0: number, r1: number): Rgb {
  const [cs, sn] = [Math.cos(e.angle), Math.sin(e.angle)]
  const [rs, gs, bs]: [number[], number[], number[]] = [[], [], []]
  for (let ir = 0; ir < 5; ir++) {
    const u = r0 + ((r1 - r0) * (ir + 0.5)) / 5
    for (let ia = 0; ia < 48; ia++) {
      const a = (2 * Math.PI * ia) / 48
      const [lx, ly] = [u * e.semiMajor * Math.cos(a), u * e.semiMinor * Math.sin(a)]
      const [x, y] = [e.centreX + cs * lx - sn * ly, e.centreY + sn * lx + cs * ly]
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue
      const [rv, gv, bv] = sampleRgb(image, x, y)
      rs.push(rv)
      gs.push(gv)
      bs.push(bv)
    }
  }
  return [median1(rs), median1(gs), median1(bs)]
}

/** White-balances `rgb` against surrounding paper `bg` and computes color indices. */
function colorStats(rgb: Rgb, bg: Rgb): ColorStats {
  const meanBg = (bg[0] + bg[1] + bg[2]) / 3
  const gain = (c: number) => clamp(c > 20 ? meanBg / c : 1, 0.75, 1.35)
  const [r, g, b] = [
    clamp(rgb[0] * gain(bg[0]), 0, 255),
    clamp(rgb[1] * gain(bg[1]), 0, 255),
    clamp(rgb[2] * gain(bg[2]), 0, 255),
  ]
  const mx = Math.max(r, g, b, 1)
  return {
    r,
    g,
    b,
    luma: 0.299 * r + 0.587 * g + 0.114 * b,
    yellow: ((r + g) / 2 - b) / mx,
    red: (r - g) / mx,
    sat: (mx - Math.min(r, g, b)) / mx,
  }
}

/** Classifies a refined ellipse by bimetal ring contrast and metallic hue; rejects matte black ink and neon print. */
function classifyCoin(
  image: RgbaImage,
  refined: { ellipse: Ellipse; support: number; relRms: number },
  paperHint: number | undefined,
): ReferenceObjectFit | undefined {
  const { ellipse, support, relRms } = refined
  const bg = bandRgb(image, ellipse, 1.15, 1.38)
  // A coin lies on light target paper, not inside a black diamond or bullseye.
  if (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2] < 105) return undefined
  const core = colorStats(bandRgb(image, ellipse, 0.08, 0.56), bg)
  const ring = colorStats(bandRgb(image, ellipse, 0.76, 0.92), bg)
  if (!metallicCoinColors(core, ring)) return undefined
  const picked = pickCoinType(core, ring, ellipse, paperHint)
  if (!picked) return undefined
  const choices = picked.order.map((id) => coinChoice(ellipse, coinById(id)))
  const top = nth(choices, 0)
  const geom = support * Math.exp(-relRms / 0.012)
  return {
    kind: 'coin',
    id: top.id,
    name: top.name,
    sure: picked.sure,
    score: clamp(picked.classBonus * geom, 0, 1),
    pxPerMm: top.pxPerMm,
    centre: { x: ellipse.centreX, y: ellipse.centreY },
    calibration: top.calibration,
    ellipse,
    choices,
  }
}

/** Rejects matte black bullseyes/holes, neutral grey pasters and hyper-saturated neon print. */
function metallicCoinColors(core: ColorStats, ring: ColorStats): boolean {
  const meanLuma = (core.luma + ring.luma) / 2
  const maxSat = Math.max(core.sat, ring.sat)
  if (meanLuma < 58 && maxSat < 0.18) return false
  if (maxSat < 0.09) return false
  return !(maxSat > 0.78 && Math.max(core.red, ring.red) > 0.36)
}

function pickCoinType(
  core: ColorStats,
  ring: ColorStats,
  ellipse: Ellipse,
  paperHint: number | undefined,
): { order: EuroCoinId[]; sure: boolean; classBonus: number } | undefined {
  const bimetal = ring.yellow - core.yellow
  if (bimetal > 0.075 && ring.yellow > 0.1 && (core.sat < ring.sat - 0.04 || core.yellow < 0.14))
    return {
      order: ['1eur', '50c', '2eur', '20c', '5c', '10c'],
      sure: bimetal > 0.1,
      classBonus: 0.95,
    }
  if (-bimetal > 0.075 && core.yellow > 0.1 && (ring.sat < core.sat - 0.04 || ring.yellow < 0.14))
    return {
      order: ['2eur', '1eur', '50c', '20c', '5c', '10c'],
      sure: -bimetal > 0.1,
      classBonus: 0.95,
    }
  return pickMonochromeCoin(core, ring, ellipse, paperHint)
}

function pickMonochromeCoin(
  core: ColorStats,
  ring: ColorStats,
  ellipse: Ellipse,
  paperHint: number | undefined,
): { order: EuroCoinId[]; sure: boolean; classBonus: number } | undefined {
  const [red, yellow, sat] = [
    (core.red + ring.red) / 2,
    (core.yellow + ring.yellow) / 2,
    (core.sat + ring.sat) / 2,
  ]
  if (yellow < 0.1 || sat < 0.12) return undefined
  const hueRatio = red / Math.max(yellow, 0.01)
  if (hueRatio >= 0.52 && red >= 0.14)
    return {
      order: ['5c', '20c', '10c', '50c', '1eur', '2eur'],
      sure: hueRatio >= 0.6,
      classBonus: 0.88,
    }
  const gold: EuroCoinId[] = ['50c', '20c', '10c']
  const approxMm = paperHint ? (2 * ellipse.semiMajor) / paperHint : undefined
  const rankedGold =
    approxMm !== undefined && approxMm >= 16 && approxMm <= 30
      ? gold.toSorted(
          (a, b) =>
            Math.abs(coinById(a).diameterMm - approxMm) -
            Math.abs(coinById(b).diameterMm - approxMm),
        )
      : gold
  return { order: [...rankedGold, '1eur', '2eur', '5c'], sure: false, classBonus: 0.72 }
}

function coinById(id: EuroCoinId): EuroCoinSpec {
  const found = EURO_COINS.find((c) => c.id === id)
  if (!found) throw new Error(`Unknown coin ${id}`)
  return found
}

function coinChoice(ellipse: Ellipse, spec: EuroCoinSpec): ReferenceObjectChoice {
  return {
    id: spec.id,
    kind: 'coin',
    name: spec.label,
    sizeMm: spec.diameterMm,
    pxPerMm: (2 * ellipse.semiMajor) / spec.diameterMm,
    calibration: {
      kind: 'rectangle',
      corners: ellipseSquareCorners(ellipse),
      widthMm: spec.diameterMm,
      heightMm: spec.diameterMm,
    },
  }
}
