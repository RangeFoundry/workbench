/** ISO/IEC 7810 ID-1 bank/ID card (85.60 x 53.98 mm) detector with subpixel 4-edge corner refinement and perspective aspect verification. */
import { type Point, rectangleCorners, solveHomography, toMatrix } from '@rangefoundry/shot-groups'
import { nth } from '@rangefoundry/statistics'
import {
  type ColorGrid,
  colorGridToImage,
  type ForegroundPart,
  foregroundParts,
  sampleRgb,
} from './foreground-grid.ts'
import type { RgbaImage } from './image.ts'
import { clamp, upperMedian } from './raster-ops.ts'
import {
  ID1_CARD,
  type ReferenceObjectChoice,
  type ReferenceObjectFit,
  rectangleScaleAtCentre,
} from './reference-types.ts'
import { convexHull } from './target-paper.ts'

const ID1_ASPECT = ID1_CARD.widthMm / ID1_CARD.heightMm

type Line2 = { a: number; b: number; c: number }
type Quad = [Point, Point, Point, Point]

/** Finds the best ISO/IEC 7810 ID-1 card on the target plane; undefined when no card-proportioned rectangle is found. */
export function findCard(
  image: RgbaImage,
  grid: ColorGrid,
  paper?: readonly Point[],
): ReferenceObjectFit | undefined {
  const area = grid.width * grid.height
  const paperArea = paper && paper.length >= 3 ? polygonArea(paper) : image.width * image.height
  const parts = foregroundParts(grid, {
    thresholds: [18, 30, 48, 72, 100],
    minArea: Math.max(400, Math.round(0.008 * area)),
    maxArea: Math.round(0.55 * area),
  })
  const quads = coarseQuads(parts, grid, paperArea)
  let best: ReferenceObjectFit | undefined
  for (const q of quads) {
    const refined = refineQuad(image, q.corners)
    if (!refined) continue
    const fit = verifyCard(image, refined, paperArea)
    if (fit && (!best || fit.score > best.score)) best = fit
  }
  return best
}

/** Extracts distinct quadrilateral candidates from convex foreground parts on the coarse grid. */
function coarseQuads(
  parts: readonly ForegroundPart[],
  grid: ColorGrid,
  paperArea: number,
): Array<{ corners: Quad; score: number }> {
  const out: Array<{ corners: Quad; score: number }> = []
  for (const p of parts) {
    const cand = coarseQuadFromPart(p, grid, paperArea)
    if (!cand) continue
    const existing = out.find((o) => sameQuad(o.corners, cand.corners))
    if (!existing) out.push(cand)
    else if (cand.score > existing.score) Object.assign(existing, cand)
  }
  return out.toSorted((a, b) => b.score - a.score).slice(0, 6)
}

function coarseQuadFromPart(
  p: ForegroundPart,
  grid: ColorGrid,
  paperArea: number,
): { corners: Quad; score: number } | undefined {
  const hull = convexHull(p.outline)
  if (hull.length < 4) return undefined
  const hArea = polygonArea(hull)
  if (!(hArea > 0) || p.area / hArea < 0.85) return undefined
  const quad = fitHullQuad(hull)
  if (!quad) return undefined
  const fill = p.area / polygonArea(quad)
  if (fill < 0.8 || fill > 1.06) return undefined
  const imgCorners = orderCornersClockwise(quad.map((pt) => colorGridToImage(grid, pt)))
  // Reject the target paper itself when it appears as a foreground component.
  if (
    !imgCorners ||
    polygonArea(imgCorners) > 0.65 * paperArea ||
    !plausibleCardQuad(imgCorners, 0.35)
  )
    return undefined
  return { corners: imgCorners, score: fill * Math.min(1, p.area / hArea) }
}

function sameQuad(a: Quad, b: Quad): boolean {
  const [ca, cb] = [quadCentre(a), quadCentre(b)]
  return Math.hypot(ca.x - cb.x, ca.y - cb.y) < 0.15 * Math.sqrt(polygonArea(a))
}

/** Approximates a convex hull as a 4-corner quadrilateral by fitting lines to the four straight sides. */
function fitHullQuad(hull: readonly Point[]): Quad | undefined {
  const seed = maxAreaQuad(hull)
  if (!seed) return undefined
  const lines: Line2[] = []
  for (let s = 0; s < 4; s++) {
    const line = fitHullSide(hull, nth(seed, s), nth(seed, (s + 1) % 4))
    if (!line) return undefined
    lines.push(line)
  }
  return quadFromLines(lines)
}

function fitHullSide(hull: readonly Point[], i0: number, i1: number): Line2 | undefined {
  const n = hull.length
  const seg: Point[] = []
  for (let k = i0; ; k = (k + 1) % n) {
    seg.push(nth(hull, k))
    if (k === i1) break
  }
  const [a, b] = [nth(hull, i0), nth(hull, i1)]
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  if (len < 6) return undefined
  const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len]
  // Drop the 14 % near each corner so ID-1 rounded corners (r = 3.18 mm) do not skew the side lines.
  const mid = seg.filter((pt) => {
    const proj = ((pt.x - a.x) * ux + (pt.y - a.y) * uy) / len
    return proj >= 0.14 && proj <= 0.86
  })
  return fitLine(mid.length >= 2 ? mid : [a, b])
}

function quadFromLines(lines: readonly Line2[]): Quad | undefined {
  if (lines.length !== 4) return undefined
  const [l0, l1, l2, l3] = [nth(lines, 0), nth(lines, 1), nth(lines, 2), nth(lines, 3)]
  const c0 = intersectLines(l3, l0)
  const c1 = intersectLines(l0, l1)
  const c2 = intersectLines(l1, l2)
  const c3 = intersectLines(l2, l3)
  return c0 && c1 && c2 && c3 ? [c0, c1, c2, c3] : undefined
}

/** Indices of 4 vertices on a convex hull that maximize the inscribed quadrilateral area. */
function maxAreaQuad(hull: readonly Point[]): [number, number, number, number] | undefined {
  const n = hull.length
  if (n < 4) return undefined
  // Sample at most 36 evenly spaced hull vertices so O(m^2) diagonal search stays under 1 ms.
  const idx =
    n <= 36
      ? Array.from({ length: n }, (_, i) => i)
      : Array.from({ length: 36 }, (_, k) => Math.floor((k * n) / 36))
  let best = 0
  let out: [number, number, number, number] | undefined
  for (let a = 0; a < idx.length; a++) {
    const found = bestQuadFromA(hull, idx, a)
    if (found && found.area2 > best) [best, out] = [found.area2, found.quad]
  }
  return out
}

function advanceCorner(
  cur: number,
  stop: number,
  m: number,
  score: (pos: number) => number,
): number {
  let pos = cur
  while ((pos + 1) % m !== stop && score((pos + 1) % m) >= score(pos)) pos = (pos + 1) % m
  return pos
}

function bestQuadFromA(
  hull: readonly Point[],
  idx: readonly number[],
  a: number,
): { area2: number; quad: [number, number, number, number] } | undefined {
  const m = idx.length
  const ia = nth(idx, a)
  const tri = (j: number, k: number) => {
    const [p, q, r] = [nth(hull, ia), nth(hull, j), nth(hull, k)]
    return Math.abs((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
  }
  let [b, d, best] = [(a + 1) % m, (a + 3) % m, 0]
  let quad: [number, number, number, number] | undefined
  for (let c = a + 2; c < m; c++) {
    if (a === 0 && c === m - 1) continue
    const ic = nth(idx, c)
    b = advanceCorner(b, c, m, (pos) => tri(nth(idx, pos), ic))
    d = advanceCorner(d <= c ? (c + 1) % m : d, a, m, (pos) => tri(ic, nth(idx, pos)))
    const area2 = tri(nth(idx, b), ic) + tri(ic, nth(idx, d))
    if (area2 > best) [best, quad] = [area2, [ia, nth(idx, b), ic, nth(idx, d)]]
  }
  return quad && { area2: best, quad }
}

/** Refines all 4 card edges at full resolution (skipping rounded corners) and intersects them for subpixel corners. */
function refineQuad(
  image: RgbaImage,
  corners: Quad,
): { corners: Quad; support: number; relRms: number } | undefined {
  const centre = quadCentre(corners)
  const lines: Line2[] = []
  let [supportSum, rmsSum] = [0, 0]
  for (let s = 0; s < 4; s++) {
    const [a, b] = [nth(corners, s), nth(corners, (s + 1) % 4)]
    const side = refineEdgeSide(image, a, b, centre)
    if (!side) return undefined
    lines.push(side.line)
    supportSum += side.support
    rmsSum += side.rms / Math.hypot(b.x - a.x, b.y - a.y)
  }
  const raw = quadFromLines(lines)
  const ordered = raw && orderCornersClockwise(raw)
  if (!ordered || !cornersInFrame(ordered, image.width, image.height)) return undefined
  return { corners: ordered, support: supportSum / 4, relRms: rmsSum / 4 }
}

const cornersInFrame = (corners: Quad, w: number, h: number) =>
  corners.every((p) => p.x >= -2 && p.y >= -2 && p.x <= w + 2 && p.y <= h + 2)

/** Finds subpixel color-edge crossings along the middle 70 % of one straight card side and fits a robust line. */
function refineEdgeSide(
  image: RgbaImage,
  a: Point,
  b: Point,
  centre: Point,
): { line: Line2; support: number; rms: number } | undefined {
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  if (len < 30) return undefined
  const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len]
  let [nx, ny] = [uy, -ux]
  if (((a.x + b.x) / 2 - centre.x) * nx + ((a.y + b.y) / 2 - centre.y) * ny < 0)
    [nx, ny] = [-nx, -ny]
  const span = clamp(0.1 * len, 6, 28)
  const rays = 40
  const pts: Point[] = []
  for (let k = 0; k < rays; k++) {
    const f = 0.15 + (0.7 * k) / (rays - 1)
    const p = edgeCrossing(
      image,
      { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) },
      [nx, ny],
      span,
    )
    if (p) pts.push(p)
  }
  if (pts.length < 0.6 * rays) return undefined
  const robust = fitLineRobust(pts, Math.max(1, 0.008 * len))
  if (!robust || robust.inliers.length < 0.65 * rays || robust.rms > Math.max(1.8, 0.01 * len))
    return undefined
  return { line: robust.line, support: robust.inliers.length / rays, rms: robust.rms }
}

/** Subpixel half-contrast color crossing along normal `dir` from interior (`-span`) to exterior (`+span`). */
function edgeCrossing(
  image: RgbaImage,
  origin: Point,
  dir: [number, number],
  span: number,
): Point | undefined {
  const bg = sampleOutside(image, origin, dir, span)
  if (!bg) return undefined
  const distAt = (o: number) => {
    const [rv, gv, bv] = sampleRgb(image, origin.x + dir[0] * o, origin.y + dir[1] * o)
    return Math.hypot(rv - bg[0], gv - bg[1], bv - bg[2])
  }
  const found = halfContrastDrop(distAt, span)
  return found === undefined
    ? undefined
    : { x: origin.x + dir[0] * found, y: origin.y + dir[1] * found }
}

function sampleOutside(
  image: RgbaImage,
  origin: Point,
  dir: [number, number],
  span: number,
): [number, number, number] | undefined {
  const [rs, gs, bs]: [number[], number[], number[]] = [[], [], []]
  for (let o = 0.5 * span; o <= span; o += 0.75) {
    const [x, y] = [origin.x + dir[0] * o, origin.y + dir[1] * o]
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return undefined
    const [rv, gv, bv] = sampleRgb(image, x, y)
    rs.push(rv)
    gs.push(gv)
    bs.push(bv)
  }
  return rs.length >= 3 ? [upperMedian(rs), upperMedian(gs), upperMedian(bs)] : undefined
}

function halfContrastDrop(distAt: (o: number) => number, span: number): number | undefined {
  const inner: number[] = []
  const outer: number[] = []
  for (let o = -span; o <= -0.4 * span; o += 0.75) inner.push(distAt(o))
  for (let o = 0.5 * span; o <= span; o += 0.75) outer.push(distAt(o))
  const [hi, lo] = [upperMedian(inner), upperMedian(outer)]
  if (hi - lo < 18) return undefined
  const mid = (hi + lo) / 2
  const step = 0.25
  let found: number | undefined
  let prev = distAt(-span)
  for (let o = -span + step; o <= span; o += step) {
    const v = distAt(o)
    if (prev >= mid && v < mid) {
      const cand = o - step + ((prev - mid) / (prev - v)) * step
      if (found === undefined || Math.abs(cand) < Math.abs(found)) found = cand
    }
    prev = v
  }
  return found
}

/** Verifies ID-1 aspect ratio (perspective-corrected when vanishing lines exist) and builds the card calibration. */
function verifyCard(
  image: RgbaImage,
  refined: { corners: Quad; support: number; relRms: number },
  paperArea: number,
): ReferenceObjectFit | undefined {
  const { corners, support, relRms } = refined
  if (polygonArea(corners) > 0.65 * paperArea || !plausibleCardQuad(corners, 0.25)) return undefined
  const [horiz, vert] = averageSides(corners)
  const landscape = horiz >= vert
  const widthMm = landscape ? ID1_CARD.widthMm : ID1_CARD.heightMm
  const heightMm = landscape ? ID1_CARD.heightMm : ID1_CARD.widthMm
  const aspect = recoveredAspectRatio(corners, image.width, image.height)
  const expected = landscape ? ID1_ASPECT : 1 / ID1_ASPECT
  if (!aspectMatches(aspect, expected)) return undefined
  const rect = rectangleScaleAtCentre(corners, widthMm, heightMm)
  if (!rect) return undefined
  const calibration = { kind: 'rectangle' as const, corners, widthMm, heightMm }
  const choice: ReferenceObjectChoice = {
    id: 'id1',
    kind: 'card',
    name: 'ID-1',
    sizeMm: ID1_CARD.widthMm,
    otherSizeMm: ID1_CARD.heightMm,
    pxPerMm: rect.pxPerMm,
    calibration,
  }
  const aspectFit = Math.exp(-Math.abs(aspect.ratio / expected - 1) / 0.12)
  return {
    kind: 'card',
    id: 'id1',
    name: 'ID-1',
    sure: true,
    score: clamp(0.96 * support * Math.exp(-relRms / 0.008) * (0.7 + 0.3 * aspectFit), 0, 1),
    pxPerMm: rect.pxPerMm,
    centre: rect.centre,
    calibration,
    choices: [choice],
  }
}

function averageSides(c: Quad): [number, number] {
  const top = Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y)
  const bot = Math.hypot(c[2].x - c[3].x, c[2].y - c[3].y)
  const left = Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y)
  const right = Math.hypot(c[2].x - c[1].x, c[2].y - c[1].y)
  return [(top + bot) / 2, (left + right) / 2]
}

function aspectMatches(
  aspect: { ratio: number; mode: 'projective' | 'single-tilt' | 'fronto' },
  expected: number,
): boolean {
  if (aspect.mode === 'projective') return Math.abs(aspect.ratio / expected - 1) <= 0.085
  // Near fronto-parallel: reject squares (1.0), 4:3 (1.33), A4/A5 (1.414), 3:2 (1.50) and 16:9 (1.78).
  if (aspect.mode === 'fronto') return Math.abs(aspect.ratio / expected - 1) <= 0.04
  // Single-axis tilt (one vanishing point at infinity): allow cos(35 deg) foreshortening on one side.
  const rel = aspect.ratio / expected
  return rel >= 0.8 && rel <= 1.25
}

/** Recovers the 3D width/height aspect ratio of a planar rectangle from its 4 projected image corners (Zhang 2000). */
function recoveredAspectRatio(
  corners: Quad,
  width: number,
  height: number,
): { ratio: number; mode: 'projective' | 'single-tilt' | 'fronto' } {
  const [horiz, vert] = averageSides(corners)
  const ratio2d = horiz / Math.max(1e-6, vert)
  let h: ReturnType<typeof toMatrix>
  try {
    h = toMatrix(solveHomography(rectangleCorners(1, 1), corners))
  } catch {
    return { ratio: ratio2d, mode: 'single-tilt' }
  }
  const [cx, cy] = [width / 2, height / 2]
  const [u1, v1, w1] = [h[0] - cx * h[6], h[3] - cy * h[6], h[6]]
  const [u2, v2, w2] = [h[1] - cx * h[7], h[4] - cy * h[7], h[7]]
  const maxSide = Math.max(width, height)
  const wScale = Math.max(1e-9, Math.abs(h[8]))
  // Both edge pairs nearly parallel in the image (dimensionless perspective ratio per unit side): fronto-parallel view.
  if (Math.abs(w1) / wScale < 0.003 && Math.abs(w2) / wScale < 0.003)
    return { ratio: ratio2d, mode: 'fronto' }
  const denom = w1 * w2
  if (Math.abs(denom) > 1e-10) {
    const f2 = -(u1 * u2 + v1 * v2) / denom
    if (f2 > (0.4 * maxSide) ** 2 && f2 < (12 * maxSide) ** 2) {
      const n1 = Math.sqrt((u1 * u1 + v1 * v1) / f2 + w1 * w1)
      const n2 = Math.sqrt((u2 * u2 + v2 * v2) / f2 + w2 * w2)
      if (n2 > 0 && Number.isFinite(n1 / n2)) return { ratio: n1 / n2, mode: 'projective' }
    }
  }
  return { ratio: ratio2d, mode: 'single-tilt' }
}

/** Checks convexity, internal angles, and opposite-edge agreement of a candidate card quad. */
function plausibleCardQuad(corners: Quad, aspectTol: number): boolean {
  for (let i = 0; i < 4; i++) {
    const [prev, cur, next] = [
      nth(corners, (i + 3) % 4),
      nth(corners, i),
      nth(corners, (i + 1) % 4),
    ]
    const [ax, ay, bx, by] = [prev.x - cur.x, prev.y - cur.y, next.x - cur.x, next.y - cur.y]
    // Clockwise on screen (y down): prev -> cur -> next turns right, so (prev-cur) x (next-cur) < 0.
    if (ax * by - ay * bx >= 0) return false
    const cos = (ax * bx + ay * by) / Math.max(1e-9, Math.hypot(ax, ay) * Math.hypot(bx, by))
    if (Math.abs(cos) > 0.62) return false
  }
  const s0 = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y)
  const s1 = Math.hypot(corners[2].x - corners[1].x, corners[2].y - corners[1].y)
  const s2 = Math.hypot(corners[3].x - corners[2].x, corners[3].y - corners[2].y)
  const s3 = Math.hypot(corners[0].x - corners[3].x, corners[0].y - corners[3].y)
  if (Math.min(s0, s2) / Math.max(s0, s2) < 0.62 || Math.min(s1, s3) / Math.max(s1, s3) < 0.62)
    return false
  const r = Math.max((s0 + s2) / Math.max(1e-6, s1 + s3), (s1 + s3) / Math.max(1e-6, s0 + s2))
  return r >= ID1_ASPECT * (1 - aspectTol) && r <= ID1_ASPECT * (1 + aspectTol)
}

/** Orders 4 corners clockwise on screen (y down) starting at top-left (smallest x + y). */
function orderCornersClockwise(pts: readonly Point[]): Quad | undefined {
  if (pts.length !== 4) return undefined
  const c = quadCentre(pts)
  const sorted = pts.toSorted(
    (a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x),
  )
  let [tl, best] = [0, Number.POSITIVE_INFINITY]
  for (let i = 0; i < 4; i++) {
    const p = nth(sorted, i)
    if (p.x + p.y < best) [best, tl] = [p.x + p.y, i]
  }
  return [
    nth(sorted, tl),
    nth(sorted, (tl + 1) % 4),
    nth(sorted, (tl + 2) % 4),
    nth(sorted, (tl + 3) % 4),
  ]
}

function quadCentre(pts: readonly Point[]): Point {
  let [x, y] = [0, 0]
  for (const p of pts) [x, y] = [x + p.x, y + p.y]
  return { x: x / pts.length, y: y / pts.length }
}

function polygonArea(pts: readonly Point[]): number {
  let sum = 0
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [nth(pts, i), nth(pts, (i + 1) % pts.length)]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

/** Total least squares unit-normal line `a x + b y + c = 0` through `pts`. */
function fitLine(pts: readonly Point[]): Line2 | undefined {
  if (pts.length < 2) return undefined
  const c = quadCentre(pts)
  let [sxx, sxy, syy] = [0, 0, 0]
  for (const p of pts) {
    const [dx, dy] = [p.x - c.x, p.y - c.y]
    sxx += dx * dx
    sxy += dx * dy
    syy += dy * dy
  }
  const phi = 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI / 2
  const [a, b] = [Math.cos(phi), Math.sin(phi)]
  return { a, b, c: -(a * c.x + b * c.y) }
}

/** Robust line fit by deterministic pair sampling and inlier refitting. */
function fitLineRobust(
  pts: readonly Point[],
  tolerance: number,
): { line: Line2; inliers: Point[]; rms: number } | undefined {
  if (pts.length < 4) return undefined
  let bestInliers: Point[] = []
  const step = Math.max(1, Math.floor(pts.length / 12))
  for (let i = 0; i < pts.length; i += step)
    for (let j = i + Math.max(2, step); j < pts.length; j += step) {
      const [p, q] = [nth(pts, i), nth(pts, j)]
      const d = Math.hypot(q.x - p.x, q.y - p.y)
      if (d < 4) continue
      const [a, b] = [-(q.y - p.y) / d, (q.x - p.x) / d]
      const c = -(a * p.x + b * p.y)
      const inliers = pts.filter((pt) => Math.abs(a * pt.x + b * pt.y + c) <= tolerance)
      if (inliers.length > bestInliers.length) bestInliers = inliers
    }
  const line = bestInliers.length >= 4 ? fitLine(bestInliers) : undefined
  if (!line) return undefined
  const finalInliers = pts.filter(
    (pt) => Math.abs(line.a * pt.x + line.b * pt.y + line.c) <= tolerance,
  )
  const finalLine = fitLine(finalInliers) ?? line
  const rms = Math.sqrt(
    finalInliers.reduce(
      (s, pt) => s + (finalLine.a * pt.x + finalLine.b * pt.y + finalLine.c) ** 2,
      0,
    ) / Math.max(1, finalInliers.length),
  )
  return { line: finalLine, inliers: finalInliers, rms }
}

function intersectLines(l1: Line2, l2: Line2): Point | undefined {
  const det = l1.a * l2.b - l2.a * l1.b
  if (Math.abs(det) < 1e-8) return undefined
  return {
    x: (l1.b * l2.c - l2.b * l1.c) / det,
    y: (l2.a * l1.c - l1.a * l2.c) / det,
  }
}
