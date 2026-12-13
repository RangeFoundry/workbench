/** The target paper in a photo without a marked region: its light area by Otsu's threshold, as a convex hull. */
import type { Point } from '@rangefoundry/shot-groups'
import { nth } from '@rangefoundry/statistics'
import type { RgbaImage } from './image.ts'
import { clamp, components, polygonArea, rectangle } from './raster-ops.ts'

// Unchecked pixel-buffer reads inside loops whose bounds keep the index in range; module-local so the calls inline.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the loop bounds keep the index in range
const f32 = (a: Float32Array, i: number) => a[i] as number
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the loop bounds keep the index in range
const f64 = (a: Float64Array, i: number) => a[i] as number
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the loop bounds keep the index in range
const u8 = (a: Uint8Array | Uint8ClampedArray, i: number) => a[i] as number

/** Own rule: the hull of the largest light area, or the whole photo when that is under a tenth or the two tones differ by less than 40. */
export function paperOutline(image: RgbaImage): Point[] {
  const { width: W, height: H } = image
  const whole = rectangle({ x: 0, y: 0, width: W, height: H })
  const s = Math.max(1, Math.ceil(Math.max(W, H) / 256))
  const [w, h] = [Math.ceil(W / s), Math.ceil(H / s)]
  const lum = luminance(image, { x0: 0, y0: 0, x1: W, y1: H }, { s, w, h })
  const hist = new Float64Array(256)
  for (const v of lum) {
    const bin = Math.round(clamp(v, 0, 255))
    hist[bin] = f64(hist, bin) + 1
  }
  const t = otsu(hist, w * h)
  let [dark, n] = [0, 0]
  for (let v = 0; v <= t; v++) [dark, n] = [dark + v * f64(hist, v), n + f64(hist, v)]
  let [lit, m] = [0, 0]
  for (let v = t + 1; v < 256; v++) [lit, m] = [lit + v * f64(hist, v), m + f64(hist, v)]
  // one tone (noise split in two): no paper to tell from a background
  if (!n || !m || lit / m - dark / n < 40) return whole
  const light = Uint8Array.from(lum, (v) => (v > t ? 1 : 0))
  const parts = components(light, w, h)
  const paper = parts.reduce((a, b) => (b.length > a.length ? b : a), [] as number[])
  if (paper.length < 0.1 * w * h) return whole
  return convexHull(rowEnds(paper, w, s)).map((p) => ({ x: clamp(p.x, 0, W), y: clamp(p.y, 0, H) }))
}

/** Own rule: false when the paper outline of a `width` x `height` image covers 98 percent of it or more, so no paper edge shows to take a sheet size from. */
export const paperEdge = (outline: readonly Point[], width: number, height: number): boolean =>
  polygonArea(outline) < 0.98 * width * height

/** Per row of blocks its first and last block of `paper`, as image px at the outer block edges. */
function rowEnds(paper: readonly number[], w: number, s: number): Point[] {
  const ends = new Map<number, [number, number]>()
  for (const i of paper) {
    const [x, y] = [i % w, Math.floor(i / w)]
    const e = ends.get(y)
    ends.set(y, e ? [Math.min(e[0], x), Math.max(e[1], x)] : [x, x])
  }
  const pts: Point[] = []
  for (const [y, [a, b]] of ends)
    for (const yy of [y, y + 1]) pts.push({ x: a * s, y: yy * s }, { x: (b + 1) * s, y: yy * s })
  return pts
}

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

/** One chain of the hull of the sorted `list`, without its last point. */
function half(list: Point[]): Point[] {
  const out: Point[] = []
  for (const q of list) {
    while (out.length >= 2 && cross(nth(out, out.length - 2), nth(out, out.length - 1), q) <= 0) out.pop()
    out.push(q)
  }
  out.pop()
  return out
}

/** Convex hull, counter-clockwise (y down: clockwise on screen), by the monotone chain (A. M. Andrew, 1979). */
export function convexHull(points: Point[]): Point[] {
  const p = points.toSorted((a, b) => a.x - b.x || a.y - b.y)
  return [...half(p), ...half(p.toReversed())]
}

/** Otsu's threshold of a histogram of `n` values: the last bin of the lower class. */
export function otsu(hist: Float64Array, n: number): number {
  let total = 0
  for (let i = 0; i < hist.length; i++) total += i * f64(hist, i)
  let [sumB, wB, best, t] = [0, 0, -1, 0]
  for (let i = 0; i < hist.length; i++) {
    wB += f64(hist, i)
    if (!wB) continue
    const wF = n - wB
    if (!wF) break
    sumB += i * f64(hist, i)
    const between = wB * wF * (sumB / wB - (total - sumB) / wF) ** 2
    if (between > best) [best, t] = [between, i]
  }
  return t
}

/** Luma (ITU-R BT.601 weights, 0..255) of the crop, averaged over s x s blocks. */
function luminance(
  img: RgbaImage,
  { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number },
  { s, w, h }: { s: number; w: number; h: number },
) {
  const sum = new Float32Array(w * h)
  const count = new Float32Array(w * h)
  for (let y = y0; y < y1; y++) {
    const row = Math.floor((y - y0) / s) * w
    for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4
      const j = row + Math.floor((x - x0) / s)
      sum[j] = f32(sum, j) + (0.299 * u8(img.data, i) + 0.587 * u8(img.data, i + 1) + 0.114 * u8(img.data, i + 2))
      count[j] = f32(count, j) + 1
    }
  }
  for (let j = 0; j < w * h; j++) sum[j] = f32(sum, j) / f32(count, j)
  return sum
}

/** The rectangle of least area about the paper's outline (a convex hull, photo px), by its center and longer side: a sheet seen turned is measured along its own edge, not along the photo's axes. One of the hull's edges lies on that rectangle's side. */
export function paperRectangle(hull: readonly Point[]): { centre: Point; long: number } {
  let best = { area: Number.POSITIVE_INFINITY, centre: nth(hull, 0), long: 0 }
  for (let i = 0; i < hull.length; i++) {
    const a = nth(hull, i)
    const b = nth(hull, (i + 1) % hull.length)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (!length) continue
    const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const p of hull) {
      const pu = p.x * u.x + p.y * u.y
      const pv = p.y * u.x - p.x * u.y
      ;[u0, u1, v0, v1] = [Math.min(u0, pu), Math.max(u1, pu), Math.min(v0, pv), Math.max(v1, pv)]
    }
    const [w, h] = [u1 - u0, v1 - v0]
    if (w * h >= best.area) continue
    const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2]
    best = {
      area: w * h,
      centre: { x: cu * u.x - cv * u.y, y: cu * u.y + cv * u.x },
      long: Math.max(w, h),
    }
  }
  return { centre: best.centre, long: best.long }
}
