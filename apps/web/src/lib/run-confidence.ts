import { type Bullet, type Powder, toSi } from '@rangefoundry/schema'
import {
  type Confidence,
  computedConfidence,
  estimatedConfidence,
  fittedConfidence,
  lowestOf,
  measuredConfidence,
  outsideFitConfidence,
  type RunConfidence,
  type RunInput,
  recordConfidence,
  sharedMeasuredConfidence,
  typedConfidence,
  unknownConfidence,
} from './confidence.ts'
import { close } from './field-spec.ts'
import type { PowderDesign } from './powder-designs.ts'

/** The class of a run's bullet length, mm: the record's or the design's while it holds their value, a typed one the user's, a missing record's link unknown. */
export function lengthConfidenceOf(a: {
  length: number | undefined
  bullet: Bullet | undefined
  design: { record?: Partial<Bullet> | undefined; lengthConfidence?: Confidence | undefined } | undefined
  typed: number | undefined
  maker: string | undefined
}): Confidence | undefined {
  const { length, bullet, design } = a
  if (length === undefined) return undefined
  if (close(length, (bullet ?? design?.record)?.length?.value))
    return (bullet ? recordConfidence(bullet, 'length', a.maker) : design?.lengthConfidence) ?? unknownConfidence
  return a.typed !== undefined && a.typed > 0 ? typedConfidence : unknownConfidence
}

/** The class of a run's powder: a catalogue record's model, lowered to the user's where a field no longer holds the record's value; a design fitted, or low at a charge outside the charges of its fit, else typed. */
export function powderConfidenceOf(a: {
  powder: Powder | undefined
  design: PowderDesign | undefined
  linked: boolean
  /** The record's model values, SI, by field key. */
  origin: Record<string, number> | undefined
  fields: Readonly<Record<string, { si?: number | undefined } | undefined>>
  /** The run's charges, kg. */
  charges: readonly number[]
  maker: string | undefined
}): Confidence {
  const { powder, design } = a
  // a record without a burn model: the run's model values are the user's
  if (powder && !powder.interior) return typedConfidence
  if (powder) {
    const own = recordConfidence(powder, 'interior', a.maker) ?? unknownConfidence
    // the start pressure follows a rule by barrel when the record gives none: not the powder's value
    const typedOver = Object.entries(a.origin ?? {}).some(([key, si]) => {
      const now = a.fields[key]?.si
      return key !== 'startPressure' && now !== undefined && !close(now, si)
    })
    return typedOver ? (lowestOf([{ confidence: own }, { confidence: typedConfidence }])?.confidence ?? own) : own
  }
  if (!design) return a.linked ? unknownConfidence : typedConfidence
  if (!design.fit) return typedConfidence
  const fitted = design.fit.input.map((i) => toSi('mass', i.charge.value))
  const [low, high] = [Math.min(...fitted), Math.max(...fitted)]
  const outside = a.charges.some((c) => c < low && !close(c, low)) || a.charges.some((c) => c > high && !close(c, high))
  return outside ? outsideFitConfidence : fittedConfidence
}

/** The capacity's class: measured, typed, a design outline's estimate, an approximate volume computed from the capacity, else the class of the capacity the volume starts from. */
export function capacityConfidenceOf(a: {
  measured: boolean
  /** The measured capacity came from a link or a shared record, not from the user's own input. */
  shared?: boolean | undefined
  typed: boolean
  estimated: boolean
  /** The volume is approximated from the capacity, as for a bullet below the case mouth. */
  approximate?: boolean | undefined
  seated: { water?: { from?: string; confidence: Confidence } | undefined }
}): Confidence {
  if (a.measured) return a.shared ? sharedMeasuredConfidence : measuredConfidence
  if (a.typed) return typedConfidence
  if (a.estimated) return estimatedConfidence
  const fromShared = a.shared && a.seated.water?.from === 'measured'
  const water = fromShared ? sharedMeasuredConfidence : (a.seated.water?.confidence ?? estimatedConfidence)
  return a.approximate ? (computedConfidence([water]) ?? estimatedConfidence) : water
}

/** The lowest class among the values that drive a run's peak pressure; a value the run does not use has none. */
export const runConfidenceOf = (inputs: Record<RunInput, Confidence | undefined>): RunConfidence | undefined =>
  lowestOf((Object.keys(inputs) as RunInput[]).map((input) => ({ input, confidence: inputs[input] })))
