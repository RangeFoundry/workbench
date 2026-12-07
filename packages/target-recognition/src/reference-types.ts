/** Shared types, dimensions and plane helpers for photo reference objects (coins, ID-1 card, cartridges, mm ruler). */
import {
  applyMatrix,
  type Ellipse,
  inv3,
  type Matrix,
  type Point,
  rectangleCorners,
  solveHomography,
} from '@rangefoundry/shot-groups'

/** Supported Euro coin identifiers. */
export type EuroCoinId = '2eur' | '1eur' | '50c' | '20c' | '10c' | '5c'

/** Visual finish used to distinguish Euro coins of similar diameter. */
export type EuroCoinLook = 'bimetal-silver-rim' | 'bimetal-gold-rim' | 'gold' | 'copper'

/** Official diameter (mm) and finish of a Euro coin. */
export type EuroCoinSpec = {
  readonly id: EuroCoinId
  readonly label: string
  readonly diameterMm: number
  readonly look: EuroCoinLook
}

/** Euro coins detected on the target plane, diameters in mm (Council Regulation EC 975/98). */
export const EURO_COINS: readonly EuroCoinSpec[] = [
  { id: '2eur', label: '2 €', diameterMm: 25.75, look: 'bimetal-silver-rim' },
  { id: '1eur', label: '1 €', diameterMm: 23.25, look: 'bimetal-gold-rim' },
  { id: '50c', label: '50 c', diameterMm: 24.25, look: 'gold' },
  { id: '20c', label: '20 c', diameterMm: 22.25, look: 'gold' },
  { id: '10c', label: '10 c', diameterMm: 19.75, look: 'gold' },
  { id: '5c', label: '5 c', diameterMm: 21.25, look: 'copper' },
]

/** ISO/IEC 7810 ID-1 bank or ID card size, mm. */
export const ID1_CARD = { widthMm: 85.6, heightMm: 53.98 } as const

/** Catalogue dimensions of one cartridge (mm) for matching a cartridge or empty case lying flat. */
export type ReferenceCartridge = {
  readonly id: string
  readonly name: string
  /** Case length L3, mm. */
  readonly caseLengthMm: number
  /** Overall cartridge length L6, mm. */
  readonly cartridgeLengthMm?: number | undefined
  /** Rim diameter R1, mm. */
  readonly rimDiameterMm?: number | undefined
  /** Body diameter at the head P1, mm. */
  readonly baseDiameterMm?: number | undefined
  /** Bullet diameter G1, mm. */
  readonly bulletDiameterMm?: number | undefined
}

/** Category of a detected scale reference object. */
export type ReferenceObjectKind = 'coin' | 'card' | 'cartridge' | 'ruler'

/** Photo-coordinate calibration reference derived from a detected object. */
export type ReferenceCalibration =
  | {
      kind: 'rectangle'
      /** Corners in image px: top-left, top-right, bottom-right, bottom-left. */
      corners: [Point, Point, Point, Point]
      /** Rectangle width, mm. */
      widthMm: number
      /** Rectangle height, mm. */
      heightMm: number
    }
  | {
      kind: 'line'
      /** Start point in image px. */
      a: Point
      /** End point in image px. */
      b: Point
      /** Distance from `a` to `b`, mm. */
      lengthMm: number
    }

/** One selectable interpretation of a detected reference object (for one-tap disambiguation). */
export type ReferenceObjectChoice = {
  /** Variant id, e.g. `1eur`, `50c`, `id1`, `<cartridge>:case`, `<cartridge>:cartridge`, `ruler-mm`. */
  id: string
  kind: ReferenceObjectKind
  /** Short name of the object variant, e.g. `1 €`, `50 c`, `ID-1`, `9 mm Luger`. */
  name: string
  /** Whether a cartridge choice represents an empty case (true) or a loaded cartridge (false). */
  isCase?: boolean | undefined
  /** Primary known dimension, mm. */
  sizeMm: number
  /** Secondary known dimension (card height or cartridge head diameter), mm. */
  otherSizeMm?: number | undefined
  /** Scale in image px per mm for this choice. */
  pxPerMm: number
  /** Calibration reference geometry in image px for this choice. */
  calibration: ReferenceCalibration
}

/** Detected known-size reference object lying on the target plane. */
export type ReferenceObjectFit = {
  kind: ReferenceObjectKind
  /** Selected variant id. */
  id: string
  /** Selected variant name. */
  name: string
  /** For a cartridge fit: true for an empty case (L3), false for a loaded cartridge (L6). */
  isCase?: boolean | undefined
  /** True when the object type is identified unambiguously; false marks it guessed. */
  sure: boolean
  /** Ranking score (0..1) used when several detectors find candidates. */
  score: number
  /** Image px per mm at the object. */
  pxPerMm: number
  /** Center of the detected object in image px. */
  centre: Point
  /** Calibration reference in image px. */
  calibration: ReferenceCalibration
  /** Fitted coin ellipse in image px (coins only). */
  ellipse?: Ellipse | undefined
  /** Candidate choices ranked best first for one-tap switching. */
  choices: ReferenceObjectChoice[]
}

/** Circumscribed parallelogram corners (tl, tr, br, bl in image px) of an ellipse, oriented upright with photo +x right and -y up. */
export function ellipseSquareCorners(e: Ellipse): [Point, Point, Point, Point] {
  const [c, s] = [Math.cos(e.angle), Math.sin(e.angle)]
  const [a, b] = [e.semiMajor, e.semiMinor]
  // Rotate the rectified unit circle so photo +x maps to target +x and photo -y maps to target +y (no axis twist under yaw or circular noise).
  const phi = Math.atan2(s / b, c / a)
  const [cp, sp] = [Math.cos(phi), Math.sin(phi)]
  const corner = (tx: number, ty: number): Point => {
    const u = tx * cp - ty * sp
    const v = -(tx * sp + ty * cp)
    return {
      x: e.centreX + a * u * c - b * v * s,
      y: e.centreY + a * u * s + b * v * c,
    }
  }
  return [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)]
}

/** Oriented rectangle corners (tl, tr, br, bl in image px) from center, unit length axis and half-sizes. */
export function orientedBoxCorners(
  centre: Point,
  angle: number,
  halfLen: number,
  halfWid: number,
): [Point, Point, Point, Point] {
  let a = angle % Math.PI
  if (a > Math.PI / 2) a -= Math.PI
  if (a <= -Math.PI / 2) a += Math.PI
  const [ux, uy] = [Math.cos(a), Math.sin(a)]
  const [vx, vy] = [-uy, ux]
  return [
    { x: centre.x - halfLen * ux - halfWid * vx, y: centre.y - halfLen * uy - halfWid * vy },
    { x: centre.x + halfLen * ux - halfWid * vx, y: centre.y + halfLen * uy - halfWid * vy },
    { x: centre.x + halfLen * ux + halfWid * vx, y: centre.y + halfLen * uy + halfWid * vy },
    { x: centre.x - halfLen * ux + halfWid * vx, y: centre.y - halfLen * uy + halfWid * vy },
  ]
}

/** Local image px per mm (area Jacobian root) at the center of a 4-corner rectangle reference. */
export function rectangleScaleAtCentre(
  corners: readonly [Point, Point, Point, Point],
  widthMm: number,
  heightMm: number,
): { pxPerMm: number; toPlane: Matrix; centre: Point } | undefined {
  try {
    const toPlane = solveHomography(corners, rectangleCorners(widthMm, heightMm))
    const inv = inv3(toPlane)
    if (!inv) return undefined
    const mid = { x: widthMm / 2, y: heightMm / 2 }
    const c = applyMatrix(inv, mid)
    const ex = applyMatrix(inv, { x: mid.x + 1, y: mid.y })
    const ey = applyMatrix(inv, { x: mid.x, y: mid.y + 1 })
    const area = Math.abs((ex.x - c.x) * (ey.y - c.y) - (ex.y - c.y) * (ey.x - c.x))
    const pxPerMm = Math.sqrt(area)
    if (!(pxPerMm > 0) || !Number.isFinite(pxPerMm)) return undefined
    return { pxPerMm, toPlane, centre: c }
  } catch {
    return undefined
  }
}
