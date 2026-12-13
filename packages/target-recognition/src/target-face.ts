/** Face plane, center and scale from two or more concentric ellipses (the conic pencil); pure, so it runs in the worker. */

import {
  applyMatrix,
  type Conic,
  concentricPlane,
  conicOf,
  type Ellipse,
  ellipsePoint,
  type FaceLength,
  inv3,
  largestGap,
  type Matrix,
  mapMatrix,
  meanRadius,
  mul3,
  type Point,
  ransacEllipse,
} from '@rangefoundry/shot-groups'
import { nth, seededUniforms } from '@rangefoundry/statistics'
import { blackAreas, type Grid, grayGrid, gridToImage, imageToGrid, refineEdge, ridges } from './face-image.ts'
import type { FaceLabel } from './hole-detection.ts'
import type { RgbaImage } from './image.ts'

/** What the face search reads of a target face record; the `TargetFace` of `@rangefoundry/schema` is one. */
export interface PrintedFace {
  readonly id: string
  readonly name: string
  readonly rings: readonly { readonly value: number; readonly diameter: FaceLength }[]
  readonly innerTen?: { readonly diameter: FaceLength } | undefined
  readonly blackDiameter: FaceLength
  readonly photoSearch?: boolean | undefined
  /** Scoring centers of a sheet with several faces, mm from the sheet center (x right, y up). */
  readonly bulls?: readonly { readonly x: FaceLength; readonly y: FaceLength }[] | undefined
  /** Size of the sheet the face is printed on. */
  readonly paper?: { readonly width: FaceLength; readonly height: FaceLength } | undefined
}

/** A ring line found on the photo. */
export type Ring = {
  /** Ellipse in image px. */
  ellipse: Ellipse
  /** Share of the ellipse the ridge points cover, 0..1. */
  arc: number
  points: number
}

/** The coarse grid of the black area search is about this many px on the longer side. */
const COARSE = 500
/** The crop around the black area for the ring lines is about this many px on its side. */
const FINE = 1400
/** The black area is at most about this many grid px across on the crop for the ring lines. */
const BLACK_PX = 500
/** Rings of a face reach at most this many black radii from the center (2.61 on the air pistol face). */
const REACH = 2.8
/** A ring matches a face ring within this share of its radius (3 %; the true matches on the local photos are within 1.7 %). */
const TOLERANCE = 0.03
/** Faces within this score of the best (half a ring) are ratio twins: a ring the photo misses or a false one can make another face fit as well. */
export const TIE = 0.5
/** A known scale and the scale a face needs for the black area found differ by at most this share. */
export const SCALE_TOLERANCE = 0.2
/** A face needs the black edge and at least this many matched rings. */
export const MIN_RINGS = 3
/** The search stops at a fit this good (score), else it tries every black area candidate. */
const SURE = 3
/** A fit is applied without a question with this many rings matched and this score. */
const SURE_RINGS = 4
const SURE_SCORE = 2.5
/** Empty until counts from real photos exist, so a face's confidence is undefined. */
const FIRST_CHOICES: Readonly<Record<number, { right: number; wrong: number }>> = {}
/** Numerals stand on the two axes within this many mm of them (the digits of the local 25 m faces are 4 to 9 mm tall), between the ring lines. */
const NUMERAL_WIDTH = 6
/** Quarter marks of the black area stand on an axis within this share of a hole diameter and within this many hole diameters of its edge (own values). */
const QUARTER_WIDTH = 0.5
const QUARTER_REACH = 1
/** The rings rectify to circles within this share of the black radius (rms). */
const MAX_RMS = 0.015
/** A black area within this share of the black diameter of where a bull of the sheet lies is that bull's face. */
const BULL_REACH = 0.25
/** shortcut: the sheet is upright within 45 degrees, as faces in a square repeat on a quarter turn; upgrade with the paper's edges or printed numbers. */
const MAX_TURN = Math.PI / 4
/** The other faces may correct the scale of the one face's rings by this share at most: those are within about 1 %. */
const MAX_RESCALE = 0.05
/** Each face matched lies within this share of the black diameter of where the turn and scale lay it: a sheet turned a quarter on the photo misses by more. */
const BULL_FIT = 0.025

function toImageEllipse(grid: Grid, e: Ellipse): Ellipse {
  const c = gridToImage(grid, { x: e.centreX, y: e.centreY })
  return {
    centreX: c.x,
    centreY: c.y,
    semiMajor: e.semiMajor * grid.blockSize,
    semiMinor: e.semiMinor * grid.blockSize,
    angle: e.angle,
  }
}
function toGridEllipse(grid: Grid, e: Ellipse): Ellipse {
  const c = imageToGrid(grid, { x: e.centreX, y: e.centreY })
  return {
    centreX: c.x,
    centreY: c.y,
    semiMajor: e.semiMajor / grid.blockSize,
    semiMinor: e.semiMinor / grid.blockSize,
    angle: e.angle,
  }
}

/** A ring's fragments lie at one normalized radius, so they group by it. */
function ringLines(image: RgbaImage, black: Ellipse): { black: Ellipse; rings: Ring[] } {
  const half = REACH * meanRadius(black)
  // the crop is cut at the photo's edge; its longer side sets the block size
  const box = {
    x0: Math.max(0, black.centreX - half),
    y0: Math.max(0, black.centreY - half),
    x1: Math.min(image.width, black.centreX + half),
    y1: Math.min(image.height, black.centreY + half),
  }
  // a black area of more than `BLACK_PX` px across is averaged down: a zoomed photo's thick lines stay lines
  const s1 = Math.max(
    1,
    Math.ceil(Math.max(box.x1 - box.x0, box.y1 - box.y0) / FINE),
    Math.round((2 * meanRadius(black)) / BLACK_PX),
  )
  const fine = grayGrid(image, s1, box)
  const blackFine = refineBlackEdge(fine, black)
  const uOf = normalizedRadius(conicOf(blackFine))
  const rb = meanRadius(blackFine)
  const { components } = ridges(fine, ringBandMask(fine, uOf), [1.2, 2], Math.max(12, Math.round(0.08 * rb)))
  const first = fitRingGroups(fine, groupFragments(components, uOf), rb)
  // Under steep perspective outer rings drift off the black edge's ellipse, so regroup on the face plane; near square-on one ring's pencil is noisier.
  const tilted = blackFine.semiMinor / blackFine.semiMajor < 0.9
  const plane = tilted
    ? ringPlane(
        blackFine,
        first.map((r) => toGridEllipse(fine, r.ellipse)),
      )
    : undefined
  const rings = plane
    ? fitRingGroups(
        fine,
        groupFragments(components, (x, y) => {
          const p = applyMatrix(plane, { x, y })
          return Math.hypot(p.x, p.y)
        }),
        rb,
      )
    : first
  return { black: toImageEllipse(fine, blackFine), rings }
}

/** The ring with the longest lever whose ratio agrees within 6 %; undefined without one. */
function ringPlane(black: Ellipse, rings: readonly Ellipse[]): Matrix | undefined {
  let best: Matrix | undefined
  let bestKey = 0
  for (const e of rings) {
    const mean = meanRadius(e) / meanRadius(black)
    const plane = concentricPlane(conicOf(black), conicOf(e))
    if (!plane || Math.abs(plane.ratio * mean - 1) > 0.06) continue
    const key = Math.abs(Math.log(mean))
    if (key > bestKey) [best, bestKey] = [plane.toPlane, key]
  }
  return best
}

type RadiusOf = (x: number, y: number) => number

/** The normalized radius of a point: 1 on the ellipse of `conic`. */
const normalizedRadius =
  (conic: Conic): RadiusOf =>
  (x, y) =>
    Math.sqrt(
      Math.max(0, conic[0] * x * x + conic[1] * x * y + conic[2] * y * y + conic[3] * x + conic[4] * y + conic[5] + 1),
    )

/** The black edge refined on the crop's grid, else the one found on the coarse grid; grid px. */
function refineBlackEdge(fine: Grid, black: Ellipse): Ellipse {
  const start = toGridEllipse(fine, black)
  const edge = refineEdge(fine, start, 0.06)
  return edge ? edge.ellipse : start
}

/** The band of normalized radii 0.12 to `REACH` that holds the rings, not the middle of the bull. */
function ringBandMask(fine: Grid, uOf: RadiusOf): Uint8Array {
  const mask = new Uint8Array(fine.width * fine.height)
  for (let y = 0; y < fine.height; y++)
    for (let x = 0; x < fine.width; x++) {
      const u = uOf(x, y)
      if (u >= 0.12 && u <= REACH) mask[y * fine.width + x] = 1
    }
  return mask
}

/** Spread within 6 %; the next fragment within 0.04 joins the group. */
function groupFragments(components: Point[][], uOf: RadiusOf): Point[][] {
  const frags = components
    .map((pts) => {
      const us = pts.map((p) => uOf(p.x, p.y))
      const mean = us.reduce((s, v) => s + v, 0) / us.length
      const sd = Math.sqrt(us.reduce((s, v) => s + (v - mean) ** 2, 0) / us.length)
      return { pts, mean, sd }
    })
    .filter((f) => f.sd <= 0.06 * f.mean)
    .toSorted((x, y) => x.mean - y.mean)
  const groups: Array<typeof frags> = []
  for (const f of frags) {
    const last = groups[groups.length - 1]
    const tail = last?.[last.length - 1]
    if (last && tail && f.mean - tail.mean <= 0.04) last.push(f)
    else groups.push([f])
  }
  return groups.map((group) => group.flatMap((f) => f.pts))
}

/** One robust ellipse per group of ridge points (`rb` the black radius, grid px), as rings in image px. */
function fitRingGroups(fine: Grid, groups: Point[][], rb: number): Ring[] {
  const rnd = seededUniforms(7)
  const rings: Ring[] = []
  for (const pts of groups) {
    if (pts.length < Math.max(30, 0.5 * rb)) continue
    const fit = ransacEllipse(
      pts,
      {
        tolerance: 1,
        minPoints: Math.max(30, Math.round(0.4 * pts.length)),
        rounds: 80,
        accept: (e) => e.semiMinor / e.semiMajor > 0.3 && meanRadius(e) < 4 * rb && meanRadius(e) > 0.1 * rb,
      },
      rnd,
    )
    if (!fit) continue
    const inl = fit.inliers.map((i) => nth(pts, i))
    const arc = 1 - largestGap(inl, fit.ellipse.centreX, fit.ellipse.centreY) / (2 * Math.PI)
    if (arc >= 0.3 && fit.rms < 0.8) rings.push({ ellipse: toImageEllipse(fine, fit.ellipse), arc, points: inl.length })
  }
  return rings
}

/** The rings that can belong to the face of `black`: concentric, alike in shape, each radius once. */
function concentric(black: Ellipse, rings: readonly Ring[]): Ring[] {
  const rho = meanRadius(black)
  const aspect = black.semiMinor / black.semiMajor
  const out: Ring[] = []
  for (const r of rings.toSorted((x, y) => y.points - x.points)) {
    const radius = meanRadius(r.ellipse)
    if (Math.abs(radius / rho - 1) < 0.025) continue
    if (Math.hypot(r.ellipse.centreX - black.centreX, r.ellipse.centreY - black.centreY) > 0.18 * rho) continue
    if (Math.abs(r.ellipse.semiMinor / r.ellipse.semiMajor - aspect) > 0.15) continue
    if (out.some((o) => Math.abs(meanRadius(o.ellipse) / radius - 1) < 0.025)) continue
    out.push(r)
  }
  return out.toSorted((x, y) => meanRadius(x.ellipse) - meanRadius(y.ellipse))
}

/** A ring of a face record, radius in mm. */
type FaceRing = { radius: number; label: string }

/** The circles a face prints besides its black edge: the scoring rings and the inner ten. */
function faceRings(face: PrintedFace): FaceRing[] {
  const list: FaceRing[] = face.rings.map((r) => ({
    radius: r.diameter.value / 2,
    label: String(r.value),
  }))
  const inner = face.innerTen?.diameter.value
  if (inner !== undefined && !list.some((r) => Math.abs(r.radius - inner / 2) < 1e-6))
    list.push({ radius: inner / 2, label: 'X' })
  return list
    .filter((r) => Math.abs(r.radius - face.blackDiameter.value / 2) > 1e-6)
    .toSorted((a, b) => b.radius - a.radius)
}

type FaceMatch<F extends PrintedFace = PrintedFace> = {
  face: F
  /** Higher is better; ties are faces whose rings the photo cannot tell apart. */
  score: number
  /** The rings found that match, with the ring they match. */
  matched: Array<{ ring: Ring; label: string; radius: number; error: number }>
}

/** The black edge fixes the scale; rings match within `TOLERANCE`, a known `scale` (image px per mm) drops other sizes, missing expected rings count a little against, `photoSearch: false` faces are skipped. */
export function matchFaces<F extends PrintedFace = PrintedFace>(
  black: Ellipse,
  rings: readonly Ring[],
  faces: readonly F[],
  { frame, scale }: { frame?: { width: number; height: number }; scale?: number | undefined } = {},
): FaceMatch<F>[] {
  const rho = meanRadius(black)
  const found = concentric(black, rings)
  const out: FaceMatch<F>[] = []
  for (const face of faces) {
    if (face.photoSearch === false) continue
    const s = rho / (face.blackDiameter.value / 2)
    if (scale && Math.abs(black.semiMajor / (face.blackDiameter.value / 2) / scale - 1) > SCALE_TOLERANCE) continue
    const list = faceRings(face)
    const matched = matchGreedily(pairCandidates(found, list, s), list)
    const expected = list.filter(
      (r) =>
        s * r.radius >= 0.15 * rho &&
        s * r.radius <= 2.9 * rho &&
        (!frame || shareInFrame(black, (s * r.radius) / rho, frame) >= 0.5),
    )
    const missing = expected.filter((r) => !matched.some((m) => m.radius === r.radius)).length
    out.push({ face, score: scoreMatch(matched, missing, found.length), matched })
  }
  return out.toSorted((a, b) => b.score - a.score)
}

/** Share of 24 points of the ellipse `e` grown `k` times about its center that lie in the frame. */
function shareInFrame(e: Ellipse, k: number, frame: { width: number; height: number }): number {
  const grown = { ...e, semiMajor: k * e.semiMajor, semiMinor: k * e.semiMinor }
  let inside = 0
  for (let i = 0; i < 24; i++) {
    const p = ellipsePoint(grown, (2 * Math.PI * i) / 24)
    if (p.x >= 0 && p.y >= 0 && p.x < frame.width && p.y < frame.height) inside++
  }
  return inside / 24
}

type Pair = { ring: Ring; j: number; i: number; error: number }

/** Every pair of a ring found (`j`) and a face ring (`i`, scaled by `s` px per mm) within `TOLERANCE`, closest first. */
function pairCandidates(found: readonly Ring[], list: readonly FaceRing[], s: number): Pair[] {
  return found
    .flatMap((ring, j) =>
      list.map((fr, i) => ({
        ring,
        j,
        i,
        error: Math.abs((s * fr.radius) / meanRadius(ring.ellipse) - 1),
      })),
    )
    .filter((p) => p.error <= TOLERANCE)
    .toSorted((a, b) => a.error - b.error)
}

/** The pairs taken closest first, each ring found and each face ring once. */
function matchGreedily(pairs: readonly Pair[], list: readonly FaceRing[]): FaceMatch['matched'] {
  const [usedFace, usedFound] = [new Set<number>(), new Set<number>()]
  const matched: FaceMatch['matched'] = []
  for (const p of pairs) {
    if (usedFace.has(p.i) || usedFound.has(p.j)) continue
    usedFace.add(p.i)
    usedFound.add(p.j)
    const face = nth(list, p.i)
    matched.push({
      ring: p.ring,
      label: face.label,
      radius: face.radius,
      error: p.error,
    })
  }
  return matched
}

/** Less 0.3 per expected ring missing and 0.1 per found ring unmatched. */
function scoreMatch(matched: FaceMatch['matched'], missing: number, found: number): number {
  let score = 0
  for (const m of matched) score += (0.6 + 0.4 * m.ring.arc) * (1 - m.error / (2 * TOLERANCE))
  return score - 0.3 * missing - 0.1 * (found - matched.length)
}

/** The target face on a photo: photo px to face mm (x right, y up from its center), its radii in mm. */
export type FaceGeometry = {
  toFace: Matrix
  outer: number
  black: number
  /** Radii of the scoring rings, mm (the numerals stand between them). */
  rings?: readonly number[]
}

/** The face plane on the photo. */
export type FacePlane = {
  /** Face center, image px. */
  centre: Point
  /** Image px to face mm (x right, y up from the center), the perspective included. */
  toFace: Matrix
  /** Image px per mm of the face at its center. */
  pxPerMm: number
  /** Root mean square of the ellipses' radial misfit on the face plane, mm. */
  rms: number
  /** Radius of the outer ring (or of the black edge when no face is known), mm. */
  outer: number
  /** The corners of the square about the outer ring as image px, top left first (y up). */
  corners: [Point, Point, Point, Point]
  /** The outer ring and the black edge as closed polylines of image px. */
  outline: Point[]
  blackOutline: Point[]
  /** Ellipses that gave the plane. */
  ellipses: number
  /** One ellipse gave the plane: the center is the ellipse's, biased under tilt. */
  approximate: boolean
}

/** The plane of a printed face fitted to a photo, with that face; on a sheet with `bulls`, the bull it lies on where the other faces seen tell it, the plane then turned to the sheet's axes. */
export type FaceFit<F extends PrintedFace = PrintedFace> = FacePlane & { face: F; bull?: number }

type Member = { ellipse: Ellipse; radius: number; arc: number }

/** A plane map (image px to unit circle) turned and mirrored so the face has x right and y up, scaled to mm. */
function oriented(toPlane: Matrix, radius: number, centre: Point): Matrix {
  const at = (p: Point) => applyMatrix(toPlane, p)
  const [c, ex, ey] = [at(centre), at({ x: centre.x + 1, y: centre.y }), at({ x: centre.x, y: centre.y + 1 })]
  const [jx, jy] = [
    { x: ex.x - c.x, y: ex.y - c.y },
    { x: ey.x - c.x, y: ey.y - c.y },
  ]
  // image y points down and the face's y up: a view that is not mirrored has a negative determinant
  const flip = jx.x * jy.y - jx.y * jy.x > 0 ? -1 : 1
  const phi = Math.atan2(jx.y * flip, jx.x)
  const [cs, sn] = [Math.cos(-phi), Math.sin(-phi)]
  const out = mul3(
    [radius, 0, 0, 0, radius, 0, 0, 0, 1],
    mul3([cs, -sn, 0, sn, cs, 0, 0, 0, 1], mul3([1, 0, 0, 0, flip, 0, 0, 0, 1], toPlane)),
  )
  const w = out[6] * centre.x + out[7] * centre.y + out[8]
  return mapMatrix(out, (v) => v / w)
}

/** The plane of `members` from a map to the unit circle of the first; undefined when it is singular. */
function planeOf(
  { toPlane, centre }: { toPlane: Matrix; centre: Point },
  members: Member[],
  { outer, black }: { outer: number; black: number },
  approximate: boolean,
): FacePlane | undefined {
  const toFace = oriented(toPlane, nth(members, 0).radius, centre)
  const inv = inv3(toFace)
  if (!inv) return undefined
  const toImg = (p: Point) => applyMatrix(inv, p)
  const centreImg = toImg({ x: 0, y: 0 })
  const [east, north] = [toImg({ x: 1, y: 0 }), toImg({ x: 0, y: 1 })]
  return {
    centre: centreImg,
    toFace,
    pxPerMm: Math.sqrt(
      Math.abs((east.x - centreImg.x) * (north.y - centreImg.y) - (east.y - centreImg.y) * (north.x - centreImg.x)),
    ),
    rms: planeMisfit(members, toFace),
    outer,
    ...planePolylines(inv, outer, black),
    ellipses: members.length,
    approximate,
  }
}

/** Root mean square of the radial misfit of 48 points of each ellipse on the face plane, mm. */
function planeMisfit(members: readonly Member[], toFace: Matrix): number {
  let [sum, count] = [0, 0]
  for (const m of members)
    for (let k = 0; k < 48; k++) {
      const q = applyMatrix(toFace, ellipsePoint(m.ellipse, (2 * Math.PI * k) / 48))
      sum += (Math.hypot(q.x, q.y) - m.radius) ** 2
      count++
    }
  return Math.sqrt(sum / count)
}

/** The square about the outer ring and the circles of radius `outer` and `black` (mm) on the photo through `toImage`. */
function planePolylines(
  toImage: Matrix,
  outer: number,
  black: number,
): Pick<FacePlane, 'corners' | 'outline' | 'blackOutline'> {
  const toImg = (p: Point) => applyMatrix(toImage, p)
  const circle = (r: number, n = 72) =>
    Array.from({ length: n }, (_, k) =>
      toImg({ x: r * Math.cos((2 * Math.PI * k) / n), y: r * Math.sin((2 * Math.PI * k) / n) }),
    )
  return {
    corners: [
      toImg({ x: -outer, y: outer }),
      toImg({ x: outer, y: outer }),
      toImg({ x: outer, y: -outer }),
      toImg({ x: -outer, y: -outer }),
    ],
    outline: circle(outer),
    blackOutline: circle(black),
  }
}

/** Radii in mm; the pair farthest apart in radius gives the pencil, whose ratio must match within 6 %; the others are checked on the plane; undefined without a usable pair. */
function planeFromEllipses(members: Member[], outer: number, black: number): FacePlane | undefined {
  let best: { a: Member; plane: NonNullable<ReturnType<typeof concentricPlane>> } | undefined
  let bestKey = 0
  for (const a of members)
    for (const b of members) {
      if (a.radius < b.radius * 1.3) continue
      const plane = concentricPlane(conicOf(a.ellipse), conicOf(b.ellipse))
      if (!plane || Math.abs(plane.ratio / (a.radius / b.radius) - 1) > 0.06) continue
      const key = Math.log(a.radius / b.radius) * Math.min(a.arc, b.arc)
      if (key > bestKey) [best, bestKey] = [{ a, plane }, key]
    }
  if (!best) return undefined
  // the pair's larger ellipse leads: its radius scales the plane
  const ordered = [best.a, ...members.filter((m) => m !== best?.a)]
  return planeOf(best.plane, ordered, { outer, black }, false)
}

/** Without perspective the center is biased under tilt (3.7 to 15.7 mm measured on tilted photos). */
function planeFromOne(e: Ellipse, radius: number, outer: number, black: number): FacePlane | undefined {
  const [c, s] = [Math.cos(e.angle), Math.sin(e.angle)]
  const toPlane: Matrix = [
    c / e.semiMajor,
    s / e.semiMajor,
    -(e.centreX * c + e.centreY * s) / e.semiMajor,
    -s / e.semiMinor,
    c / e.semiMinor,
    (e.centreX * s - e.centreY * c) / e.semiMinor,
    0,
    0,
    1,
  ]
  return planeOf(
    { toPlane, centre: { x: e.centreX, y: e.centreY } },
    [{ ellipse: e, radius, arc: 1 }],
    { outer, black },
    true,
  )
}

/** Undefined when the ellipses do not rectify to the face's circles (rms above 1.5 % of the black radius); `blacks` the centers of every black area, image px. */
function fitFace<F extends PrintedFace = PrintedFace>(
  black: Ellipse,
  match: FaceMatch<F>,
  blacks: readonly Point[],
): FaceFit<F> | undefined {
  const face = match.face
  const blackRadius = face.blackDiameter.value / 2
  const outer = nth(face.rings, 0).diameter.value / 2
  let members: Member[] = [
    { ellipse: black, radius: blackRadius, arc: 1 },
    ...match.matched.map((m) => ({ ellipse: m.ring.ellipse, radius: m.radius, arc: m.ring.arc })),
  ]
  for (;;) {
    const plane = planeFromEllipses(members, outer, blackRadius)
    if (plane && plane.rms <= MAX_RMS * blackRadius) return placedOnSheet({ ...plane, face }, blacks)
    // the ring that rectifies worst is a false match (a numeral, a fit through a crossing): without it
    if (!plane || members.length <= MIN_RINGS + 1) return undefined
    const worst = members
      .map((m, i) => ({ i, misfit: i ? misfitOf(m, plane.toFace) : -1 }))
      .reduce((a, b) => (b.misfit > a.misfit ? b : a), { i: 0, misfit: -1 }).i
    members = members.filter((_, i) => i !== worst)
  }
}

/** The fit on the bull of its sheet that `sheetOf` tells, its plane turned to the sheet; the fit as it is when none. */
function placedOnSheet<F extends PrintedFace>(fit: FaceFit<F>, blacks: readonly Point[]): FaceFit<F> {
  const sheet = sheetOf(fit.face, fit.toFace, blacks)
  if (!sheet) return fit
  const [c, s] = [Math.cos(sheet.turn) / sheet.scale, Math.sin(sheet.turn) / sheet.scale]
  const toFace = mul3([c, s, 0, -s, c, 0, 0, 0, 1], fit.toFace)
  const inv = inv3(toFace)
  if (!inv) return fit
  return {
    ...fit,
    toFace,
    pxPerMm: fit.pxPerMm * sheet.scale,
    ...planePolylines(inv, fit.outer, fit.face.blackDiameter.value / 2),
    bull: sheet.bull,
  }
}

/** The bull of the face at `toFace` (image px to face mm) and the counter-clockwise turn of the sheet on the face plane, rad: the bull whose offsets to the other bulls, turned, meet the most other black areas; undefined without two bulls, without another face seen, or when two bulls meet as many. */
function sheetOf(
  face: PrintedFace,
  toFace: Matrix,
  blacks: readonly Point[],
): { bull: number; turn: number; scale: number } | undefined {
  const bulls = face.bulls?.map((b) => ({ x: b.x.value, y: b.y.value })) ?? []
  if (bulls.length < 2) return undefined
  const reach = BULL_REACH * face.blackDiameter.value
  const seen = blacks.map((p) => applyMatrix(toFace, p)).filter((q) => Math.hypot(q.x, q.y) > reach)
  const own = bulls.map((b) =>
    bestTurn(
      bulls.map((o) => ({ x: o.x - b.x, y: o.y - b.y })).filter((o) => o.x || o.y),
      seen,
      reach,
      BULL_FIT * face.blackDiameter.value,
    ),
  )
  const most = Math.max(...own.map((o) => o?.count ?? 0))
  const top = own.flatMap((o, bull) => (o && o.count === most ? [{ bull, ...o }] : []))
  const [found] = top
  return top.length === 1 && found ? { bull: found.bull, turn: found.turn, scale: found.scale } : undefined
}

type SheetTurn = { turn: number; scale: number; count: number; misfit: number }

/** The turn within `MAX_TURN` that lays the most `offsets` on black areas `seen`, refined by least squares over them; each within `fit` of its area after the refinement, the least misfit first on a tie. */
function bestTurn(
  offsets: readonly Point[],
  seen: readonly Point[],
  reach: number,
  fit: number,
): SheetTurn | undefined {
  let best: SheetTurn | undefined
  // each black area at the distance of an offset proposes the turn that lays the offset on it
  for (const q of seen)
    for (const o of offsets) {
      const d = Math.atan2(q.y, q.x) - Math.atan2(o.y, o.x)
      const turn = Math.atan2(Math.sin(d), Math.cos(d))
      if (Math.abs(turn) > MAX_TURN || Math.abs(Math.hypot(q.x, q.y) - Math.hypot(o.x, o.y)) > reach) continue
      const p = refinedTurn(turnedPairs(offsets, seen, turn, reach), fit)
      if (p && (!best || p.count > best.count || (p.count === best.count && p.misfit < best.misfit))) best = p
    }
  return best
}

/** The least squares turn of `pairs`; undefined past `MAX_TURN`, `MAX_RESCALE` or a misfit of `fit`, as a black area taken for a face. */
function refinedTurn(pairs: readonly [Point, Point][], fit: number): SheetTurn | undefined {
  if (!pairs.length) return undefined
  const { turn, scale } = pairsTurn(pairs)
  const misfit = Math.max(...pairs.map(([u, v]) => distance(turnedBy(u, turn, scale), v)))
  if (Math.abs(turn) > MAX_TURN || Math.abs(scale - 1) > MAX_RESCALE || misfit > fit) return undefined
  return { turn, scale, count: pairs.length, misfit }
}

/** Each offset that, turned by `turn`, lies within `reach` of a black area, with the nearest such area. */
function turnedPairs(offsets: readonly Point[], seen: readonly Point[], turn: number, reach: number): [Point, Point][] {
  return offsets.flatMap((u): [Point, Point][] => {
    const t = turnedBy(u, turn, 1)
    const v = seen.reduce<Point | undefined>((n, w) => (!n || distance(w, t) < distance(n, t) ? w : n), undefined)
    return v && distance(v, t) < reach ? [[u, v]] : []
  })
}

const turnedBy = (u: Point, turn: number, scale: number): Point => ({
  x: scale * (Math.cos(turn) * u.x - Math.sin(turn) * u.y),
  y: scale * (Math.sin(turn) * u.x + Math.cos(turn) * u.y),
})

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/** The turn and scale that lay the first points of the pairs on their second, least squares (2-D Procrustes). */
function pairsTurn(pairs: readonly [Point, Point][]): { turn: number; scale: number } {
  let [cross, dot, norm] = [0, 0, 0]
  for (const [u, v] of pairs)
    [cross, dot, norm] = [cross + u.x * v.y - u.y * v.x, dot + u.x * v.x + u.y * v.y, norm + u.x * u.x + u.y * u.y]
  return { turn: Math.atan2(cross, dot), scale: Math.hypot(cross, dot) / norm }
}

/** Root mean square of how far the ellipse's points on the face plane are from the circle of its radius, mm. */
function misfitOf(m: Member, toFace: Matrix): number {
  let sum = 0
  for (let k = 0; k < 48; k++) {
    const p = ellipsePoint(m.ellipse, (2 * Math.PI * k) / 48)
    const q = applyMatrix(toFace, p)
    sum += (Math.hypot(q.x, q.y) - m.radius) ** 2
  }
  return Math.sqrt(sum / 48)
}

/** What a search of a photo for a printed face found: the black area, the rings and the candidate faces. */
export type FaceSearch<F extends PrintedFace = PrintedFace> = {
  /** The black area found, image px. */
  black?: Ellipse
  /** The black edge and the ring lines found, image px: what the user sees when no face fits. */
  ellipses: Ellipse[]
  /** The rings found (without the black edge), for a fit of a face the user picks. */
  rings: Ring[]
  /** Centers of every black area found, image px: the other faces of a sheet. */
  blacks: Point[]
  /** The faces by score, best first. */
  ranked: Array<{
    id: string
    name: string
    score: number
    matched: number
    /** The share of first choices with this many rings matched that were right (`confidenceOf`). */
    confidence: number | undefined
  }>
  /** The fits of the best face and of the faces that fit as well (ratio twins), best first. */
  fits: FaceFit<F>[]
  /** Whatever their score, since a larger face loses points for outer rings off the photo; empty with a known scale. */
  alike: FaceFit<F>[]
  /** Applied without a question; fewer rings match equally spaced faces by coincidence often enough to ask. */
  sure: boolean
}

/** The share of right first choices with `matched` rings, undefined without counts. */
export function confidenceOf(
  matched: number,
  counts: Readonly<Record<number, { right: number; wrong: number }>> = FIRST_CHOICES,
): number | undefined {
  const c = counts[matched]
  return c && c.right + c.wrong > 0 ? c.right / (c.right + c.wrong) : undefined
}

/** The fits of the faces that match every ring the best face matches, smallest first; none with a known scale. */
function alikeOf<F extends PrintedFace = PrintedFace>(
  black: Ellipse,
  ranked: FaceMatch<F>[],
  scale: number | undefined,
  blacks: readonly Point[],
): FaceFit<F>[] {
  const [top] = ranked
  if (scale || !top) return []
  return ranked
    .filter((m) => top.matched.every((t) => m.matched.some((x) => x.ring === t.ring)))
    .map((m) => fitFace(black, m, blacks))
    .filter((f): f is FaceFit<F> => !!f)
    .toSorted((a, b) => a.outer - b.outer)
}

/** The face search of `findFace` (`face-search.ts`) at one scale, or none. */
export function searchFaces<F extends PrintedFace = PrintedFace>(
  image: RgbaImage,
  faces: readonly F[],
  scale: number | undefined,
): FaceSearch<F> {
  const s0 = Math.max(1, Math.ceil(Math.max(image.width, image.height) / COARSE))
  const coarse = grayGrid(image, s0)
  const areas = blackAreas(coarse)
  const blacks = areas.map((a) => {
    const e = toImageEllipse(coarse, a.ellipse)
    return { x: e.centreX, y: e.centreY }
  })
  let result: FaceSearch<F> = {
    ellipses: [],
    rings: [],
    blacks,
    ranked: [],
    fits: [],
    alike: [],
    sure: false,
  }
  let bestScore = Number.NEGATIVE_INFINITY
  // the face is one of the two best black areas
  for (const cand of areas.slice(0, 2)) {
    const { black, rings } = ringLines(image, toImageEllipse(coarse, cand.ellipse))
    const ranked = matchFaces(black, rings, faces, { frame: image, scale })
    const search = unfitted(black, rings, blacks, ranked)
    if (!result.black) result = search
    const top = ranked[0]
    if (!top || top.matched.length < MIN_RINGS) {
      // a ringed target that no face matches: another black area (its bull) is no better
      if (search.ellipses.length > MIN_RINGS) break
      continue
    }
    const fits = ranked
      .filter((m) => m.score >= top.score - TIE && m.matched.length >= MIN_RINGS)
      .map((m) => fitFace(black, m, blacks))
      .filter((f): f is FaceFit<F> => !!f)
      // a sheet whose other faces lie where its bulls do comes before a twin without bulls
      .toSorted((a, b) => Number(b.bull !== undefined) - Number(a.bull !== undefined))
    if (!fits.length || top.score <= bestScore) continue
    const sure = fits.length === 1 && isSure(top)
    const alike = alikeOf(black, ranked, scale, blacks)
    ;[result, bestScore] = [{ ...search, fits, alike, sure }, top.score]
    if (top.score >= SURE) break
  }
  return result
}

/** The search of one black area before any face is fitted: the faces ranked, no fit. */
function unfitted<F extends PrintedFace = PrintedFace>(
  black: Ellipse,
  rings: Ring[],
  blacks: Point[],
  ranked: readonly FaceMatch<F>[],
): FaceSearch<F> {
  return {
    black,
    ellipses: [black, ...concentric(black, rings).map((r) => r.ellipse)],
    rings,
    blacks,
    ranked: ranked.map((m) => ({
      id: m.face.id,
      name: m.face.name,
      score: m.score,
      matched: m.matched.length,
      confidence: confidenceOf(m.matched.length),
    })),
    fits: [],
    alike: [],
    sure: false,
  }
}

/** Whether the best match is applied without a question when its face is the only fit. */
const isSure = (top: FaceMatch): boolean => top.matched.length >= SURE_RINGS && top.score >= SURE_SCORE

/** With `MIN_RINGS` matched rings the pencil gives the plane, else the black edge alone (approximate). */
export function fitPicked<F extends PrintedFace = PrintedFace>(search: FaceSearch<F>, face: F): FaceFit<F> | undefined {
  if (!search.black) return undefined
  const match = nth(matchFaces(search.black, search.rings, [face]), 0)
  const full = match.matched.length >= MIN_RINGS ? fitFace(search.black, match, search.blacks) : undefined
  if (full) return full
  const blackRadius = face.blackDiameter.value / 2
  const plane = planeFromOne(search.black, blackRadius, nth(face.rings, 0).diameter.value / 2, blackRadius)
  return plane && placedOnSheet({ ...plane, face }, search.blacks)
}

/** The plane of the black edge alone when the user types its diameter (mm). */
export function fitDiameter(search: FaceSearch, diameter: number): FacePlane | undefined {
  if (!search.black || !(diameter > 0)) return undefined
  return planeFromOne(search.black, diameter / 2, diameter / 2, diameter / 2)
}

/** The same search on the photo: `k` work px per photo px, the work crop starting at (x0, y0) of the photo. */
export function onPhoto<F extends PrintedFace = PrintedFace>(
  search: FaceSearch<F>,
  k: number,
  x0: number,
  y0: number,
): FaceSearch<F> {
  const p = (q: Point): Point => ({ x: q.x / k + x0, y: q.y / k + y0 })
  const e = (el: Ellipse): Ellipse => {
    const c = p({ x: el.centreX, y: el.centreY })
    return {
      centreX: c.x,
      centreY: c.y,
      semiMajor: el.semiMajor / k,
      semiMinor: el.semiMinor / k,
      angle: el.angle,
    }
  }
  // photo to work: x' = k (x - x0)
  const toWork: Matrix = [k, 0, -k * x0, 0, k, -k * y0, 0, 0, 1]
  const fit = (f: FaceFit<F>): FaceFit<F> => ({
    ...f,
    centre: p(f.centre),
    toFace: mul3(f.toFace, toWork),
    pxPerMm: f.pxPerMm / k,
    corners: [p(f.corners[0]), p(f.corners[1]), p(f.corners[2]), p(f.corners[3])],
    outline: f.outline.map(p),
    blackOutline: f.blackOutline.map(p),
  })
  return {
    ...(search.black && { black: e(search.black) }),
    ellipses: search.ellipses.map(e),
    rings: search.rings.map((r) => ({ ...r, ellipse: e(r.ellipse) })),
    blacks: search.blacks.map(p),
    ranked: search.ranked,
    sure: search.sure,
    fits: search.fits.map(fit),
    alike: search.alike.map(fit),
  }
}

/** The outer ring grown by half the hole diameter `hole` (mm), since a hole touching it still scores. */
export function faceLabel(g: FaceGeometry, hole: number): FaceLabel {
  const inv = inv3(g.toFace) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]
  const R = g.outer + hole / 2
  const outline = Array.from({ length: 72 }, (_, k) =>
    applyMatrix(inv, {
      x: R * Math.cos((2 * Math.PI * k) / 72),
      y: R * Math.sin((2 * Math.PI * k) / 72),
    }),
  )
  const radii = (g.rings ?? []).toSorted((a, b) => a - b)
  const mm = (p: Point) => applyMatrix(g.toFace, p)
  /** The point in face mm with the axes turned by `roll` (rad). */
  const turned = (p: Point, roll: number) => {
    const f = mm(p)
    const [c, s] = [Math.cos(roll), Math.sin(roll)]
    return { x: c * f.x + s * f.y, y: c * f.y - s * f.x }
  }
  return {
    outline,
    black: (p) => {
      const q = mm(p)
      return Math.hypot(q.x, q.y) <= g.black
    },
    ...(radii.length > 1 && {
      numeral: (p, roll = 0) => {
        const q = turned(p, roll)
        const r = Math.hypot(q.x, q.y)
        const next = radii.findIndex((v) => v > r)
        const [lo, hi] = [radii[next - 1], radii[next]]
        if (next < 1 || lo === undefined || hi === undefined) return false
        const gap = hi - lo
        return (
          Math.min(Math.abs(q.x), Math.abs(q.y)) <= Math.min(NUMERAL_WIDTH, 0.3 * gap) &&
          Math.min(r - lo, hi - r) >= 0.2 * gap
        )
      },
    }),
    quarter: (p, roll = 0) => {
      const q = turned(p, roll)
      return (
        Math.abs(Math.hypot(q.x, q.y) - g.black) <= QUARTER_REACH * hole &&
        Math.min(Math.abs(q.x), Math.abs(q.y)) <= QUARTER_WIDTH * hole
      )
    },
    polar: (p) => {
      const q = mm(p)
      return { radius: Math.hypot(q.x, q.y), angle: Math.atan2(q.y, q.x) }
    },
  }
}
