import type { MessageDescriptor } from '@lingui/core'
import { type ConfidenceClass, lowestConfidence, type Provenance, valueConfidence } from '@rangefoundry/schema'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/confidence.json' with { type: 'json' }
import { close } from './field-spec.ts'
import { type LinguiWording, verbatim } from './wording.ts'

loadEnglish(englishMessages)

/** A value's confidence class and the words of where it comes from, shown beside the value. */
export interface Confidence {
  class: ConfidenceClass
  notes: LinguiWording[]
}

/** The class as a word beside a value. */
export const classWords: Record<ConfidenceClass, MessageDescriptor> = {
  high: /*i18n*/ { id: 'confidence.high', message: 'High' },
  medium: /*i18n*/ { id: 'confidence.medium', message: 'Medium' },
  low: /*i18n*/ { id: 'confidence.low', message: 'Low' },
}

/** The class as the first line of the notes. */
export const classLines: Record<ConfidenceClass, MessageDescriptor> = {
  high: /*i18n*/ { id: 'confidence.line.high', message: 'Confidence: high' },
  medium: /*i18n*/ { id: 'confidence.line.medium', message: 'Confidence: medium' },
  low: /*i18n*/ { id: 'confidence.line.low', message: 'Confidence: low' },
}

/** A value the user typed or kept in a design: no source or method is stated, so it stays below a maker's or standard's value. */
export const typedConfidence: Confidence = {
  class: 'medium',
  notes: [/*i18n*/ { id: 'confidence.typed', message: 'Your own value: no source or method stated.' }],
}

/** A case capacity the user measured with water, the method the field states. */
export const measuredConfidence: Confidence = {
  class: 'high',
  notes: [/*i18n*/ { id: 'confidence.measured', message: 'Measured by you: water capacity.' }],
}

/** A water capacity from a link or a shared record: someone else's measurement, not yours. */
export const sharedMeasuredConfidence: Confidence = {
  class: 'medium',
  notes: [
    /*i18n*/ {
      id: 'confidence.sharedMeasured',
      message: 'Water capacity from a link or a shared record: measured by someone else.',
    },
  ],
}

/** A bullet value measured from a photograph. */
export const photoConfidence: Confidence = {
  class: 'low',
  notes: [/*i18n*/ { id: 'confidence.photo', message: 'Estimated from a photo.' }],
}

/** A volume estimated from the cartridge's outline, with no capacity measured or recorded. */
export const estimatedConfidence: Confidence = {
  class: 'low',
  notes: [
    /*i18n*/ {
      id: 'confidence.estimated',
      message: 'Estimated from the outline: no case capacity measured or recorded.',
    },
  ],
}

/** A value whose class no source gives: unknown, so it counts as low. */
export const unknownConfidence: Confidence = {
  class: 'low',
  notes: [/*i18n*/ { id: 'confidence.unknown', message: 'No source to derive a class from.' }],
}

/** A user powder fitted to the user's strings. */
export const fittedConfidence: Confidence = {
  class: 'medium',
  notes: [/*i18n*/ { id: 'confidence.fitted', message: 'Fitted to your strings.' }],
}

/** A user powder run at a charge outside those it was fitted on. */
export const outsideFitConfidence: Confidence = {
  class: 'low',
  notes: [
    /*i18n*/ {
      id: 'confidence.outsideFit',
      message: 'The charge is outside the charges the powder was fitted on.',
    },
  ],
}

/** The source that marks a record's length as an estimate (kind computed, naming the length and not the mass), if one does. */
export const lengthEstimate = (record: { provenance?: Provenance | undefined }) =>
  record.provenance?.sources.find(
    // one covering the mass, or the whole record, computes the record rather than estimating the length from it
    (s) =>
      (s.kind ?? record.provenance?.kind) === 'computed' && s.fields?.includes('length') && !s.fields.includes('mass'),
  )

/** A length worked out from other values (mass, diameter, type) rather than measured or published: a major unknown. */
const estimatedLengthNote: LinguiWording = /*i18n*/ {
  id: 'confidence.estimatedLength',
  message: 'Length estimated from other values of the bullet, not measured or published.',
}

/** The class of a record's value at `path` from its provenance, its lowest source and that source's reason as the notes; none where it cannot be derived. `maker` is the name of the record's manufacturer. */
export function recordConfidence(
  record: { provenance?: Provenance | undefined },
  path: string,
  maker?: string,
): Confidence | undefined {
  const estimate = path === 'length' ? lengthEstimate(record) : undefined
  const estimateName = estimate && (estimate.title ?? estimate.publisher)
  if (estimate)
    return {
      class: 'low',
      notes: [
        estimatedLengthNote,
        ...(estimateName ? [verbatim(estimateName)] : []),
        ...(estimate.note ? [verbatim(estimate.note)] : []),
      ],
    }
  const derived = valueConfidence(record, path, maker)
  const source = derived?.sources[0]
  if (!derived || !source) return undefined
  const name = source.title ?? source.publisher
  return {
    class: derived.class,
    notes: [...(name ? [verbatim(name)] : []), ...(source.lowered ? [verbatim(source.lowered.reason)] : [])],
  }
}

/** A value computed from `inputs`: at most medium and never above its lowest input; none while an input has no class. */
export function computedConfidence(inputs: readonly (Confidence | undefined)[]): Confidence | undefined {
  if (inputs.some((c) => c === undefined)) return undefined
  const known = inputs as readonly Confidence[]
  // the notes name the lowest input itself, also where the cap lowers a high one to medium
  const from = known.find((c) => c.class === lowestConfidence(known.map((k) => k.class)))
  return {
    class: lowestConfidence(['medium', ...known.map((c) => c.class)]) ?? 'medium',
    notes: [
      /*i18n*/ { id: 'confidence.computed', message: 'Computed from the values it rests on.' },
      ...(from?.notes ?? []),
    ],
  }
}

/** The lowest of `values` with the one it comes from, the first on a tie; none without a class. */
export function lowestOf<T extends { confidence?: Confidence | undefined }>(
  values: readonly T[],
): (T & { confidence: Confidence }) | undefined {
  const classed = values.filter((v): v is T & { confidence: Confidence } => !!v.confidence)
  const lowest = lowestConfidence(classed.map((v) => v.confidence.class))
  return classed.find((v) => v.confidence.class === lowest)
}

/** A value of a user design at `path`: measured from its photo is low, its own override the user's, else its base record's value; none without either. `maker` is the name of the base's manufacturer. */
export function designValueConfidence(
  data: {
    overrides?: Record<string, unknown> | null | undefined
    photo?: { values: Partial<Record<string, { value: number }>> } | undefined
  },
  base: { status: string; record?: { provenance?: Provenance | undefined } },
  path: string,
  maker?: string,
): Confidence | undefined {
  const own = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], data.overrides)
  const ownValue = (own as { value?: unknown } | null | undefined)?.value
  if (typeof ownValue === 'number') {
    const photo = data.photo?.values[path]?.value
    return photo !== undefined && close(ownValue, photo) ? photoConfidence : typedConfidence
  }
  if (own === null || base.status !== 'found' || !base.record) return undefined
  return recordConfidence(base.record, path, maker)
}

/** The values that drive a run's peak pressure. */
export type RunInput = 'capacity' | 'bulletLength' | 'seating' | 'powder'

/** Each driving value by name. */
export const runInputWords: Record<RunInput, MessageDescriptor> = {
  capacity: /*i18n*/ { id: 'confidence.input.capacity', message: 'case capacity' },
  bulletLength: /*i18n*/ { id: 'confidence.input.bulletLength', message: 'bullet length' },
  seating: /*i18n*/ { id: 'confidence.input.seating', message: 'seating' },
  powder: /*i18n*/ { id: 'confidence.input.powder', message: 'powder' },
}

/** The lowest class among a run's driving values, with the value it comes from. */
export type RunConfidence = { input: RunInput; confidence: Confidence }
