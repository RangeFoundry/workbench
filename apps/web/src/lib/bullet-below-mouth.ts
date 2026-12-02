import type { Bullet } from '@rangefoundry/schema'
import { type BulletDimensions, intrusion } from '@rangefoundry/svg-drawings/seating'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import type { Suggestion } from './input-defaults.ts'

/** Why the bullet is not seated: the record has no length or diameter, its outline is refused, the cartridge has no case length, CBTO needs a base-to-ogive, no seating is entered. */
export type Unseated = 'dimensions' | 'outline' | 'chamber' | 'cbto' | 'seating'

/** Volume and interval in m³, with what it rests on, or refused naming what is missing (English, for `t`). */
export type BelowMouth =
  | {
      kind: 'estimate'
      volume: number
      low: number
      high: number
      coal: 'entered' | 'L6'
      because: Unseated
    }
  | { kind: 'refused'; missing: Message[]; because: Unseated }

const cm3 = 1e-6

/** The first thing that keeps a chosen bullet from being seated. */
export function unseatedBecause(o: {
  /** The record gives a shape (a length and a diameter). */
  shaped: boolean
  /** The outline of that shape is refused. */
  refused: boolean
  /** The cartridge gives a case length. */
  chamber: boolean
  /** CBTO is chosen and the bullet has no base-to-ogive. */
  cbto: boolean
}): Unseated {
  if (!o.shaped) return 'dimensions'
  if (o.refused) return 'outline'
  if (!o.chamber) return 'chamber'
  return o.cbto ? 'cbto' : 'seating'
}

const becauseText: Record<Unseated, Message> = {
  dimensions: msg('the bullet has no length or diameter'),
  outline: msg('the bullet outline is refused'),
  chamber: msg('the cartridge has no case length'),
  cbto: msg('CBTO is chosen and the bullet has no base-to-ogive'),
  seating: msg('no seating length is entered'),
}

const coalText = { entered: msg('the COAL entered'), L6: msg('L6 of the cartridge') }

/** Approximate, with the interval of the volume behind the bullet; a seated bullet leaves the capacity as it is. */
export function lessBullet(
  capacity: Suggestion | undefined,
  unseated: BelowMouth | undefined,
  show: { text: (si: number) => string; unit: string },
  t: Translator['t'],
): Suggestion | undefined {
  if (!capacity || !unseated) return capacity
  if (unseated.kind === 'refused') return undefined
  const si = capacity.si - unseated.volume
  const [low, high] = [capacity.si - unseated.high, capacity.si - unseated.low]
  if (!(low > 0)) return undefined
  const [coal, because] = [t(coalText[unseated.coal]), t(becauseText[unseated.because])]
  const basis = t('Seated at {coal}, because {because}.', { coal, because })
  return {
    si,
    approximate: true,
    halfWidth: Math.max(si - low, high - si) / si,
    source: `${t(
      '{capacity}, less the bullet volume below the mouth, estimated at {volume} {unit}: approximate, interval {low} to {high} {unit}.',
      {
        capacity: capacity.source,
        volume: show.text(unseated.volume),
        unit: show.unit,
        low: show.text(low),
        high: show.text(high),
      },
    )} ${basis}`,
  }
}

/** What keeps the bullet volume below the mouth from being estimated; a bullet without a length takes no estimate (`apps/docs/docs/models/case-capacity.md`, "Bullet without a length"). */
function missingOf(o: {
  diameter: number | undefined
  length: number | undefined
  outline: BulletDimensions | undefined
  chamber: object | undefined
  coal: number | undefined
}): Message[] {
  return [
    ...(o.diameter === undefined ? [msg('bullet diameter')] : []),
    ...(o.length === undefined && !o.outline ? [msg('bullet length')] : []),
    ...(o.chamber === undefined ? [msg('case length L3')] : []),
    ...(o.chamber && o.coal === undefined ? [msg('overall length COAL or L6')] : []),
  ]
}

/** At the COAL entered, else at L6; from the outline, else the length at the diameter found. */
export function belowMouth(a: {
  /** The record with the typed values in place. */
  record: Partial<Bullet>
  /** The shape of the record in mm, when its outline is built. */
  shape: BulletDimensions | undefined
  /** The cartridge's groove diameter Z, mm. */
  groove: number | undefined
  /** The cartridge's case length L3 and maximum overall length L6, mm; none without an L3. */
  chamber: { caseLength: number; cartridgeL6?: number | undefined } | undefined
  /** The COAL entered, mm. */
  coal: number | undefined
  because: Unseated
}): BelowMouth {
  const { record, shape, chamber, because } = a
  const positive = (v: number | undefined) => (v !== undefined && v > 0 ? v : undefined)
  const diameter = positive(shape?.diameter ?? record.diameter?.value ?? a.groove)
  const length = positive(record.length?.value)
  const coal = a.coal ?? chamber?.cartridgeL6
  // a record with a length but no diameter of its own: its length at the diameter found
  const outline = shape ?? (diameter && length ? { diameter, length } : undefined)
  const missing = missingOf({ diameter, length, outline, chamber, coal })
  if (missing.length > 0 || !outline || !chamber || coal === undefined)
    return { kind: 'refused', missing, because }
  const basis = { because, coal: a.coal === undefined ? ('L6' as const) : ('entered' as const) }
  try {
    const e = intrusion({
      bullet: outline,
      caseLength: chamber.caseLength,
      coal,
      lengthSource: 'measured',
    })
    return {
      kind: 'estimate',
      volume: e.volume.value * cm3,
      low: e.low * cm3,
      high: e.high * cm3,
      ...basis,
    }
  } catch (e) {
    // the outline of this length and diameter is refused (a value typed wrong)
    if (e instanceof RangeError)
      return { kind: 'refused', missing: [msg('a bullet length that gives an outline')], because }
    throw e
  }
}
