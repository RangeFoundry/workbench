/** Cartridge or empty brass case detector: matches an elongated metallic silhouette lying flat against catalogue dimensions. */
import type { Point } from '@rangefoundry/shot-groups'
import { nth } from '@rangefoundry/statistics'
import {
  type ColorGrid,
  colorGridToImage,
  type ForegroundPart,
  foregroundParts,
  sampleRgb,
} from './foreground-grid.ts'
import type { RgbaImage } from './image.ts'
import { clamp, median1, upperMedian } from './raster-ops.ts'
import {
  orientedBoxCorners,
  type ReferenceCartridge,
  type ReferenceObjectChoice,
  type ReferenceObjectFit,
} from './reference-types.ts'

type Rgb = [number, number, number]

type CoarseBody = {
  centre: Point
  angle: number
  lengthPx: number
  widthPx: number
  score: number
}

type MeasuredBody = {
  centre: Point
  angle: number
  lengthPx: number
  bodyWidthPx: number
  looksLoaded: boolean
  symmetry: number
  fill: number
}

type ColumnWidth = { s: number; left: number; right: number; width: number }

/** Finds a cartridge or case lying flat on the target plane that matches one of `cartridges` (from the caliber chip). */
export function findCartridge(
  image: RgbaImage,
  grid: ColorGrid,
  cartridges: readonly ReferenceCartridge[],
): ReferenceObjectFit | undefined {
  if (!cartridges.length) return undefined
  const area = grid.width * grid.height
  const parts = foregroundParts(grid, {
    thresholds: [22, 34, 50, 72, 100],
    minArea: Math.max(80, Math.round(0.0005 * area)),
    maxArea: Math.round(0.22 * area),
  })
  const candidates = coarseCartridges(parts, grid)
  let best: ReferenceObjectFit | undefined
  for (const cand of candidates) {
    const measured = measureBody(image, cand)
    if (!measured) continue
    const fit = matchCartridges(measured, cartridges)
    if (fit && (!best || fit.score > best.score)) best = fit
  }
  return best
}

/** Filters coarse elongated components consistent with a metallic cartridge/case (rejects pens, coins, cards). */
function coarseCartridges(parts: readonly ForegroundPart[], grid: ColorGrid): CoarseBody[] {
  const out: CoarseBody[] = []
  for (const p of parts) {
    const cand = coarseBodyFromPart(p, grid)
    if (!cand) continue
    const existing = out.find(
      (o) =>
        Math.hypot(o.centre.x - cand.centre.x, o.centre.y - cand.centre.y) < 0.25 * cand.lengthPx,
    )
    if (!existing) out.push(cand)
    else if (cand.score > existing.score) Object.assign(existing, cand)
  }
  return out.toSorted((a, b) => b.score - a.score).slice(0, 6)
}

function coarseBodyFromPart(p: ForegroundPart, grid: ColorGrid): CoarseBody | undefined {
  if (!(p.l2 > 0)) return undefined
  const [ux, uy] = [Math.cos(p.angle), Math.sin(p.angle)]
  const [len, wid] = outlineExtents(p, ux, uy)
  if (wid < 4 || len < 14) return undefined
  const aspect = len / wid
  // Cartridges and cases have aspect ratios roughly 1.5 to 8.5; pens sit around 12 to 18.
  if (aspect < 1.45 || aspect > 8.8) return undefined
  const boxFill = p.area / ((len + 1) * (wid + 1))
  if (boxFill < 0.52 || boxFill > 1.02) return undefined
  return {
    centre: colorGridToImage(grid, { x: p.centreX, y: p.centreY }),
    angle: p.angle,
    lengthPx: len * grid.blockSize,
    widthPx: wid * grid.blockSize,
    score: boxFill,
  }
}

function outlineExtents(p: ForegroundPart, ux: number, uy: number): [number, number] {
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const pt of p.outline) {
    const [dx, dy] = [pt.x - p.centreX, pt.y - p.centreY]
    const [u, v] = [dx * ux + dy * uy, -dx * uy + dy * ux]
    u0 = Math.min(u0, u)
    u1 = Math.max(u1, u)
    v0 = Math.min(v0, v)
    v1 = Math.max(v1, v)
  }
  return [u1 - u0, v1 - v0]
}

/** Measures subpixel length, body width, taper and color of a candidate silhouette at full resolution. */
function measureBody(image: RgbaImage, start: CoarseBody): MeasuredBody | undefined {
  if (start.lengthPx < 36 || start.widthPx < 10) return undefined
  const bg = sampleSurroundBg(image, start)
  if (!bg || 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2] < 105) return undefined
  const fg = sampleInteriorColor(image, start)
  const contrast = Math.hypot(fg[0] - bg[0], fg[1] - bg[1], fg[2] - bg[2])
  if (contrast < 22 || !plausibleMetalColor(fg, bg)) return undefined

  const distAt = (x: number, y: number) => {
    const [rv, gv, bv] = sampleRgb(image, x, y)
    return Math.hypot(rv - bg[0], gv - bg[1], bv - bg[2])
  }
  const thresh = contrast * 0.48
  const settled = settleAxis(image, start, distAt, thresh)
  if (!settled) return undefined
  return profileMeasurements(settled, start, distAt, thresh)
}

function profileMeasurements(
  axis: { centre: Point; angle: number },
  start: CoarseBody,
  distAt: (x: number, y: number) => number,
  thresh: number,
): MeasuredBody | undefined {
  const [ux, uy] = [Math.cos(axis.angle), Math.sin(axis.angle)]
  const ends = axisEnds({ centre: axis.centre, u: [ux, uy], start }, distAt, thresh)
  if (!ends) return undefined
  const [sStart, sEnd] = ends
  const lengthPx = sEnd - sStart
  const step = Math.max(1, Math.floor(lengthPx / 120))
  const cols = sampleColumns(
    { ...axis, sStart, sEnd, step, maxHalfT: 0.85 * start.widthPx },
    distAt,
    thresh,
  )
  if (cols.length < 12) return undefined
  const asym = profileAsymmetry(cols)
  // Reject asymmetric objects (pens with pocket clips, irregular tears, shadows).
  if (asym === undefined || asym > 0.16) return undefined
  return finalizeBody({ axis, sStart, sEnd, step, cols, asym })
}

function axisEnds(
  o: { centre: Point; u: [number, number]; start: CoarseBody },
  distAt: (x: number, y: number) => number,
  thresh: number,
): [number, number] | undefined {
  const { centre, u, start } = o
  const [ux, uy] = u
  const [vx, vy] = [-uy, ux]
  const alongDist = (s: number) => {
    let best = 0
    for (const dt of [-0.15, 0, 0.15]) {
      const t = dt * start.widthPx
      best = Math.max(best, distAt(centre.x + ux * s + vx * t, centre.y + uy * s + vy * t))
    }
    return best
  }
  const halfSearch = 0.72 * start.lengthPx
  const sStart = crossingInward(alongDist, -halfSearch, 0, thresh)
  const sEnd = crossingInward(alongDist, halfSearch, 0, thresh)
  return sStart !== undefined && sEnd !== undefined && sEnd - sStart >= 36
    ? [sStart, sEnd]
    : undefined
}

function sampleColumns(
  o: { centre: Point; angle: number; sStart: number; sEnd: number; step: number; maxHalfT: number },
  distAt: (x: number, y: number) => number,
  thresh: number,
): ColumnWidth[] {
  const [ux, uy] = [Math.cos(o.angle), Math.sin(o.angle)]
  const [vx, vy] = [-uy, ux]
  const cols: ColumnWidth[] = []
  for (let s = o.sStart + 2; s <= o.sEnd - 2; s += o.step) {
    const [ox, oy] = [o.centre.x + ux * s, o.centre.y + uy * s]
    const across = (t: number) => distAt(ox + vx * t, oy + vy * t)
    const lo = crossingInward(across, -o.maxHalfT, 0, thresh)
    const hi = crossingInward(across, o.maxHalfT, 0, thresh)
    if (lo !== undefined && hi !== undefined && hi > lo)
      cols.push({ s: s - o.sStart, left: -lo, right: hi, width: hi - lo })
  }
  return cols
}

function profileAsymmetry(cols: readonly ColumnWidth[]): number | undefined {
  const maxWidth = Math.max(...cols.map((c) => c.width))
  const midCols = cols.filter((c) => c.width >= 0.35 * maxWidth)
  if (midCols.length < 8) return undefined
  return (
    midCols.reduce((sum, c) => sum + Math.abs(c.left - c.right), 0) /
    (midCols.length * Math.max(1, maxWidth))
  )
}

function finalizeBody(o: {
  axis: { centre: Point; angle: number }
  sStart: number
  sEnd: number
  step: number
  cols: readonly ColumnWidth[]
  asym: number
}): MeasuredBody | undefined {
  const { axis, sStart, sEnd, step, cols, asym } = o
  const lengthPx = sEnd - sStart
  const oriented = orientHeadFirst(cols, lengthPx)
  // Measure body diameter P1 from the cylindrical base region (14 % to 52 % from the base, clear of thin rims and shoulder/neck).
  const bodySlice = oriented
    .filter((c) => c.s >= 0.14 * lengthPx && c.s <= 0.52 * lengthPx)
    .map((c) => c.width)
    .toSorted((a, b) => a - b)
  if (bodySlice.length < 4) return undefined
  const bodyWidthPx = nth(
    bodySlice,
    Math.min(bodySlice.length - 1, Math.floor(0.8 * bodySlice.length)),
  )
  if (bodyWidthPx < 9) return undefined
  const tipCols = oriented.filter((c) => c.s >= 0.88 * lengthPx)
  const tipMin = tipCols.length ? Math.min(...tipCols.map((c) => c.width)) : bodyWidthPx
  const fill = (cols.reduce((s, c) => s + c.width, 0) * step) / (lengthPx * bodyWidthPx)
  if (fill < 0.5 || fill > 1.05) return undefined
  const midS = (sStart + sEnd) / 2
  return {
    centre: {
      x: axis.centre.x + Math.cos(axis.angle) * midS,
      y: axis.centre.y + Math.sin(axis.angle) * midS,
    },
    angle: axis.angle,
    lengthPx,
    bodyWidthPx,
    looksLoaded: tipMin < 0.52 * bodyWidthPx,
    symmetry: clamp(1 - asym / 0.16, 0, 1),
    fill,
  }
}

function orientHeadFirst(cols: readonly ColumnWidth[], lengthPx: number): ColumnWidth[] {
  const n = cols.length
  const first = cols.slice(0, Math.max(2, Math.floor(0.25 * n)))
  const last = cols.slice(Math.min(n - 2, Math.floor(0.75 * n)))
  const meanFirst = first.reduce((s, c) => s + c.width, 0) / first.length
  const meanLast = last.reduce((s, c) => s + c.width, 0) / last.length
  return meanLast > meanFirst
    ? cols.toReversed().map((c) => ({ ...c, s: lengthPx - c.s }))
    : [...cols]
}

/** Rejects bright blue, green, purple plastic pens and matte black ink bars; allows brass, copper, nickel, steel. */
function plausibleMetalColor(fg: Rgb, bg: Rgb): boolean {
  const meanBg = (bg[0] + bg[1] + bg[2]) / 3
  const gain = (c: number) => clamp(c > 20 ? meanBg / c : 1, 0.75, 1.35)
  const [r, g, b] = [
    clamp(fg[0] * gain(bg[0]), 0, 255),
    clamp(fg[1] * gain(bg[1]), 0, 255),
    clamp(fg[2] * gain(bg[2]), 0, 255),
  ]
  const luma = 0.299 * r + 0.587 * g + 0.114 * b
  const mx = Math.max(r, g, b, 1)
  const sat = (mx - Math.min(r, g, b)) / mx
  // Reject flat matte black ink bars and saturated non-metallic plastic colors.
  if (luma < 52 && sat < 0.15) return false
  if ((b > r + 14 || g > r + 14) && sat > 0.12) return false
  return !(r - g > 20 && b - g > 15 && sat > 0.15)
}

/** Samples median paper RGB in two strips just outside the long sides of the candidate. */
function sampleSurroundBg(image: RgbaImage, c: CoarseBody): Rgb | undefined {
  const [ux, uy] = [Math.cos(c.angle), Math.sin(c.angle)]
  const [vx, vy] = [-uy, ux]
  const [rs, gs, bs]: [number[], number[], number[]] = [[], [], []]
  for (const side of [-1, 1]) {
    const off = side * (0.85 * c.widthPx + 6)
    for (let k = -4; k <= 4; k++) {
      const s = (k / 8) * c.lengthPx
      const [x, y] = [c.centre.x + ux * s + vx * off, c.centre.y + uy * s + vy * off]
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue
      const [rv, gv, bv] = sampleRgb(image, x, y)
      rs.push(rv)
      gs.push(gv)
      bs.push(bv)
    }
  }
  return rs.length >= 6 ? [upperMedian(rs), upperMedian(gs), upperMedian(bs)] : undefined
}

/** Samples median RGB along the core interior of the candidate. */
function sampleInteriorColor(image: RgbaImage, c: CoarseBody): Rgb {
  const [ux, uy] = [Math.cos(c.angle), Math.sin(c.angle)]
  const [vx, vy] = [-uy, ux]
  const [rs, gs, bs]: [number[], number[], number[]] = [[], [], []]
  for (let k = -5; k <= 5; k++) {
    const s = (k / 14) * c.lengthPx
    for (const dt of [-0.15, 0, 0.15]) {
      const t = dt * c.widthPx
      const [rv, gv, bv] = sampleRgb(
        image,
        c.centre.x + ux * s + vx * t,
        c.centre.y + uy * s + vy * t,
      )
      rs.push(rv)
      gs.push(gv)
      bs.push(bv)
    }
  }
  return [median1(rs), median1(gs), median1(bs)]
}

/** Refines the symmetry axis `(centre, angle)` over 3 passes of middle-line least squares. */
function settleAxis(
  image: RgbaImage,
  start: CoarseBody,
  distAt: (x: number, y: number) => number,
  thresh: number,
): { centre: Point; angle: number } | undefined {
  let { centre, angle } = start
  for (let pass = 0; pass < 3; pass++) {
    const step = axisCorrection(
      image,
      { centre, angle, lengthPx: start.lengthPx, widthPx: start.widthPx },
      distAt,
      thresh,
    )
    if (!step) return undefined
    const [vx, vy] = [-Math.sin(angle), Math.cos(angle)]
    centre = { x: centre.x + vx * step.intercept, y: centre.y + vy * step.intercept }
    angle += Math.atan(step.slope)
    if (Math.abs(step.slope) < 1e-4 && Math.abs(step.intercept) < 0.1) break
  }
  return { centre, angle }
}

function axisCorrection(
  image: RgbaImage,
  box: { centre: Point; angle: number; lengthPx: number; widthPx: number },
  distAt: (x: number, y: number) => number,
  thresh: number,
): { slope: number; intercept: number } | undefined {
  const samples = middleSamples(image, box, distAt, thresh)
  if (samples.length < 6) return undefined
  const n = samples.length
  const [sumS, sumM] = [
    samples.reduce((a, b) => a + b.s, 0),
    samples.reduce((a, b) => a + b.mid, 0),
  ]
  const sumSS = samples.reduce((a, b) => a + b.s * b.s, 0)
  const sumSM = samples.reduce((a, b) => a + b.s * b.mid, 0)
  const det = n * sumSS - sumS * sumS
  const slope = det > 1e-6 ? (n * sumSM - sumS * sumM) / det : 0
  return { slope, intercept: (sumM - slope * sumS) / n }
}

function middleSamples(
  image: RgbaImage,
  box: { centre: Point; angle: number; lengthPx: number; widthPx: number },
  distAt: (x: number, y: number) => number,
  thresh: number,
): Array<{ s: number; mid: number }> {
  const [ux, uy] = [Math.cos(box.angle), Math.sin(box.angle)]
  const [vx, vy] = [-uy, ux]
  const maxHalfT = 0.85 * box.widthPx
  const out: Array<{ s: number; mid: number }> = []
  for (let k = -10; k <= 10; k++) {
    const s = (k / 24) * box.lengthPx
    const [ox, oy] = [box.centre.x + ux * s, box.centre.y + uy * s]
    if (ox < 2 || oy < 2 || ox >= image.width - 2 || oy >= image.height - 2) continue
    const across = (t: number) => distAt(ox + vx * t, oy + vy * t)
    const lo = crossingInward(across, -maxHalfT, 0, thresh)
    const hi = crossingInward(across, maxHalfT, 0, thresh)
    if (lo !== undefined && hi !== undefined && hi - lo > 0.35 * box.widthPx)
      out.push({ s, mid: (lo + hi) / 2 })
  }
  return out
}

/** First subpixel crossing upward through `thresh` walking from `from` toward `to`. */
function crossingInward(
  at: (t: number) => number,
  from: number,
  to: number,
  thresh: number,
): number | undefined {
  const dir = Math.sign(to - from)
  const step = 0.5
  let prev = at(from)
  for (let t = from + dir * step; dir * (to - t) >= 0; t += dir * step) {
    const cur = at(t)
    if (prev < thresh && cur >= thresh)
      return t - dir * step + (dir * step * (thresh - prev)) / (cur - prev)
    prev = cur
  }
  return undefined
}

/** Matches a measured metallic body against the candidate cartridges (both empty case L3 and loaded L6). */
function matchCartridges(
  m: MeasuredBody,
  cartridges: readonly ReferenceCartridge[],
): ReferenceObjectFit | undefined {
  const scored = cartridges
    .flatMap((c) => scoreCartridgeVariants(m, c))
    .toSorted((a, b) => a.err - a.shapeBonus - (b.err - b.shapeBonus))
  const top = scored[0]
  if (!top) return undefined
  const second = scored[1]
  // Sure only when a single cartridge/case hypothesis stands clearly ahead of the rest.
  const sure =
    scored.length === 1 ||
    (second !== undefined && second.err - second.shapeBonus - (top.err - top.shapeBonus) > 0.09)
  return {
    kind: 'cartridge',
    id: top.choice.id,
    name: top.choice.name,
    isCase: top.choice.isCase,
    sure,
    score: clamp(0.84 * (0.65 + 0.35 * m.symmetry) * Math.exp(-top.err / 0.2), 0, 1),
    pxPerMm: top.choice.pxPerMm,
    centre: m.centre,
    calibration: top.choice.calibration,
    choices: scored.map((s) => s.choice),
  }
}

function scoreCartridgeVariants(
  m: MeasuredBody,
  c: ReferenceCartridge,
): Array<{ choice: ReferenceObjectChoice; err: number; shapeBonus: number }> {
  const headMm = c.baseDiameterMm ?? c.rimDiameterMm
  if (!(headMm && headMm > 0) || !(c.caseLengthMm > 0)) return []
  const variants: Array<{ isCase: boolean; lengthMm: number }> = [
    { isCase: true, lengthMm: c.caseLengthMm },
  ]
  if (c.cartridgeLengthMm && c.cartridgeLengthMm > c.caseLengthMm * 1.05)
    variants.push({ isCase: false, lengthMm: c.cartridgeLengthMm })
  const measuredAspect = m.lengthPx / m.bodyWidthPx
  return variants.flatMap((v) => {
    const ratio = measuredAspect / (v.lengthMm / headMm)
    // Up to 30 deg tilt scales aspect ratio by cos(30 deg) = 0.866 .. 1/0.866 = 1.155.
    if (ratio < 0.8 || ratio > 1.25) return []
    return [
      {
        choice: cartridgeChoice(m, c, { isCase: v.isCase, lengthMm: v.lengthMm, headMm }),
        err: Math.abs(Math.log(ratio)),
        shapeBonus: v.isCase !== m.looksLoaded ? 0.08 : 0,
      },
    ]
  })
}

function cartridgeChoice(
  m: MeasuredBody,
  c: ReferenceCartridge,
  dims: { isCase: boolean; lengthMm: number; headMm: number },
): ReferenceObjectChoice {
  const { isCase, lengthMm, headMm } = dims
  const pxPerMm = Math.sqrt((m.lengthPx / lengthMm) * (m.bodyWidthPx / headMm))
  // Keep calibrated target axes upright whether the cartridge lies horizontally or vertically.
  let a = m.angle % Math.PI
  if (a > Math.PI / 2) a -= Math.PI
  if (a <= -Math.PI / 2) a += Math.PI
  const upright = Math.abs(a) <= Math.PI / 4
  const corners = upright
    ? orientedBoxCorners(m.centre, a, m.lengthPx / 2, m.bodyWidthPx / 2)
    : orientedBoxCorners(
        m.centre,
        a > 0 ? a - Math.PI / 2 : a + Math.PI / 2,
        m.bodyWidthPx / 2,
        m.lengthPx / 2,
      )
  return {
    id: `${c.id}:${isCase ? 'case' : 'cartridge'}`,
    kind: 'cartridge',
    name: c.name,
    isCase,
    sizeMm: lengthMm,
    otherSizeMm: headMm,
    pxPerMm,
    calibration: {
      kind: 'rectangle',
      corners,
      widthMm: upright ? lengthMm : headMm,
      heightMm: upright ? headMm : lengthMm,
    },
  }
}
