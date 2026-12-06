import { type Message, msg, type Say } from '../i18n/translate.ts'
import { propellantTemperatureRange } from './interior-input.ts'

/** Steps the API accepts at most (`caps.ladderSteps`); around the charge, an odd count of them. */
export const maxLadderSteps = 21

/** Why the typed count of ladder steps cannot run, else undefined: a whole number from 1 to {@link maxLadderSteps}, around the charge 0 to 10 each side; never clamped. */
export function stepsError(draft: string | number, around: boolean): Say | undefined {
  const n = typeof draft === 'number' ? draft : draft.trim() === '' ? Number.NaN : Number(draft)
  const [lo, hi] = around ? [0, (maxLadderSteps - 1) / 2] : [1, maxLadderSteps]
  if (Number.isInteger(n) && n >= lo && n <= hi) return
  return (t) =>
    around
      ? t('Steps each side must be {min} to {max}.', { min: lo, max: hi })
      : t('Ladder steps must be {min} to {max}.', { min: lo, max: hi })
}

/** The direction of a ladder: up or down from the start, or around it. */
export type LadderDirection = 'up' | 'down' | 'around'

/** What a ladder varies: the charge, the seating depth or the powder temperature. */
type LadderKind = 'charge' | 'seating' | 'temperature'

export const ladderKinds: readonly { value: LadderKind; label: Message }[] = [
  { value: 'charge', label: msg('Charge') },
  { value: 'seating', label: msg('Seating') },
  { value: 'temperature', label: msg('Temperature') },
]

/** The kinds a ladder can run. */
export type RunnableLadderKind = LadderKind

/** A link's or file's ladder kind; anything else is the charge. */
export const runKindOf = (v: string | null | undefined): RunnableLadderKind =>
  v === 'seating' || v === 'temperature' ? v : 'charge'

/** The model varies the burn rate with temperature only through the powder record's sensitivity. */
export function temperatureLadderBlockReason(
  powderLabel: string | undefined,
  hasSensitivity: boolean,
): Say | undefined {
  if (hasSensitivity) return
  return (t) =>
    powderLabel
      ? t(
          '{label} has no temperature sensitivity, so the model cannot vary its burn rate with temperature.',
          { label: powderLabel },
        )
      : t(
          "No powder chosen: the model varies the burn rate with temperature only through the powder record's temperature sensitivity.",
        )
}

/** The values of a ladder: `start + i * step` up or down, or an odd count centered on `start`, lowest first. */
export function ladderValues(
  start: number,
  step: number,
  steps: number,
  direction: LadderDirection,
) {
  return Array.from({ length: steps }, (_, i) =>
    direction === 'around'
      ? start + (i - (steps - 1) / 2) * step
      : start + (direction === 'up' ? 1 : -1) * i * step,
  )
}

/** Temperatures in K from `start`; `show` writes a temperature in the page's unit with its symbol where the error shows. */
export function temperatureLadder(
  start: number | undefined,
  step: number,
  steps: number,
  direction: LadderDirection,
  show: (k: number) => string,
): { steps: number[] } | { error: Say } {
  if (start === undefined)
    return {
      error: (t) => t('Powder temperature is empty: the temperature ladder starts from it.'),
    }
  const values = ladderValues(start, step, steps, direction)
  const [lo, hi] = [Math.min(...values), Math.max(...values)]
  const { siMin, siMax } = propellantTemperatureRange
  // a rung beyond the powder temperature field's own range: rounding of a typed start still holds
  const out = lo < siMin - 1e-9 ? lo : hi > siMax + 1e-9 ? hi : undefined
  if (out !== undefined)
    return {
      error: (t) =>
        t('The ladder reaches {temperature}; a powder temperature must be {min} to {max}.', {
          temperature: show(out),
          min: show(siMin),
          max: show(siMax),
        }),
    }
  return { steps: values }
}

/** The length a bullet is seated by: the `seating.by` values of a saved workbench state. */
export type SeatingLengthKind = 'overallLength' | 'baseToOgive'
/** The short name of each seating length, as the page and the print show it. */
export const seatingLengthName: Record<SeatingLengthKind, string> = {
  overallLength: 'COAL',
  baseToOgive: 'CBTO',
}

/** From the seating preview (`seat` of `@rangefoundry/svg-drawings/seating`). */
export type SeatingLengths = {
  lengthKind: SeatingLengthKind
  /** Slider range of the length it seats by, m. */
  range: readonly [number, number]
  /** Volume behind the bullet (m³), travel and jump (m) at `value` (m); absent without the record values; a hollow base of assumed depth adds its volume bracket (`cavityRange`, m³), a revolver's cylinder gap its gap and the travel at which the base leaves the cylinder (`cylinderGap`, m) and a barrel from the forcing cone the cylinder run the travel includes (`cylinderRun`, m). */
  at: (value: number) => {
    volume?: number | undefined
    travel?: number | undefined
    jump?: number | undefined
    cavityRange?: CavityRange | undefined
    cylinderGap?: CylinderGap | undefined
    cylinderRun?: number | undefined
  }
}

/** Bounds of the volume behind the bullet over the depth bracket of a hollow base's cavity, m³. */
export type CavityRange = { low: number; high: number }

/** A revolver's cylinder gap and the travel at which the bullet base leaves the cylinder, m. */
export type CylinderGap = { gap: number; exit: number }

/** One step of a seating ladder: the length the bullet is seated by (m) and what follows from it. */
export type SeatingStep = {
  value: number
  volume: number
  travel: number
  jump?: number
  cavityRange?: CavityRange | undefined
  cylinderGap?: CylinderGap | undefined
  /** The cylinder run the travel includes, m: kept apart from `cylinderGap`, which a typed leak area drops. */
  cylinderRun?: number | undefined
}

/** `show` writes lengths in the page's unit where the error shows, so the messages name the unit the fields show. */
export function seatingLadder(
  seat: SeatingLengths,
  start: number | undefined,
  step: number,
  steps: number,
  direction: LadderDirection,
  show: (m: number) => string,
): { steps: SeatingStep[] } | { error: Say } {
  const name = seatingLengthName[seat.lengthKind]
  if (start === undefined)
    return { error: (t) => t('{name} is empty: the seating ladder starts from it.', { name }) }
  const lengths = ladderValues(start, step, steps, direction)
  const [lo, hi] = [Math.min(...lengths), Math.max(...lengths)]
  const [from, to] = seat.range
  // a millionth of a millimeter: a step that lands on the range's end is inside it
  if (lo < from - 1e-9 || hi > to + 1e-9)
    return {
      error: (t) =>
        t(
          '{name} {lo} to {hi} is outside the seating range {from} to {to} of this cartridge and bullet.',
          { name, lo: show(lo), hi: show(hi), from: show(from), to: show(to) },
        ),
    }
  const out: SeatingStep[] = []
  for (const value of lengths) {
    const { volume, travel, jump, cavityRange, cylinderGap, cylinderRun } = seat.at(value)
    if (volume === undefined || travel === undefined)
      return { error: (t) => t('The seating ladder needs a case capacity and a barrel length.') }
    if (volume <= 0)
      return {
        error: (t) =>
          t('The case volume behind the bullet is 0 or less at {name} {value}.', {
            name,
            value: show(value),
          }),
      }
    out.push({
      value,
      volume,
      travel,
      ...(jump !== undefined && { jump }),
      ...(cavityRange && { cavityRange }),
      ...(cylinderGap && { cylinderGap }),
      ...(cylinderRun !== undefined && { cylinderRun }),
    })
  }
  return { steps: out }
}
