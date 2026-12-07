/** Coarse RGB grid with plane-leveled background difference and filled connected components for reference object search. */
import { type Point, solveLinear } from '@rangefoundry/shot-groups'
import { nth } from '@rangefoundry/statistics'
import type { RgbaImage } from './image.ts'
import { clamp, components, insidePolygon, median1 } from './raster-ops.ts'

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- loop bounds keep index in range
const f32 = (a: Float32Array, i: number) => a[i] as number
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- loop bounds keep index in range
const u8 = (a: Uint8Array | Uint8ClampedArray, i: number) => a[i] as number

/** Downscaled RGB grid with fitted paper background planes and Euclidean RGB distance from the paper. */
export type ColorGrid = {
  width: number
  height: number
  blockSize: number
  r: Float32Array
  g: Float32Array
  b: Float32Array
  grey: Float32Array
  /** Euclidean RGB distance from the fitted paper background plane. */
  diff: Float32Array
  /** Mean fitted paper background RGB at the grid center. */
  bg: [number, number, number]
}

/** One filled foreground component on the coarse grid with its geometry and outline. */
export type ForegroundPart = {
  threshold: number
  area: number
  box: { x0: number; y0: number; x1: number; y1: number }
  touchesBorder: boolean
  centreX: number
  centreY: number
  /** Eigenvalues l1 >= l2 of pixel coordinate covariance (grid px^2). */
  l1: number
  l2: number
  /** Principal axis angle in grid coordinates, rad. */
  angle: number
  outline: Point[]
  /** Filled mask inside the 1-px-padded bounding box (`outside[j] === 0` means inside). */
  outside: Uint8Array
  maskW: number
  maskH: number
  left: number
  top: number
}

/** Options for extracting foreground components from a `ColorGrid`. */
export type ForegroundQuery = {
  thresholds: readonly number[]
  minArea: number
  maxArea: number
  allowBorder?: boolean
}

type RgbSample = { x: number; y: number; r: number; g: number; b: number; l: number }
type Channels = {
  width: number
  height: number
  blockSize: number
  r: Float32Array
  g: Float32Array
  b: Float32Array
  grey: Float32Array
}

/** Grid center coordinates to image px. */
export const colorGridToImage = (grid: ColorGrid, p: Point): Point => ({
  x: (p.x + 0.5) * grid.blockSize - 0.5,
  y: (p.y + 0.5) * grid.blockSize - 0.5,
})

/** Bilinear RGB sample at fractional image coordinates `(x, y)`; edges repeat. */
export function sampleRgb(image: RgbaImage, x: number, y: number): [number, number, number] {
  const { width: w, height: h, data: d } = image
  const xc = clamp(x, 0, w - 1)
  const yc = clamp(y, 0, h - 1)
  const i = Math.min(w - 2, Math.floor(xc))
  const j = Math.min(h - 2, Math.floor(yc))
  if (w < 2 || h < 2) {
    const idx = (Math.round(yc) * w + Math.round(xc)) * 4
    return [u8(d, idx), u8(d, idx + 1), u8(d, idx + 2)]
  }
  const [fx, fy] = [xc - i, yc - j]
  const [w00, w10, w01, w11] = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy]
  const [k00, k10, k01, k11] = [
    (j * w + i) * 4,
    (j * w + i + 1) * 4,
    ((j + 1) * w + i) * 4,
    ((j + 1) * w + i + 1) * 4,
  ]
  return [
    u8(d, k00) * w00 + u8(d, k10) * w10 + u8(d, k01) * w01 + u8(d, k11) * w11,
    u8(d, k00 + 1) * w00 + u8(d, k10 + 1) * w10 + u8(d, k01 + 1) * w01 + u8(d, k11 + 1) * w11,
    u8(d, k00 + 2) * w00 + u8(d, k10 + 2) * w10 + u8(d, k01 + 2) * w01 + u8(d, k11 + 2) * w11,
  ]
}

/** Downscales `image` to at most `maxSide` px and fits a linear paper-background RGB plane. */
export function buildColorGrid(
  image: RgbaImage,
  maxSide = 480,
  paper?: readonly Point[],
): ColorGrid {
  const ch = downsampleRgb(image, maxSide)
  const { planes, bg } = fitPaperPlanes(ch, paper)
  const { width: w, height: h } = ch
  const diff = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const yn = y / h - 0.5
    for (let x = 0; x < w; x++) {
      const xn = x / w - 0.5
      const j = y * w + x
      const dr = f32(ch.r, j) - (planes[0][0] + planes[0][1] * xn + planes[0][2] * yn)
      const dg = f32(ch.g, j) - (planes[1][0] + planes[1][1] * xn + planes[1][2] * yn)
      const db = f32(ch.b, j) - (planes[2][0] + planes[2][1] * xn + planes[2][2] * yn)
      diff[j] = Math.hypot(dr, dg, db)
    }
  }
  return { ...ch, diff, bg }
}

/** Averages RGB and BT.601 luma over square blocks so the longer side is at most `maxSide` px. */
function downsampleRgb(image: RgbaImage, maxSide: number): Channels {
  const s = Math.max(1, Math.ceil(Math.max(image.width, image.height) / maxSide))
  const w = Math.max(1, Math.ceil(image.width / s))
  const h = Math.max(1, Math.ceil(image.height / s))
  const n = w * h
  const [r, g, b, grey, count] = [
    new Float32Array(n),
    new Float32Array(n),
    new Float32Array(n),
    new Float32Array(n),
    new Float32Array(n),
  ]
  const d = image.data
  for (let y = 0; y < image.height; y++) {
    const row = Math.floor(y / s) * w
    for (let x = 0; x < image.width; x++) {
      const i = (y * image.width + x) * 4
      const j = row + Math.floor(x / s)
      r[j] = f32(r, j) + u8(d, i)
      g[j] = f32(g, j) + u8(d, i + 1)
      b[j] = f32(b, j) + u8(d, i + 2)
      count[j] = f32(count, j) + 1
    }
  }
  for (let j = 0; j < n; j++) {
    const c = f32(count, j) || 1
    const [rv, gv, bv] = [f32(r, j) / c, f32(g, j) / c, f32(b, j) / c]
    r[j] = rv
    g[j] = gv
    b[j] = bv
    grey[j] = 0.299 * rv + 0.587 * gv + 0.114 * bv
  }
  return { width: w, height: h, blockSize: s, r, g, b, grey }
}

/** Linear plane (a + b*xn + c*yn) fitted to the bright paper pixels per channel to remove lighting gradients. */
function fitPaperPlanes(
  g: Channels,
  paper?: readonly Point[],
): {
  planes: [[number, number, number], [number, number, number], [number, number, number]]
  bg: [number, number, number]
} {
  const step = Math.max(1, Math.floor(Math.sqrt((g.width * g.height) / 4000)))
  const samples = collectSamples(g, step, paper)
  const pool = samples.length >= 30 ? samples : collectSamples(g, step)
  const lumas = pool.map((p) => p.l).toSorted((a, b) => a - b)
  const lo = nth(lumas, Math.floor(0.45 * lumas.length))
  const hi = nth(lumas, Math.min(lumas.length - 1, Math.floor(0.95 * lumas.length)))
  const paperPts = pool.filter((p) => p.l >= lo && p.l <= hi)
  const use = paperPts.length >= 12 ? paperPts : pool
  const bg: [number, number, number] = [
    median1(use.map((p) => p.r)),
    median1(use.map((p) => p.g)),
    median1(use.map((p) => p.b)),
  ]
  return {
    planes: [
      fitPlaneChannel(use, g, (p) => p.r, bg[0]),
      fitPlaneChannel(use, g, (p) => p.g, bg[1]),
      fitPlaneChannel(use, g, (p) => p.b, bg[2]),
    ],
    bg,
  }
}

function collectSamples(g: Channels, step: number, paper?: readonly Point[]): RgbSample[] {
  const paperGrid = paper?.map((p) => ({ x: p.x / g.blockSize, y: p.y / g.blockSize }))
  const out: RgbSample[] = []
  for (let y = 0; y < g.height; y += step)
    for (let x = 0; x < g.width; x += step) {
      if (paperGrid && !insidePolygon({ x, y }, paperGrid)) continue
      const j = y * g.width + x
      out.push({ x, y, r: f32(g.r, j), g: f32(g.g, j), b: f32(g.b, j), l: f32(g.grey, j) })
    }
  return out
}

function fitPlaneChannel(
  use: readonly RgbSample[],
  g: Pick<Channels, 'width' | 'height'>,
  pick: (p: RgbSample) => number,
  fallback: number,
): [number, number, number] {
  const a: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  const rhs = [0, 0, 0]
  for (const p of use) {
    const q: [number, number, number] = [1, p.x / g.width - 0.5, p.y / g.height - 0.5]
    const v = pick(p)
    for (let r0 = 0; r0 < 3; r0++) {
      rhs[r0] = nth(rhs, r0) + nth(q, r0) * v
      const row = nth(a, r0)
      for (let c0 = 0; c0 < 3; c0++) row[c0] = nth(row, c0) + nth(q, r0) * nth(q, c0)
    }
  }
  const sol = solveLinear(a, rhs)
  if (!sol || sol.some((v) => !Number.isFinite(v))) return [fallback, 0, 0]
  return [nth(sol, 0), nth(sol, 1), nth(sol, 2)]
}

/** Extracts filled connected components from `grid.diff >= t` across `query.thresholds`, filtered by area. */
export function foregroundParts(grid: ColorGrid, query: ForegroundQuery): ForegroundPart[] {
  const out: ForegroundPart[] = []
  for (const t of query.thresholds) out.push(...partsAtThreshold(grid, t, query))
  return out
}

function partsAtThreshold(grid: ColorGrid, t: number, q: ForegroundQuery): ForegroundPart[] {
  const { width: w, height: h, diff } = grid
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) mask[i] = f32(diff, i) >= t ? 1 : 0
  const out: ForegroundPart[] = []
  for (const pixels of components(mask, w, h)) {
    const part = keepPart(pixels, { w, h, t }, q)
    if (part) out.push(part)
  }
  return out
}

function keepPart(
  pixels: readonly number[],
  meta: { w: number; h: number; t: number },
  q: ForegroundQuery,
): ForegroundPart | undefined {
  if (pixels.length < q.minArea * 0.4 || pixels.length > q.maxArea) return undefined
  const part = analyzePart(pixels, meta.w, meta.h, meta.t)
  if (!part || (!q.allowBorder && part.touchesBorder)) return undefined
  return part.area >= q.minArea && part.area <= q.maxArea ? part : undefined
}

/** Fills internal holes of one component and computes its moments and 4-connected boundary pixels. */
function analyzePart(
  pixels: readonly number[],
  w: number,
  h: number,
  threshold: number,
): ForegroundPart | undefined {
  const box = pixelBox(pixels, w, h)
  const touchesBorder = box.x0 <= 0 || box.y0 <= 0 || box.x1 >= w - 1 || box.y1 >= h - 1
  const filled = floodExterior(pixels, box, w)
  const stats = filledMoments(filled)
  if (!stats) return undefined
  return { threshold, box, touchesBorder, ...filled, ...stats }
}

function pixelBox(pixels: readonly number[], w: number, h: number) {
  let [x0, y0, x1, y1] = [w, h, -1, -1]
  for (const idx of pixels) {
    const [x, y] = [idx % w, Math.trunc(idx / w)]
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  return { x0, y0, x1, y1 }
}

function floodExterior(
  pixels: readonly number[],
  box: { x0: number; y0: number; x1: number; y1: number },
  w: number,
) {
  const [maskW, maskH] = [box.x1 - box.x0 + 3, box.y1 - box.y0 + 3]
  const [left, top] = [box.x0 - 1, box.y0 - 1]
  const raw = new Uint8Array(maskW * maskH)
  for (const idx of pixels) raw[(Math.trunc(idx / w) - top) * maskW + ((idx % w) - left)] = 1
  const outside = new Uint8Array(maskW * maskH)
  const stack: number[] = [0]
  outside[0] = 1
  const push = (nx: number, ny: number) => {
    if (nx < 0 || ny < 0 || nx >= maskW || ny >= maskH) return
    const j = ny * maskW + nx
    if (outside[j] || raw[j]) return
    outside[j] = 1
    stack.push(j)
  }
  for (let i = stack.pop(); i !== undefined; i = stack.pop()) {
    const [x, y] = [i % maskW, Math.trunc(i / maskW)]
    push(x + 1, y)
    push(x - 1, y)
    push(x, y + 1)
    push(x, y - 1)
  }
  return { outside, maskW, maskH, left, top }
}

function filledMoments(f: {
  outside: Uint8Array
  maskW: number
  maskH: number
  left: number
  top: number
}) {
  const { outside, maskW: bw, maskH: bh, left, top } = f
  let [area, sx, sy, sxx, sxy, syy] = [0, 0, 0, 0, 0, 0]
  const outline: Point[] = []
  for (let y = 1; y < bh - 1; y++)
    for (let x = 1; x < bw - 1; x++) {
      if (outside[y * bw + x]) continue
      const [px, py] = [x + left, y + top]
      area++
      sx += px
      sy += py
      sxx += px * px
      sxy += px * py
      syy += py * py
      if (touchesOutside(outside, bw, x, y)) outline.push({ x: px, y: py })
    }
  if (area < 16) return null
  const [centreX, centreY] = [sx / area, sy / area]
  const [vxx, vxy, vyy] = [
    sxx / area - centreX * centreX,
    sxy / area - centreX * centreY,
    syy / area - centreY * centreY,
  ]
  const mid = (vxx + vyy) / 2
  const rad = Math.hypot((vxx - vyy) / 2, vxy)
  return {
    area,
    centreX,
    centreY,
    l1: mid + rad,
    l2: Math.max(0, mid - rad),
    angle: 0.5 * Math.atan2(2 * vxy, vxx - vyy),
    outline,
  }
}

const touchesOutside = (outside: Uint8Array, bw: number, x: number, y: number) =>
  Boolean(
    outside[y * bw + x - 1] ||
      outside[y * bw + x + 1] ||
      outside[(y - 1) * bw + x] ||
      outside[(y + 1) * bw + x],
  )

/** Rough A4 paper scale (image px per mm) when the paper outline is visibly inside the photo; undefined if it covers the whole frame. */
export function paperScaleHint(
  paper: readonly Point[] | undefined,
  width: number,
  height: number,
): number | undefined {
  if (!paper || paper.length < 3) return undefined
  const xs = paper.map((p) => p.x)
  const ys = paper.map((p) => p.y)
  if (
    Math.max(...xs) - Math.min(...xs) > 0.96 * width &&
    Math.max(...ys) - Math.min(...ys) > 0.96 * height
  )
    return undefined
  const longSide = minBoundingLongSide(paper)
  return longSide > 0 ? longSide / 297 : undefined
}

function minBoundingLongSide(hull: readonly Point[]): number {
  let [bestArea, longSide] = [Number.POSITIVE_INFINITY, 0]
  for (let i = 0; i < hull.length; i++) {
    const [a, b] = [nth(hull, i), nth(hull, (i + 1) % hull.length)]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (!len) continue
    const [rw, rh] = projectedSpan(hull, (b.x - a.x) / len, (b.y - a.y) / len)
    if (rw * rh < bestArea) [bestArea, longSide] = [rw * rh, Math.max(rw, rh)]
  }
  return longSide
}

function projectedSpan(pts: readonly Point[], ux: number, uy: number): [number, number] {
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const p of pts) {
    const [pu, pv] = [p.x * ux + p.y * uy, p.y * ux - p.x * uy]
    u0 = Math.min(u0, pu)
    u1 = Math.max(u1, pu)
    v0 = Math.min(v0, pv)
    v1 = Math.max(v1, pv)
  }
  return [u1 - u0, v1 - v0]
}
