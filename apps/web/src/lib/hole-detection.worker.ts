/** Decodes and downscales the posted photo so a hole is about 32 px across (`apps/docs/docs/models/hole-detection.md`); nothing leaves the browser. */

import { fromSi } from '@rangefoundry/schema'
import {
  clamp,
  faceLabel,
  findFace,
  findReferenceObject,
  type HoleDetectionInput,
  onPhoto,
  type ProposalRequest,
  type Proposals,
  paperOutline,
  referenceObjectOnPhoto,
  WORK_DIAMETER,
} from '@rangefoundry/target-recognition'
import { errorText } from './error-text.ts'
import type { Photo, WorkerReply, WorkerRequest } from './hole-detection-protocol.ts'
import { MODEL_LOAD_MS, servedDetector } from './hole-model.ts'
import { openOnnxModel } from './onnx-model.ts'
import { layoutOf, photoQuality } from './photo-quality.ts'
import { mul3, type Point, turnedBox } from './target-geometry.ts'

/** The face search looks at the photo resized to this many px on its longer side. */
const FACE_LONG = 2000

const post = (m: WorkerReply) => self.postMessage(m)

/** `x0` to `y1` in photo px; orientation applied as the browser shows it, white outside the photo; `k` below 1 resizes while decoding. */
async function pixels(p: Photo, x0: number, y0: number, x1: number, y1: number, k = 1) {
  const width = Math.round(p.width * k)
  let bitmap = await createImageBitmap(p.photo, {
    imageOrientation: 'from-image',
    ...(k < 1 && { resizeWidth: width, resizeQuality: 'high' }),
  })
  try {
    // a browser that resizes before it applies the orientation gives another height: decode whole
    if (k < 1 && (bitmap.width !== width || Math.abs(bitmap.height - p.height * k) > 1)) {
      bitmap.close()
      bitmap = await createImageBitmap(p.photo, { imageOrientation: 'from-image' })
    }
    const whole = bitmap.width === p.width && bitmap.height === p.height
    if (!whole && bitmap.width !== width)
      throw new Error(
        'The photo decodes at another size than it is shown; detection is off for it.',
      )
    const [w, h] = [Math.ceil((x1 - x0) * k), Math.ceil((y1 - y0) * k)]
    const canvas = new OffscreenCanvas(w, h)
    const g = canvas.getContext('2d', { willReadFrequently: true })
    if (!g) throw new Error('No canvas to read the photo.')
    if (p.photoRotation) {
      g.fillStyle = '#fff'
      g.fillRect(0, 0, w, h)
    }
    g.imageSmoothingQuality = 'high'
    // as the editor draws it: turned about the photo's middle, counter-clockwise on screen
    g.translate((p.width / 2 - x0) * k, (p.height / 2 - y0) * k)
    g.rotate(-p.photoRotation)
    g.drawImage(bitmap, (-p.width * k) / 2, (-p.height * k) / 2, p.width * k, p.height * k)
    return g.getImageData(0, 0, w, h)
  } finally {
    bitmap.close()
  }
}

/** The box of `pts` grown by `margin`, whole px, cut at the edge of the turned photo. */
function box(pts: Point[], margin: number, p: Photo) {
  const xs = pts.map((q) => q.x)
  const ys = pts.map((q) => q.y)
  const t = turnedBox(p.width, p.height, p.photoRotation)
  return [
    clamp(Math.floor(Math.min(...xs) - margin), Math.floor(t.x), Math.ceil(t.x + t.w)),
    clamp(Math.floor(Math.min(...ys) - margin), Math.floor(t.y), Math.ceil(t.y + t.h)),
    clamp(Math.ceil(Math.max(...xs) + margin), Math.floor(t.x), Math.ceil(t.x + t.w)),
    clamp(Math.ceil(Math.max(...ys) + margin), Math.floor(t.y), Math.ceil(t.y + t.h)),
  ] as const
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const r = e.data
  try {
    post({ kind: 'progress', done: 0.02 })
    if (r.kind === 'face') return post(await handleFace(r))
    post(await handleDetect(r))
  } catch (err) {
    post({ kind: 'error', message: errorText(err) })
  }
}

/** Runs face search, reference-object scale detection, and finally hole-size disambiguation in fallback order. */
function searchFaceAndObject(
  shotImage: { width: number; height: number; data: Uint8ClampedArray },
  paperShot: Point[],
  r: Extract<WorkerRequest, { kind: 'face' }>,
  fk: number,
) {
  const holeMm = r.holeDiameter ? fromSi('length', r.holeDiameter) : undefined
  const scale = r.pxPerMm ? r.pxPerMm * fk : undefined
  // First search target faces without hole-size fallback so a reference object takes precedence over hole size.
  let found = findFace(shotImage, r.faces, scale)
  const needObject = !found.fits.length || (!r.pxPerMm && found.alike.length >= 2)
  const foundObject = needObject
    ? findReferenceObject(shotImage, { cartridges: r.cartridges, paper: paperShot })
    : undefined
  if (foundObject?.sure && !r.pxPerMm && found.alike.length >= 2) {
    const disambiguated = findFace(shotImage, r.faces, foundObject.pxPerMm)
    if (disambiguated.fits.length) found = disambiguated
  }
  // Hole-size disambiguation runs last if ratio twins remain unresolved.
  if (!r.pxPerMm && holeMm && found.alike.length >= 2) {
    found = findFace(shotImage, r.faces, undefined, holeMm)
  }
  return { found, foundObject, holeMm }
}

/** The face search and the quality check over the whole turned photo, resized to `FACE_LONG` px on its longer side. */
async function handleFace(r: Extract<WorkerRequest, { kind: 'face' }>): Promise<WorkerReply> {
  const t = turnedBox(r.width, r.height, r.photoRotation)
  const [fx0, fy0] = [Math.floor(t.x), Math.floor(t.y)]
  const [fx1, fy1] = [Math.ceil(t.x + t.w), Math.ceil(t.y + t.h)]
  const fk = Math.min(1, FACE_LONG / Math.max(fx1 - fx0, fy1 - fy0))
  const shot = await pixels(r, fx0, fy0, fx1, fy1, fk)
  post({ kind: 'progress', done: 0.3 })
  const shotImage = { width: shot.width, height: shot.height, data: shot.data }
  const paperShot = paperOutline(shotImage)
  const { found, foundObject, holeMm } = searchFaceAndObject(shotImage, paperShot, r, fk)
  // the hole on the resized photo, from the scale of the best fit or the reference object
  const [fit] = found.fits
  const pxPerMm = fit?.pxPerMm ?? foundObject?.pxPerMm
  const holePx = pxPerMm && holeMm ? pxPerMm * holeMm : undefined
  // the selected target's layout, else the one of a face found for sure; a weaker match is no hint
  const layout =
    r.layout ?? (found.sure && found.alike.length < 2 && fit ? layoutOf(fit.face) : undefined)
  const quality = photoQuality({ image: shot, scale: fk, black: found.black, holePx, layout })
  const paper = paperShot.map((p) => ({ x: p.x / fk + fx0, y: p.y / fk + fy0 }))
  const referenceObject =
    !found.fits.length && foundObject
      ? referenceObjectOnPhoto(foundObject, fk, fx0, fy0)
      : undefined
  return {
    kind: 'face',
    search: onPhoto(found, fk, fx0, fy0),
    ...(referenceObject && { referenceObject }),
    quality,
    paper,
  }
}

/** A detection run on the region (or the face, or the whole turned photo) at the working size. */
async function handleDetect(
  r: Extract<WorkerRequest, { kind: 'detect' | 'example' }>,
): Promise<WorkerReply> {
  const t = turnedBox(r.width, r.height, r.photoRotation)
  const all = [
    { x: t.x, y: t.y },
    { x: t.x + t.w, y: t.y + t.h },
  ]
  // Resized while loading to a hole about twice WORK_DIAMETER px; the module averages down to the working size.
  const k = Math.min(1, (2 * WORK_DIAMETER) / (r.holeDiameter * r.pxPerM))
  // the face's outline on the photo, grown by half a hole
  const holeMm = fromSi('length', r.holeDiameter)
  const onTurned = r.face && faceLabel(r.face, holeMm)
  // the margin the detection's ring around a hole at the region's edge needs
  const base = r.region ?? onTurned?.outline
  const pts = base ? [...base, ...(r.kind === 'example' ? [r.at] : [])] : all
  const [x0, y0, x1, y1] = box(pts, 4 * r.holeDiameter * r.pxPerM, r)
  if (x1 <= x0 || y1 <= y0) return { kind: 'proposals', proposals: [], flagged: [] }
  const img = await pixels(r, x0, y0, x1, y1, k)
  post({ kind: 'progress', done: 0.2 })
  const toWork = (p: Point): Point => ({ x: (p.x - x0) * k, y: (p.y - y0) * k })
  // the face on the working px: the work crop starts at (x0, y0) and is k times the photo
  const face =
    r.face &&
    faceLabel(
      {
        ...r.face,
        toFace: mul3(r.face.toFace, [1 / k, 0, x0, 0, 1 / k, y0, 0, 0, 1]),
      },
      holeMm,
    )
  const input = {
    image: { width: img.width, height: img.height, data: img.data },
    ...(r.region && { region: r.region.map(toWork) }),
    ...(face && { face }),
    pxPerM: r.pxPerM * k,
    expectedHoleDiameter: r.holeDiameter,
    minContrast: r.minContrast,
    onProgress: (done: number) => post({ kind: 'progress', done: 0.2 + 0.8 * done }),
  }
  const request = requestOf(r, input, toWork)
  const { detector, fellBack } = await servedDetector(
    r.model,
    {
      fetch: (url, signal) => fetch(url, { signal }),
      open: openOnnxModel,
      signal: AbortSignal.timeout(MODEL_LOAD_MS),
      report: (error) =>
        console.error('The hole model did not load; the classical detector runs.', error),
    },
    request,
  )
  if (fellBack) post({ kind: 'fallback' })
  const found = await detector.propose(request)
  return toPhotoPx(found, k, x0, y0)
}

/** The request of the example, auto or plain run on the working image. */
function requestOf(
  r: Extract<WorkerRequest, { kind: 'detect' | 'example' }>,
  input: HoleDetectionInput,
  toWork: (p: Point) => Point,
): ProposalRequest {
  if (r.kind === 'example') return { ...input, at: toWork(r.at) }
  if (r.auto) return { ...input, auto: true }
  return {
    ...input,
    ...(r.backing && { backing: r.backing }),
    ...(r.polarity && { polarity: r.polarity }),
  }
}

/** The reply with the run's working px mapped back to photo px: `k` times the photo, from (x0, y0). */
function toPhotoPx(found: Proposals, k: number, x0: number, y0: number): WorkerReply {
  return {
    kind: 'proposals',
    proposals: found.proposals.map((p) => ({
      ...p,
      x: p.x / k + x0,
      y: p.y / k + y0,
      diameter: p.diameter / k,
    })),
    flagged: found.flagged.map((f) => ({
      ...f,
      x: f.x / k + x0,
      y: f.y / k + y0,
      width: f.width / k,
      height: f.height / k,
    })),
    ...(found.holeDiameter !== undefined && { holeDiameter: found.holeDiameter }),
    ...(found.example && { example: { ...found.example, diameter: found.example.diameter / k } }),
  }
}
