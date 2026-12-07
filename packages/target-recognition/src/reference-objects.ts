/** Photo scale from a known reference object on the target plane (Euro coin, ID-1 card, catalogue cartridge/case or mm ruler). */
import type { Ellipse, Point } from '@rangefoundry/shot-groups'
import { findCard } from './card-detection.ts'
import { findCartridge } from './cartridge-detection.ts'
import { findCoin } from './coin-detection.ts'
import { buildColorGrid } from './foreground-grid.ts'
import type { RgbaImage } from './image.ts'
import type {
  ReferenceCalibration,
  ReferenceCartridge,
  ReferenceObjectChoice,
  ReferenceObjectFit,
  ReferenceObjectKind,
} from './reference-types.ts'
import { findRuler } from './ruler-detection.ts'

/** Options for searching a target photo for a reference scale object. */
export type FindReferenceObjectOptions = {
  /** Catalogue cartridges matched to the active caliber chip, for detecting a cartridge or case lying flat. */
  cartridges?: readonly ReferenceCartridge[] | undefined
  /** Target paper outline in image px, reused when already computed. */
  paper?: readonly Point[] | undefined
}

/** Geometric priority when multiple reference objects appear: perspective-correcting card first, then ruler, coin, cartridge. */
const KIND_WEIGHT: Record<ReferenceObjectKind, number> = {
  card: 1.06,
  ruler: 1.03,
  coin: 1.0,
  cartridge: 0.96,
}

/** Searches `image` for a Euro coin, ID-1 card, catalogue cartridge/case or mm ruler and returns the strongest fit, or undefined. */
export function findReferenceObject(
  image: RgbaImage,
  options: FindReferenceObjectOptions = {},
): ReferenceObjectFit | undefined {
  if (image.width < 64 || image.height < 64) return undefined
  const grid = buildColorGrid(image, 480, options.paper)
  const found = [
    findCard(image, grid, options.paper),
    findRuler(image, grid),
    findCoin(image, grid, options.paper),
    options.cartridges?.length ? findCartridge(image, grid, options.cartridges) : undefined,
  ].filter((c): c is ReferenceObjectFit => c !== undefined)
  return found.toSorted((a, b) => rankKey(b) - rankKey(a))[0]
}

function rankKey(fit: ReferenceObjectFit): number {
  return (fit.sure ? 1 : 0.65) * fit.score * KIND_WEIGHT[fit.kind]
}

/** Maps a reference object fit from a resized crop (`k` work px per photo px, starting at `(x0, y0)`) back to photo px. */
export function referenceObjectOnPhoto(
  fit: ReferenceObjectFit,
  k: number,
  x0: number,
  y0: number,
): ReferenceObjectFit {
  const pt = (p: Point): Point => ({ x: p.x / k + x0, y: p.y / k + y0 })
  const cal = (c: ReferenceCalibration): ReferenceCalibration =>
    c.kind === 'rectangle'
      ? {
          ...c,
          corners: [pt(c.corners[0]), pt(c.corners[1]), pt(c.corners[2]), pt(c.corners[3])],
        }
      : { ...c, a: pt(c.a), b: pt(c.b) }
  const mapChoice = (ch: ReferenceObjectChoice): ReferenceObjectChoice => ({
    ...ch,
    pxPerMm: ch.pxPerMm / k,
    calibration: cal(ch.calibration),
  })
  const mapEllipse = (e: Ellipse): Ellipse => {
    const c = pt({ x: e.centreX, y: e.centreY })
    return {
      centreX: c.x,
      centreY: c.y,
      semiMajor: e.semiMajor / k,
      semiMinor: e.semiMinor / k,
      angle: e.angle,
    }
  }
  return {
    ...fit,
    pxPerMm: fit.pxPerMm / k,
    centre: pt(fit.centre),
    calibration: cal(fit.calibration),
    ...(fit.ellipse && { ellipse: mapEllipse(fit.ellipse) }),
    choices: fit.choices.map(mapChoice),
  }
}
