/** The automatic path from a photo to the sheet's scale: the face search, the reference object and the paper, as the target editor applies them. */
import type { Point } from '@rangefoundry/shot-groups'
import { MAYBE_BELOW } from './confidence-tier.ts'
import { findFace } from './face-search.ts'
import type { HoleProposal } from './hole-detection.ts'
import type { RgbaImage } from './image.ts'
import { median1 } from './raster-ops.ts'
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
export type TargetSource = 'detected' | 'guessed' | 'object' | 'object-guessed' | 'paper' | 'holes'

/** The holes a run found on the photo (image px) and the bullet diameter of the caliber it ran for, mm. */
export type FoundHoles = { proposals: readonly Pick<HoleProposal, 'diameter' | 'confidence'>[]; bulletMm: number }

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

/** The scale a search sets: a fitting face, else the reference object, else the paper's rectangle (image px) with its longer side `longMm`: the sheet of `sheet` or A4, or as the holes found give it. */
export type BestTarget<F extends PrintedFace> =
  | { source: 'detected' | 'guessed'; fit: FaceFit<F> }
  | { source: 'object' | 'object-guessed'; object: ReferenceObjectFit }
  | { source: 'paper'; centre: Point; long: number; longMm: number; sheet: F | undefined }
  | { source: 'holes'; centre: Point; long: number; longMm: number }

const sureFit = (search: FaceSearch) => search.fits.length === 1 && search.sure && search.alike.length < 2

/** The longer side of the sheet `face` is printed on, mm; A4 without a face or its size. */
export const sheetLong = (face: PrintedFace | undefined): number =>
  face?.paper ? Math.max(face.paper.width.value, face.paper.height.value) : PAPER_LONG

/** What `bestTarget` knows of the sheet besides the search: `calibrated` (`replacePaper`: the calibration is the paper or holes guess), the group's face `record`, the `faces` searched, whether the paper shows an edge (`paperEdge`, default true) and the `holes` a run found. */
export type BestTargetOptions<F extends PrintedFace> = {
  calibrated: boolean
  replacePaper?: boolean | undefined
  record?: F | undefined
  faces?: readonly F[] | undefined
  paperEdge?: boolean | undefined
  holes?: FoundHoles | undefined
}

/** One sure face fit sets the scale, else the best fit as a guess, else the reference object, else a paper with an edge as the sheet of `record` (the group's face), of the best-ranked of `faces` or A4, else the sure `holes` found, else the paper as such a sheet; undefined when a calibrated sheet keeps its scale. */
export function bestTarget<F extends PrintedFace>(
  search: FaceSearch<F>,
  paper: readonly Point[],
  referenceObject: ReferenceObjectFit | undefined,
  options: BestTargetOptions<F>,
): BestTarget<F> | undefined {
  // only a face that fits is guessed: a ranked face with fewer matched rings sizes a black edge of another face, so its scale is off by any factor
  const [fit] = search.fits
  if (fit) return { source: sureFit(search) ? 'detected' : 'guessed', fit }
  if (referenceObject && (!options.calibrated || options.replacePaper))
    return { source: referenceObject.sure ? 'object' : 'object-guessed', object: referenceObject }
  return paperTarget(search, paper, options)
}

/** Without a paper edge the sure holes' scale over the paper's rectangle, else the paper as a sheet; undefined when a calibrated sheet keeps its scale. */
function paperTarget<F extends PrintedFace>(
  search: FaceSearch<F>,
  paper: readonly Point[],
  { calibrated, replacePaper, record, faces = [], paperEdge, holes }: BestTargetOptions<F>,
): BestTarget<F> | undefined {
  const pxPerMm = paperEdge === false && holes ? holeScale(holes) : undefined
  if (pxPerMm && (!calibrated || replacePaper)) {
    const rect = paperRectangle(paper)
    return { source: 'holes', ...rect, longMm: rect.long / pxPerMm }
  }
  if (calibrated) return undefined
  const sheet = sizedSheet(search, record, faces)
  return { source: 'paper', ...paperRectangle(paper), longMm: sheetLong(sheet), sheet }
}

/** Image px per mm as the median diameter of the sure holes over the bullet diameter; undefined with fewer than two sure holes, since one mark may be print or a stain. */
function holeScale({ proposals, bulletMm }: FoundHoles): number | undefined {
  const sure = proposals.filter((p) => p.confidence >= MAYBE_BELOW).map((p) => p.diameter)
  const scale = sure.length >= 2 && bulletMm > 0 ? median1(sure) / bulletMm : undefined
  return scale && Number.isFinite(scale) ? scale : undefined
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

/** Runs that size the holes at most: a run measures holes far off the size it looks for only roughly, so a scale far from the paper's guess takes a few. */
const HOLE_SIZINGS = 3

/** The holes target of a photo without a paper edge: `propose` runs at a scale (image px per mm), first `pxPerMm`, and `bestTarget` takes the next from its holes, until it moves less than 5 percent (own rule) or after `HOLE_SIZINGS` runs; undefined when the first run finds fewer than two sure holes. */
export async function sizeByHoles<F extends PrintedFace>(
  search: FaceSearch<F>,
  paper: readonly Point[],
  { pxPerMm, bulletMm }: { pxPerMm: number; bulletMm: number },
  propose: (pxPerMm: number) => Promise<FoundHoles['proposals']>,
): Promise<Extract<BestTarget<F>, { source: 'holes' }> | undefined> {
  let sized: Extract<BestTarget<F>, { source: 'holes' }> | undefined
  let scale = pxPerMm
  for (let run = 0; run < HOLE_SIZINGS; run++) {
    const holes = { proposals: await propose(scale), bulletMm }
    const best = bestTarget(search, paper, undefined, { calibrated: false, paperEdge: false, holes })
    if (best?.source !== 'holes') break
    sized = best
    const next = best.long / best.longMm
    if (Math.abs(next / scale - 1) < 0.05) break
    scale = next
  }
  return sized
}
