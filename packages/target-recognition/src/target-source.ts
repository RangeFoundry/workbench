/** The automatic path from a photo to the sheet's scale: the face search, the reference object and the paper, as the target editor applies them. */
import type { Point } from '@rangefoundry/shot-groups'
import { findFace } from './face-search.ts'
import type { RgbaImage } from './image.ts'
import { findReferenceObject } from './reference-objects.ts'
import type { ReferenceCartridge, ReferenceObjectFit } from './reference-types.ts'
import { type FaceFit, type FaceSearch, MIN_RINGS, type PrintedFace, TIE } from './target-face.ts'
import { paperRectangle } from './target-paper.ts'

/** A .30 hole at 0.7 of its size, m: a size guessed too small loses fewer holes than one too large. */
export const fallbackHole: number = (0.7 * 7.62) / 1000

/** The face search looks at the photo resized to this many px on its longer side. */
export const FACE_LONG: number = 2000

/** The longer side of A4, mm: the paper's size when no target gives the scale. */
export const PAPER_LONG: number = 297

/** What sets the sheet's scale after a search, as the target chip names it. */
export type TargetSource = 'detected' | 'guessed' | 'object' | 'object-guessed' | 'paper'

/** The faces and catalogue cartridges to look for; `pxPerMm` (image px) the known scale, `holeMm` the hole size that tells ratio twins apart. */
export type TargetSearchOptions<F extends PrintedFace> = {
  faces: readonly F[]
  cartridges?: readonly ReferenceCartridge[] | undefined
  pxPerMm?: number | undefined
  holeMm?: number | undefined
}

/** Runs face search, reference-object scale detection, and finally hole-size disambiguation in fallback order. */
export function searchFaceAndObject<F extends PrintedFace>(
  image: RgbaImage,
  paper: readonly Point[],
  { faces, cartridges, pxPerMm, holeMm }: TargetSearchOptions<F>,
): { found: FaceSearch<F>; foundObject: ReferenceObjectFit | undefined } {
  const twins = (s: FaceSearch<F>) => !pxPerMm && s.alike.length >= 2
  // First search target faces without hole-size fallback so a reference object takes precedence over hole size.
  let found = findFace(image, faces, pxPerMm)
  const foundObject = !found.fits.length || twins(found) ? findReferenceObject(image, { cartridges, paper }) : undefined
  if (foundObject?.sure && twins(found)) {
    const disambiguated = findFace(image, faces, foundObject.pxPerMm)
    if (disambiguated.fits.length) found = disambiguated
  }
  // Hole-size disambiguation runs last if ratio twins remain unresolved.
  if (holeMm && twins(found)) found = findFace(image, faces, undefined, holeMm)
  return { found, foundObject }
}

/** The scale a search sets: a fitting face, else the reference object, else the paper's rectangle (image px) with its longer side `longMm`, the sheet of `sheet` or A4. */
export type BestTarget<F extends PrintedFace> =
  | { source: 'detected' | 'guessed'; fit: FaceFit<F> }
  | { source: 'object' | 'object-guessed'; object: ReferenceObjectFit }
  | { source: 'paper'; centre: Point; long: number; longMm: number; sheet: F | undefined }

const sureFit = (search: FaceSearch) => search.fits.length === 1 && search.sure && search.alike.length < 2

/** The longer side of the sheet `face` is printed on, mm; A4 without a face or its size. */
export const sheetLong = (face: PrintedFace | undefined): number =>
  face?.paper ? Math.max(face.paper.width.value, face.paper.height.value) : PAPER_LONG

/** One sure face fit sets the scale, else the best fit as a guess, else the reference object, else the paper as the sheet of `record` (the group's face), of the best-ranked of `faces` or A4; undefined when a calibrated sheet keeps its scale (`replacePaper`: the calibration is the paper guess). */
export function bestTarget<F extends PrintedFace>(
  search: FaceSearch<F>,
  paper: readonly Point[],
  referenceObject: ReferenceObjectFit | undefined,
  {
    calibrated,
    replacePaper = false,
    record,
    faces = [],
  }: {
    calibrated: boolean
    replacePaper?: boolean | undefined
    record?: F | undefined
    faces?: readonly F[] | undefined
  },
): BestTarget<F> | undefined {
  // only a face that fits is guessed: a ranked face with fewer matched rings sizes a black edge of another face, so its scale is off by any factor
  const [fit] = search.fits
  if (fit) return { source: sureFit(search) ? 'detected' : 'guessed', fit }
  if (referenceObject && (!calibrated || replacePaper))
    return { source: referenceObject.sure ? 'object' : 'object-guessed', object: referenceObject }
  if (calibrated) return undefined
  const sheet = sizedSheet(search, record, faces)
  return { source: 'paper', ...paperRectangle(paper), longMm: sheetLong(sheet), sheet }
}

/** The face whose sheet size the paper takes: `record` when it has one, else the best-ranked face when it has one, matched `MIN_RINGS` rings and has no tie. */
function sizedSheet<F extends PrintedFace>(search: FaceSearch<F>, record: F | undefined, faces: readonly F[]) {
  if (record?.paper) return record
  const [first, second] = search.ranked
  // with few rings or a tie the ranking is file order, no evidence of the face
  const ranks = !!first && first.matched >= MIN_RINGS && !(second && second.score >= first.score - TIE)
  const top = ranks ? faces.find((f) => f.id === first.id) : undefined
  return top?.paper ? top : undefined
}
