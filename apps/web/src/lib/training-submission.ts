/** Prepares a metadata-stripped training photo and prefilled GitHub issue form URL (#153). */
import { fromSi, type ShotGroup } from '@rangefoundry/schema'
import type { HoleProposal } from '@rangefoundry/target-recognition'
import { maxReportChars } from './report-issue.ts'
import { type Frame, targetToView } from './target-editor.ts'
import { WordedError } from './worded-error.ts'

/** One corrected shot position in photo pixels. */
type TrainingShot = {
  x_px: number
  y_px: number
  diameter_px?: number | undefined
  placement?: string | undefined
}

/** One raw proposal returned by the hole-detection model, in photo pixels. */
type TrainingProposal = {
  x_px: number
  y_px: number
  diameter_px: number
  confidence: number
}

/** Structured JSON attached to a training-photo GitHub issue submission. */
export type TrainingPayload = {
  version: 1
  appVersion: string
  image: { width: number; height: number }
  caliberMm?: number | undefined
  target?: string | undefined
  distanceM?: number | undefined
  shots: TrainingShot[]
  proposals: TrainingProposal[]
}

const round1 = (n: number) => Number(n.toFixed(1))
const round3 = (n: number) => Number(n.toFixed(3))

/** Local pixels per meter at target point `(x, y)` using `targetToView`. */
function localScale(frame: Frame, x: number, y: number): number {
  const step = 0.001
  const o = targetToView(frame, { x, y })
  const ex = targetToView(frame, { x: x + step, y })
  const ey = targetToView(frame, { x, y: y + step })
  return (Math.hypot(ex.x - o.x, ex.y - o.y) + Math.hypot(ey.x - o.x, ey.y - o.y)) / 2 / step
}

/** Converts corrected shots and model proposals into a compact pixel-space JSON payload. */
export function buildTrainingPayload({
  appVersion,
  photo,
  frame,
  group,
  proposals,
  targetName,
}: {
  appVersion: string
  photo: { width: number; height: number }
  frame: Frame
  group: ShotGroup
  proposals: readonly HoleProposal[]
  targetName?: string | undefined
}): TrainingPayload {
  const fallbackDiaM = group.detection?.expectedHoleDiameter
  const bulletMm = fallbackDiaM !== undefined ? round3(fromSi('length', fallbackDiaM)) : undefined
  const shots: TrainingShot[] = group.shots.map((s) => {
    const pt = targetToView(frame, s)
    const diaM = s.holeDiameter ?? fallbackDiaM
    const dia = diaM !== undefined ? round1(diaM * localScale(frame, s.x, s.y)) : undefined
    return {
      x_px: round1(pt.x),
      y_px: round1(pt.y),
      ...(dia !== undefined && dia > 0 && { diameter_px: dia }),
      ...(s.placement && { placement: s.placement }),
    }
  })
  const raw: TrainingProposal[] = proposals.map((p) => ({
    x_px: round1(p.x),
    y_px: round1(p.y),
    diameter_px: round1(p.diameter),
    confidence: round3(p.confidence),
  }))
  return {
    version: 1,
    appVersion,
    image: { width: Math.round(photo.width), height: Math.round(photo.height) },
    ...(bulletMm !== undefined && { caliberMm: bulletMm }),
    ...(targetName || group.face?.id ? { target: targetName ?? group.face?.id } : {}),
    ...(group.distance !== undefined && { distanceM: round1(group.distance) }),
    shots,
    proposals: raw,
  }
}

/** Human-readable context lines for the training-photo issue form. */
export function trainingContextText(p: TrainingPayload): string {
  const lines = [
    `- Image: ${p.image.width} x ${p.image.height} px`,
    `- Corrected shots: ${p.shots.length}`,
    `- Model proposals: ${p.proposals.length}`,
    ...(p.caliberMm !== undefined ? [`- Caliber / hole diameter: ${p.caliberMm} mm`] : []),
    ...(p.target ? [`- Target: ${p.target}`] : []),
    ...(p.distanceM !== undefined ? [`- Distance: ${p.distanceM} m`] : []),
    `- App version: ${p.appVersion}`,
  ]
  return lines.join('\n')
}

/** Prefilled GitHub new-issue URL for `.github/ISSUE_TEMPLATE/training-photo.yml`, clamped to browser URL limits. */
export function trainingIssueUrl(repository: string, payload: TrainingPayload): string {
  let root = repository
  while (root.endsWith('/')) root = root.slice(0, -1)
  const base = `${root}/issues/new`
  const titleParts = [
    'Training photo:',
    `${payload.shots.length} ${payload.shots.length === 1 ? 'shot' : 'shots'}`,
    ...(payload.caliberMm !== undefined ? [`${payload.caliberMm} mm`] : []),
    ...(payload.target ? [payload.target] : []),
  ]
  const build = (shotsJson: string) => {
    const query = new URLSearchParams({
      template: 'training-photo.yml',
      labels: 'training photo',
      title: titleParts.join(' '),
      context: trainingContextText(payload),
      shots: shotsJson,
    })
    return `${base}?${query.toString()}`
  }
  const full = build(JSON.stringify(payload))
  if (full.length <= maxReportChars) return full
  // if a very large proposal list exceeds URL length, drop proposals first to keep every corrected shot intact
  const trimmed = build(JSON.stringify({ ...payload, proposals: [] }))
  return trimmed.length <= maxReportChars
    ? trimmed
    : build(JSON.stringify({ ...payload, proposals: [], shots: payload.shots.slice(0, 100) }))
}

/** Re-encodes `photoUrl` onto an offscreen canvas as JPEG, stripping all EXIF/GPS/camera metadata. */
export async function reencodeCleanPhoto(
  photoUrl: string,
  width: number,
  height: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const img = new Image()
  img.src = photoUrl
  await img.decode()
  const w = Math.max(1, Math.round(width || img.naturalWidth))
  const h = Math.max(1, Math.round(height || img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new WordedError((t) => t('no canvas'))
  ctx.drawImage(img, 0, 0, w, h)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  if (!blob) throw new WordedError((t) => t('the browser made no image'))
  return { blob, width: w, height: h }
}
