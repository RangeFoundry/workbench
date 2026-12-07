/** Metric mm ruler/tape detector: finds straight graduation edges and verifies the 1 / 5 / 10 mm tick hierarchy. */
import { type Point, solveLinear } from '@rangefoundry/shot-groups'
import { nth } from '@rangefoundry/statistics'
import {
  type ColorGrid,
  colorGridToImage,
  type ForegroundPart,
  foregroundParts,
  sampleRgb,
} from './foreground-grid.ts'
import type { RgbaImage } from './image.ts'
import { clamp, components, median1 } from './raster-ops.ts'
import type { ReferenceObjectChoice, ReferenceObjectFit } from './reference-types.ts'

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- loop bounds keep index in range
const f32 = (a: Float32Array, i: number) => a[i] as number
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- loop bounds keep index in range
const u8 = (a: Uint8Array | Uint8ClampedArray, i: number) => a[i] as number

type EdgeCandidate = {
  a: Point
  b: Point
  /** Unit vector pointing from the edge into the ruler body. */
  nx: number
  ny: number
  /** Maximum perpendicular scan depth in image px. */
  depth: number
}

type StripScan = {
  edge: EdgeCandidate
  ux: number
  uy: number
  luma: Float32Array
  nS: number
  nD: number
  stepS: number
}

/** Finds a ruler or tape with mm graduations on the photo; undefined when no metric 1/5/10 mm graduation edge is found. */
export function findRuler(image: RgbaImage, grid: ColorGrid): ReferenceObjectFit | undefined {
  const candidates = [...stripCandidates(grid), ...gradientRibbonCandidates(image)]
  let best: ReferenceObjectFit | undefined
  for (const edge of deduplicateEdges(candidates)) {
    const fit = analyzeRulerEdge(image, edge)
    if (fit && (!best || fit.score > best.score)) best = fit
  }
  return best
}

/** Long edges of elongated foreground strips (metal, yellow, dark rulers, including ones reaching the photo edge). */
function stripCandidates(grid: ColorGrid): EdgeCandidate[] {
  const area = grid.width * grid.height
  const parts = foregroundParts(grid, {
    thresholds: [22, 36, 55, 85],
    minArea: Math.max(150, Math.round(0.002 * area)),
    maxArea: Math.round(0.45 * area),
    allowBorder: true,
  })
  const minLen = 0.14 * Math.min(grid.width, grid.height)
  return parts.flatMap((p) => stripEdgesOf(p, grid, minLen))
}

function stripEdgesOf(p: ForegroundPart, grid: ColorGrid, minLen: number): EdgeCandidate[] {
  if (!(p.l2 > 0) || p.l1 / p.l2 < 5) return []
  const [ux, uy] = [Math.cos(p.angle), Math.sin(p.angle)]
  const [vx, vy] = [-uy, ux]
  const pts = p.outline.map((pt) => {
    const [dx, dy] = [pt.x - p.centreX, pt.y - p.centreY]
    return { u: dx * ux + dy * uy, v: dx * vx + dy * vy }
  })
  const [u0, u1, v0, v1] = uvBounds(pts)
  const [len, wid] = [u1 - u0, v1 - v0]
  if (len < minLen || wid < 6 || len / wid < 2.2) return []
  const toImg = (u: number, v: number) =>
    colorGridToImage(grid, { x: p.centreX + ux * u + vx * v, y: p.centreY + uy * u + vy * v })
  const depth = clamp(wid * grid.blockSize * 0.65, 22, 95)
  const band = Math.max(2, 0.2 * wid)
  const cImg = toImg(0, 0)
  // Fit each long side separately so perspective convergence does not drift the scan off the graduation edge.
  return ([v0, v1] as const).flatMap((bound) => {
    const side = pts.filter(
      (q) => Math.abs(q.v - bound) <= band && q.u >= u0 + 0.08 * len && q.u <= u1 - 0.08 * len,
    )
    const fitted = fitLinearVU(side)
    const pA = toImg(u0, fitted ? fitted.a + fitted.b * u0 : bound)
    const pB = toImg(u1, fitted ? fitted.a + fitted.b * u1 : bound)
    const edge = inwardEdge(pA, pB, cImg, depth)
    return edge ? [edge] : []
  })
}

function inwardEdge(pA: Point, pB: Point, cImg: Point, depth: number): EdgeCandidate | undefined {
  const eLen = Math.hypot(pB.x - pA.x, pB.y - pA.y)
  if (eLen < 60) return undefined
  const [eux, euy] = [(pB.x - pA.x) / eLen, (pB.y - pA.y) / eLen]
  let [enx, eny] = [-euy, eux]
  const mid = { x: (pA.x + pB.x) / 2, y: (pA.y + pB.y) / 2 }
  if ((cImg.x - mid.x) * enx + (cImg.y - mid.y) * eny < 0) [enx, eny] = [-enx, -eny]
  return { a: pA, b: pB, nx: enx, ny: eny, depth }
}

function uvBounds(pts: readonly { u: number; v: number }[]): [number, number, number, number] {
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const q of pts) {
    u0 = Math.min(u0, q.u)
    u1 = Math.max(u1, q.u)
    v0 = Math.min(v0, q.v)
    v1 = Math.max(v1, q.v)
  }
  return [u0, u1, v0, v1]
}

/** Ordinary least squares v(u) = a + b * u for one long edge of a ruler strip. */
function fitLinearVU(
  pts: readonly { u: number; v: number }[],
): { a: number; b: number } | undefined {
  if (pts.length < 4) return undefined
  const n = pts.length
  let [su, sv, suu, suv] = [0, 0, 0, 0]
  for (const p of pts) {
    su += p.u
    sv += p.v
    suu += p.u * p.u
    suv += p.u * p.v
  }
  const det = n * suu - su * su
  if (!(det > 1e-6)) return undefined
  const b = (n * suv - su * sv) / det
  return { a: (sv - b * su) / n, b }
}

/** Finds elongated high-gradient ribbons created by dense tick marks, even on a white ruler over white paper. */
function gradientRibbonCandidates(image: RgbaImage): EdgeCandidate[] {
  const { w, h, s, mask } = gradientMask(image)
  const minLen = 0.14 * Math.min(w, h)
  const out: EdgeCandidate[] = []
  for (const pix of components(mask, w, h)) out.push(...ribbonEdgesOf(pix, { w, h, s, minLen }))
  return out
}

function gradientMask(image: RgbaImage) {
  const s = Math.max(1, Math.ceil(Math.max(image.width, image.height) / 640))
  const [w, h] = [Math.max(1, Math.ceil(image.width / s)), Math.max(1, Math.ceil(image.height / s))]
  const grey = downsampledGrey(image, w, h, s)
  const grad = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const j = y * w + x
      grad[j] =
        Math.abs(f32(grey, j + 1) - f32(grey, j - 1)) +
        Math.abs(f32(grey, j + w) - f32(grey, j - w))
    }
  const smooth = boxSmooth(grad, w, h, 3)
  const sample: number[] = []
  const stride = Math.max(1, Math.floor((w * h) / 10000))
  for (let i = 0; i < w * h; i += stride) sample.push(f32(smooth, i))
  const sorted = sample.toSorted((a, b) => a - b)
  const thresh = Math.max(
    16,
    nth(sorted, Math.min(sorted.length - 1, Math.floor(0.92 * sorted.length))),
  )
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) mask[i] = f32(smooth, i) >= thresh ? 1 : 0
  return { w, h, s, mask }
}

function downsampledGrey(image: RgbaImage, w: number, h: number, s: number): Float32Array {
  const grey = new Float32Array(w * h)
  const cnt = new Float32Array(w * h)
  const d = image.data
  for (let y = 0; y < image.height; y++) {
    const row = Math.floor(y / s) * w
    for (let x = 0; x < image.width; x++) {
      const i = (y * image.width + x) * 4
      const j = row + Math.floor(x / s)
      grey[j] = f32(grey, j) + 0.299 * u8(d, i) + 0.587 * u8(d, i + 1) + 0.114 * u8(d, i + 2)
      cnt[j] = f32(cnt, j) + 1
    }
  }
  for (let j = 0; j < w * h; j++) grey[j] = f32(grey, j) / (f32(cnt, j) || 1)
  return grey
}

function ribbonEdgesOf(
  pix: readonly number[],
  g: { w: number; h: number; s: number; minLen: number },
): EdgeCandidate[] {
  if (pix.length < 80 || pix.length > 0.2 * g.w * g.h) return []
  const m = pixelMoments(pix, g.w)
  if (m.l1 / Math.max(0.5, m.l2) < 9) return []
  const [ux, uy] = [Math.cos(m.angle), Math.sin(m.angle)]
  const [vx, vy] = [-uy, ux]
  const pts = pix.map((idx) => {
    const [dx, dy] = [(idx % g.w) - m.mx, Math.trunc(idx / g.w) - m.my]
    return { u: dx * ux + dy * uy, v: dx * vx + dy * vy }
  })
  const [u0, u1, v0, v1] = uvBounds(pts)
  const [len, wid] = [u1 - u0, v1 - v0]
  if (len < g.minLen || len / Math.max(1, wid) < 3.5) return []
  const toImg = (u: number, v: number) => ({
    x: (m.mx + ux * u + vx * v + 0.5) * g.s - 0.5,
    y: (m.my + uy * u + vy * v + 0.5) * g.s - 0.5,
  })
  const depth = clamp((wid + 8) * g.s, 26, 95)
  return [
    { a: toImg(u0, v0 - 2), b: toImg(u1, v0 - 2), nx: vx, ny: vy, depth },
    { a: toImg(u0, v1 + 2), b: toImg(u1, v1 + 2), nx: -vx, ny: -vy, depth },
  ]
}

function pixelMoments(pix: readonly number[], w: number) {
  let [sx, sy, sxx, sxy, syy] = [0, 0, 0, 0, 0]
  for (const idx of pix) {
    const [x, y] = [idx % w, Math.trunc(idx / w)]
    sx += x
    sy += y
    sxx += x * x
    sxy += x * y
    syy += y * y
  }
  const n = pix.length
  const [mx, my] = [sx / n, sy / n]
  const [vxx, vxy, vyy] = [sxx / n - mx * mx, sxy / n - mx * my, syy / n - my * my]
  const mid = (vxx + vyy) / 2
  const rad = Math.hypot((vxx - vyy) / 2, vxy)
  return { mx, my, l1: mid + rad, l2: mid - rad, angle: 0.5 * Math.atan2(2 * vxy, vxx - vyy) }
}

function boxSmooth(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h)
  const out = new Float32Array(w * h)
  const k = 2 * r + 1
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let dx = -r; dx <= r; dx++) s += f32(src, row + clamp(x + dx, 0, w - 1))
      tmp[row + x] = s / k
    }
  }
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      let s = 0
      for (let dy = -r; dy <= r; dy++) s += f32(tmp, clamp(y + dy, 0, h - 1) * w + x)
      out[y * w + x] = s / k
    }
  return out
}

/** Keeps distinct ruler edge candidates (merging nearly collinear overlapping edges). */
function deduplicateEdges(list: readonly EdgeCandidate[]): EdgeCandidate[] {
  const out: EdgeCandidate[] = []
  for (const e of list) {
    if (Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) < 90) continue
    const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 }
    const dup = out.some((o) => {
      const oMid = { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 }
      return e.nx * o.nx + e.ny * o.ny > 0.96 && Math.hypot(mid.x - oMid.x, mid.y - oMid.y) < 16
    })
    if (!dup) out.push(e)
  }
  return out.slice(0, 12)
}

/** Samples the graduation strip at full resolution and tests both dark-on-light and light-on-dark ticks. */
function analyzeRulerEdge(image: RgbaImage, edge: EdgeCandidate): ReferenceObjectFit | undefined {
  const len = Math.hypot(edge.b.x - edge.a.x, edge.b.y - edge.a.y)
  const [ux, uy] = [(edge.b.x - edge.a.x) / len, (edge.b.y - edge.a.y) / len]
  const stepS = 0.5
  const nS = Math.floor(len / stepS)
  const nD = Math.min(96, Math.max(20, Math.round(edge.depth)))
  if (nS < 160) return undefined
  const luma = new Float32Array(nD * nS)
  for (let d = 0; d < nD; d++)
    for (let i = 0; i < nS; i++) {
      const s = i * stepS
      const [rv, gv, bv] = sampleRgb(
        image,
        edge.a.x + ux * s + edge.nx * d,
        edge.a.y + uy * s + edge.ny * d,
      )
      luma[d * nS + i] = 0.299 * rv + 0.587 * gv + 0.114 * bv
    }
  const scan: StripScan = { edge, ux, uy, luma, nS, nD, stepS }
  let best: ReferenceObjectFit | undefined
  for (const darkTicks of [true, false]) {
    const fit = analyzeStripPolarity(scan, darkTicks)
    if (fit && (!best || fit.score > best.score)) best = fit
  }
  return best
}

/** Extracts tick contrast per depth row, finds the 1 mm period, tracks peaks and checks the 1/5/10 mm hierarchy. */
function analyzeStripPolarity(scan: StripScan, darkTicks: boolean): ReferenceObjectFit | undefined {
  const { contrast, bestScore, tickStart, bestPeriod } = stripContrastAndPeriod(scan, darkTicks)
  if (tickStart < 0) return undefined
  const sig = smoothedBand(contrast, scan.nS, scan.nD, tickStart)
  const tracked = trackTicks(sig, bestPeriod / scan.stepS)
  if (tracked.length < 15) return undefined
  const maxShift = Math.max(3, Math.floor(0.42 * (bestPeriod / scan.stepS)))
  const lengths = tracked.map((pos) =>
    tickExtent(contrast, {
      nS: scan.nS,
      nD: scan.nD,
      sIdx: Math.round(pos),
      d0: tickStart,
      maxShift,
    }),
  )
  const metric = verifyMetricCadence(lengths)
  if (!metric) return undefined
  return buildRulerFit({ scan, tracked, tickStart, bestScore, strength: metric.strength })
}

function stripContrastAndPeriod(scan: StripScan, darkTicks: boolean) {
  const { luma, nS, nD, stepS } = scan
  const win = Math.min(48, Math.floor(nS / 6))
  const contrast = new Float32Array(nD * nS)
  const rowScore = new Float32Array(nD)
  const rowPeriod = new Float32Array(nD)
  const c0 = Math.max(0, Math.floor(nS / 2) - 240)
  const c1 = Math.min(nS, Math.floor(nS / 2) + 240)
  for (let d = 0; d < nD; d++) {
    fillRowContrast({ luma, contrast, baseRow: d * nS, nS, win, darkTicks })
    const per = findCombPeriod(contrast, d * nS + c0, c1 - c0, stepS)
    if (per) [rowScore[d], rowPeriod[d]] = [per.score, per.period]
  }
  return { contrast, ...selectShallowTickBand(rowScore, rowPeriod, nD) }
}

function fillRowContrast(o: {
  luma: Float32Array
  contrast: Float32Array
  baseRow: number
  nS: number
  win: number
  darkTicks: boolean
}) {
  const { luma, contrast, baseRow, nS, win, darkTicks } = o
  // Local baseline sampled in blocks of `win` samples so lighting gradients cancel.
  for (let i = 0; i < nS; i++) {
    const [a0, a1] = [Math.max(0, i - win), Math.min(nS - 1, i + win)]
    let extreme = f32(luma, baseRow + i)
    for (let k = a0; k <= a1; k += 4) {
      const v = f32(luma, baseRow + k)
      extreme = darkTicks ? Math.max(extreme, v) : Math.min(extreme, v)
    }
    const delta = darkTicks ? extreme - f32(luma, baseRow + i) : f32(luma, baseRow + i) - extreme
    contrast[baseRow + i] = Math.max(0, delta)
  }
}

/** Picks the shallowest depth band with strong 1 mm periodicity, avoiding deeper 5 mm-only bands. */
function selectShallowTickBand(rowScore: Float32Array, rowPeriod: Float32Array, nD: number) {
  let [bestD, bestScore] = [-1, 0.24]
  for (let d = 1; d < nD - 3; d++)
    if (f32(rowScore, d) > bestScore) [bestScore, bestD] = [f32(rowScore, d), d]
  if (bestD < 0) return { tickStart: -1, bestScore: 0, bestPeriod: 0 }
  let [tickStart, bestPeriod] = [bestD, f32(rowPeriod, bestD)]
  for (let d = 1; d < bestD; d++)
    if (f32(rowScore, d) >= 0.65 * bestScore && f32(rowPeriod, d) <= bestPeriod * 1.08) {
      ;[tickStart, bestPeriod] = [d, f32(rowPeriod, d)]
      break
    }
  return { tickStart, bestScore, bestPeriod }
}

/** Averages 3 depth rows at `d0` and smooths once so flat-top ticks peak at their exact center. */
function smoothedBand(contrast: Float32Array, nS: number, nD: number, d0: number): Float32Array {
  const d1 = Math.min(nD - 1, d0 + 2)
  const raw = new Float32Array(nS)
  for (let i = 0; i < nS; i++) {
    let s = 0
    for (let d = d0; d <= d1; d++) s += f32(contrast, d * nS + i)
    raw[i] = s / (d1 - d0 + 1)
  }
  const sig = new Float32Array(nS)
  for (let i = 0; i < nS; i++)
    sig[i] =
      0.25 * f32(raw, Math.max(0, i - 1)) +
      0.5 * f32(raw, i) +
      0.25 * f32(raw, Math.min(nS - 1, i + 1))
  return sig
}

function buildRulerFit(o: {
  scan: StripScan
  tracked: readonly number[]
  tickStart: number
  bestScore: number
  strength: number
}): ReferenceObjectFit | undefined {
  const { scan, tracked, tickStart, bestScore, strength } = o
  const midIdx = Math.floor(tracked.length / 2)
  const fit = fitTickCurve(tracked, midIdx, scan.stepS)
  if (!fit || fit.pxPerMm < 2.2 || fit.pxPerMm > 50 || fit.residualRel > 0.08) return undefined
  const half = Math.min(midIdx, tracked.length - 1 - midIdx)
  if (half < 7) return undefined
  const offsetD = tickStart + 1
  const atS = (s: number): Point => ({
    x: scan.edge.a.x + scan.ux * s + scan.edge.nx * offsetD,
    y: scan.edge.a.y + scan.uy * s + scan.edge.ny * offsetD,
  })
  const spanMm = 2 * half
  const calibration = {
    kind: 'line' as const,
    a: atS(nth(tracked, midIdx - half) * scan.stepS),
    b: atS(nth(tracked, midIdx + half) * scan.stepS),
    lengthMm: spanMm,
  }
  const choice: ReferenceObjectChoice = {
    id: 'ruler-mm',
    kind: 'ruler',
    name: 'mm',
    sizeMm: spanMm,
    pxPerMm: fit.pxPerMm,
    calibration,
  }
  return {
    kind: 'ruler',
    id: 'ruler-mm',
    name: 'mm',
    sure: true,
    score: clamp(
      0.92 * Math.min(1, bestScore / 0.55) * strength * Math.exp(-fit.residualRel / 0.05),
      0,
      1,
    ),
    pxPerMm: fit.pxPerMm,
    centre: atS(nth(tracked, midIdx) * scan.stepS),
    calibration,
    choices: [choice],
  }
}

/** Harmonic comb score over normalized autocorrelation to find the fundamental 1 mm tick period in px. */
function findCombPeriod(
  buf: Float32Array,
  offset: number,
  len: number,
  stepS: number,
): { period: number; score: number } | undefined {
  const ac = normalizedAutocorrelation(buf, offset, len, stepS)
  if (!ac) return undefined
  const minP = Math.max(4, Math.floor(2.4 / stepS))
  const maxP = Math.min(Math.floor((ac.length - 1) / 3), Math.ceil(36 / stepS))
  let [bestP, bestComb] = [-1, 0]
  for (let p = minP; p <= maxP; p++) {
    const comb = combScoreAt(ac, p)
    // Prefer the shortest fundamental period when a 2x harmonic ties within 5 %.
    if (comb > bestComb * 1.05) [bestComb, bestP] = [comb, p]
  }
  if (bestP < 0 || bestComb < 0.24) return undefined
  const [y0, y1, y2] = [f32(ac, bestP - 1), f32(ac, bestP), f32(ac, bestP + 1)]
  const denom = 2 * (y0 - 2 * y1 + y2)
  const shift = Math.abs(denom) > 1e-6 ? clamp((y0 - y2) / denom, -0.5, 0.5) : 0
  return { period: (bestP + shift) * stepS, score: bestComb }
}

function normalizedAutocorrelation(
  buf: Float32Array,
  offset: number,
  len: number,
  stepS: number,
): Float32Array | undefined {
  if (len < 80) return undefined
  let mean = 0
  for (let i = 0; i < len; i++) mean += f32(buf, offset + i)
  mean /= len
  if (mean < 2.5) return undefined
  let var0 = 0
  for (let i = 0; i < len; i++) var0 += (f32(buf, offset + i) - mean) ** 2
  if (var0 < len * 20) return undefined
  const maxLag = Math.min(Math.floor(len / 2), Math.ceil(140 / stepS))
  const ac = new Float32Array(maxLag + 1)
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0
    const n = len - lag
    for (let i = 0; i < n; i++)
      s += (f32(buf, offset + i) - mean) * (f32(buf, offset + i + lag) - mean)
    ac[lag] = s / (var0 * (n / len))
  }
  return ac
}

function combScoreAt(ac: Float32Array, p: number): number {
  if (f32(ac, p) < 0.25) return 0
  let [peaks, valleys, count] = [0, 0, 0]
  for (let k = 1; k <= 5; k++) {
    const pk = Math.round(k * p)
    if (pk >= ac.length) break
    peaks += f32(ac, pk)
    valleys += f32(ac, Math.round((k - 0.5) * p))
    count++
  }
  return count >= 3 ? (peaks - valleys) / count : 0
}

/** Tracks subpixel tick peaks outward from the center of `sig`, adapting step size smoothly to perspective. */
function trackTicks(sig: Float32Array, periodSamples: number): number[] {
  const mid = Math.floor(sig.length / 2)
  const half = Math.max(2, Math.round(0.6 * periodSamples))
  let [seed, bestVal] = [mid, -1]
  for (let i = Math.max(2, mid - half); i <= Math.min(sig.length - 3, mid + half); i++)
    if (f32(sig, i) > bestVal) [bestVal, seed] = [f32(sig, i), i]
  if (bestVal < 12) return []
  const seedPos = refinePeak(sig, seed)
  const minPeak = 0.28 * bestVal
  const left = walkTicks(sig, { seedPos, periodSamples, minPeak, dir: -1 }).toReversed()
  const right = walkTicks(sig, { seedPos, periodSamples, minPeak, dir: 1 })
  return [...left, seedPos, ...right]
}

function walkTicks(
  sig: Float32Array,
  o: { seedPos: number; periodSamples: number; minPeak: number; dir: 1 | -1 },
): number[] {
  const pts: number[] = []
  let [cur, step, missed] = [o.seedPos, o.periodSamples, 0]
  while (missed < 2) {
    const target = cur + o.dir * step
    const best = strongestPeakIn(sig, target - 0.35 * step, target + 0.35 * step, o.minPeak)
    if (best < 0) {
      missed++
      cur = target
      continue
    }
    const pos = refinePeak(sig, best)
    const gap = Math.abs(pos - cur) / (missed + 1)
    if (gap < 0.72 * o.periodSamples || gap > 1.28 * o.periodSamples) break
    // Interpolate any single skipped tick so index-to-mm stays locked.
    if (missed === 1) pts.push((cur + pos) / 2)
    pts.push(pos)
    step = 0.75 * step + 0.25 * gap
    cur = pos
    missed = 0
  }
  return pts
}

function strongestPeakIn(sig: Float32Array, loF: number, hiF: number, minPeak: number): number {
  const lo = Math.max(2, Math.floor(loF))
  const hi = Math.min(sig.length - 3, Math.ceil(hiF))
  let [best, peakVal] = [-1, minPeak]
  for (let i = lo; i <= hi; i++) {
    const v = f32(sig, i)
    if (v >= peakVal && v >= f32(sig, i - 1) && v >= f32(sig, i + 1)) [peakVal, best] = [v, i]
  }
  return best
}

function refinePeak(sig: Float32Array, i: number): number {
  const [y0, y1, y2] = [f32(sig, i - 1), f32(sig, i), f32(sig, i + 1)]
  const denom = 2 * (y0 - 2 * y1 + y2)
  return Math.abs(denom) < 1e-6 ? i : i + clamp((y0 - y2) / denom, -0.5, 0.5)
}

/** Measures how many depth px a tick stays above 35 % of its peak contrast, tracking perspective shear along the tick. */
function tickExtent(
  contrast: Float32Array,
  o: { nS: number; nD: number; sIdx: number; d0: number; maxShift: number },
): number {
  const { nS, nD, sIdx, d0, maxShift } = o
  let s = clamp(sIdx, 2, nS - 3)
  let peak = 0
  for (let d = d0; d <= Math.min(nD - 1, d0 + 3); d++)
    peak = Math.max(peak, maxAround(contrast, d * nS, s))
  if (peak < 10) return 0
  const cutoff = 0.35 * peak
  let [end, gaps] = [d0, 0]
  for (let d = d0; d < nD; d++) {
    const next = trackRowPeak(contrast, d * nS, s, { nS, sIdx, maxShift })
    if (next.val >= cutoff) [s, end, gaps] = [next.pos, d, 0]
    else if (++gaps > 1) break
  }
  return end - d0 + 1
}

function trackRowPeak(
  contrast: Float32Array,
  row: number,
  s: number,
  lim: { nS: number; sIdx: number; maxShift: number },
) {
  let [pos, val] = [s, -1]
  for (let k = Math.max(1, s - 2); k <= Math.min(lim.nS - 2, s + 2); k++) {
    if (Math.abs(k - lim.sIdx) > lim.maxShift) continue
    const v = f32(contrast, row + k)
    if (v > val) [val, pos] = [v, k]
  }
  return { pos, val }
}

const maxAround = (buf: Float32Array, row: number, s: number) =>
  Math.max(f32(buf, row + s - 1), f32(buf, row + s), f32(buf, row + s + 1))

/** Verifies that every 5th and 10th tick is taller than 1 mm ticks, and rejects imperial mod-4/mod-8 rulers. */
function verifyMetricCadence(lengths: readonly number[]): { strength: number } | undefined {
  const metric = bestMetricPhase(lengths)
  if (!metric || metric.diff < 1.4 || metric.ratio < 1.18) return undefined
  // Reject imperial rulers (1/8" or 1/16") whose tall ticks repeat every 4 or 8 ticks.
  for (const impPeriod of [4, 8])
    if (bestPeriodDiff(lengths, impPeriod) >= metric.diff * 1.05) return undefined
  return { strength: clamp((metric.ratio - 1) / 0.5, 0.5, 1) }
}

function bestMetricPhase(lengths: readonly number[]): { diff: number; ratio: number } | undefined {
  let best: { diff: number; ratio: number } | undefined
  for (let phase = 0; phase < 10; phase++) {
    const cand = metricPhaseScore(lengths, phase)
    if (cand && (!best || cand.diff > best.diff)) best = cand
  }
  return best
}

function metricPhaseScore(lengths: readonly number[], phase: number) {
  const [l1, l5, l10]: [number[], number[], number[]] = [[], [], []]
  for (let i = 0; i < lengths.length; i++) {
    const m = (((i - phase) % 10) + 10) % 10
    const len = nth(lengths, i)
    if (m === 0) l10.push(len)
    else if (m === 5) l5.push(len)
    else l1.push(len)
  }
  if (l1.length < 6 || l5.length + l10.length < 2) return null
  const m1 = median1(l1)
  const m510 = median1([...l5, ...l10])
  const m5 = l5.length ? median1(l5) : m510
  const m10 = l10.length ? median1(l10) : m510
  if (m10 < 0.92 * m5) return null
  return { diff: m510 - m1, ratio: m510 / Math.max(1, m1) }
}

function bestPeriodDiff(lengths: readonly number[], period: number): number {
  let best = -Infinity
  for (let phase = 0; phase < period; phase++) {
    const tall = lengths.filter((_, i) => (((i - phase) % period) + period) % period === 0)
    const short = lengths.filter((_, i) => (((i - phase) % period) + period) % period !== 0)
    if (tall.length >= 2 && short.length >= 4) best = Math.max(best, median1(tall) - median1(short))
  }
  return best
}

/** Fits quadratic s(k) = c0 + c1*k + c2*k^2 (k centered at midIdx) and returns midpoint pxPerMm and relative jitter. */
function fitTickCurve(
  tracked: readonly number[],
  midIdx: number,
  stepS: number,
): { pxPerMm: number; residualRel: number } | undefined {
  const a: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  const rhs = [0, 0, 0]
  for (let i = 0; i < tracked.length; i++) {
    const k = i - midIdx
    const y = nth(tracked, i) * stepS
    const q: [number, number, number] = [1, k, k * k]
    for (let r = 0; r < 3; r++) {
      rhs[r] = nth(rhs, r) + nth(q, r) * y
      const row = nth(a, r)
      for (let c = 0; c < 3; c++) row[c] = nth(row, c) + nth(q, r) * nth(q, c)
    }
  }
  const sol = solveLinear(a, rhs)
  if (!sol || sol.some((v) => !Number.isFinite(v))) return undefined
  const [c0, c1, c2] = [nth(sol, 0), nth(sol, 1), nth(sol, 2)]
  if (!(c1 > 0)) return undefined
  const errs = tracked.map((pos, i) => {
    const k = i - midIdx
    return Math.abs(pos * stepS - (c0 + c1 * k + c2 * k * k))
  })
  return { pxPerMm: c1, residualRel: median1(errs) / c1 }
}
