/** Form fields: specs, typed text and SI values. */
import type { I18n, MessageDescriptor } from '@lingui/core'
import { fromSi, type QuantityKind, toSi } from '@rangefoundry/schema'
import { linguiOf } from '../i18n/lingui.ts'
import { type NumberRange, parseNumber } from '../i18n/number.ts'
import {
  exactFieldText,
  parseTwist,
  type Quantity,
  roundedFieldText,
  typedTwist,
  type UnitSystem,
} from './units.ts'

/** A form field: the text as typed or converted, and its SI value (undefined while empty or invalid). */
export type FieldValue = { text: string; si: number | undefined }

/** A spec's text: a Lingui message. */
export type SpecText = MessageDescriptor

export interface FieldSpec {
  key: string
  label: SpecText
  /** Field help, shown as the field description. */
  help?: SpecText | undefined
  quantity: Quantity
  required?: boolean
  /** Bounds in display units, only where they hold in every unit of the quantity. */
  min?: number
  max?: number
  /** Bounds in SI, for a quantity whose bounds differ by unit (a temperature); checked at the field's decimals. */
  siMin?: number
  siMax?: number
  /** The value must be greater than 0. */
  positive?: boolean
  /** The value must be a whole number. */
  integer?: boolean
  /** Initial SI value. */
  initial?: number | undefined
}

export type Fields = Record<string, FieldValue>

/** The stored quantity (mm, g, degrees, 1) of each quantity of a designer field. */
const storedKind = {
  length: 'length',
  mass: 'mass',
  angle: 'angle',
  ratio: 'dimensionless',
} as const satisfies Partial<Record<Quantity, QuantityKind>>

/** A designer field value in its stored unit, in SI. */
export const storedToSi = (q: keyof typeof storedKind, stored: number) =>
  toSi(storedKind[q], stored)

/** A designer field value in SI, in its stored unit. */
export const siToStored = (q: keyof typeof storedKind, si: number) => fromSi(storedKind[q], si)

/** A designer field of SI value `si`, its text rounded; empty without a value. */
export const fieldOf = (
  system: UnitSystem,
  s: Pick<FieldSpec, 'quantity'>,
  si: number | undefined,
): FieldValue => ({
  text: si === undefined ? '' : roundedFieldText(s.quantity, system, si),
  si,
})

/** Whether `a` equals `b` but for the noise of a unit round-trip; false without `b`. */
export const close = (a: number, b: number | undefined) =>
  b !== undefined && Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(b), 1e-12)

/** The range a field's typed text is read against: the bounds of its spec. */
export const rangeOf = (spec: FieldSpec): NumberRange => ({
  min: spec.min,
  max: spec.max,
  integer: spec.integer,
})

/** The bounds a stepper keeps to, in the shown unit `fromSi`: the display bounds and the SI bounds, the narrower of each. */
export function stepRange(spec: FieldSpec, fromSi: (si: number) => number): NumberRange {
  const tighter = (
    a: number | undefined,
    b: number | undefined,
    pick: (x: number, y: number) => number,
  ) => (a === undefined ? b : b === undefined ? a : pick(a, b))
  return {
    ...rangeOf(spec),
    min: tighter(spec.min, spec.siMin === undefined ? undefined : fromSi(spec.siMin), Math.max),
    max: tighter(spec.max, spec.siMax === undefined ? undefined : fromSi(spec.siMax), Math.min),
  }
}

const decimalsOf = (x: number) => String(x).split('.')[1]?.length ?? 0

/** The shown value one step up or down: the size snapped to whole unit steps (at least one), the value to the unit's decimals; none outside the spec's bounds (in shown units, as typed text is read). */
export function steppedValue(
  x: number,
  by: number,
  unitStep: number,
  dir: 1 | -1,
  range: { min?: number | undefined; max?: number | undefined },
) {
  const size = Math.max(1, Math.round(Math.abs(by) / unitStep)) * unitStep
  const next = Number((x + dir * size).toFixed(decimalsOf(unitStep)))
  const inside =
    (range.min === undefined || next >= range.min) && (range.max === undefined || next <= range.max)
  return inside && dir * (next - x) > 0 ? next : undefined
}

/** Canonical text has a point as the decimal mark; typed text goes through {@link typedFieldValue}. */
export function fieldValueFromText(q: Quantity, system: UnitSystem, text: string): FieldValue {
  const x = q === 'twist' ? (parseTwist(text) ?? Number.NaN) : Number(text)
  return {
    text,
    si: text.trim() === '' || !Number.isFinite(x) ? undefined : system[q].toSi(x),
  }
}

/** Either decimal mark is read ({@link parseNumber}); text that is no number stays as typed, with no value. */
export function typedFieldValue(
  q: Quantity,
  system: UnitSystem,
  raw: string,
  range: NumberRange = {},
): FieldValue {
  if (q === 'twist') {
    const text = typedTwist(raw)
    return text === undefined ? { text: raw, si: undefined } : fieldValueFromText(q, system, text)
  }
  const p = parseNumber(raw, range)
  return p.kind === 'number' ? fieldValueFromText(q, system, p.text) : { text: raw, si: undefined }
}

export function initialFields(
  specs: readonly FieldSpec[],
  system: UnitSystem,
  /** The field texts: `roundedFieldText` in the calculators. */
  text: typeof exactFieldText = exactFieldText,
): Fields {
  return Object.fromEntries(
    specs.map((s) => [
      s.key,
      { text: s.initial === undefined ? '' : text(s.quantity, system, s.initial), si: s.initial },
    ]),
  )
}

/** Rewrites each field's text in `system` from its SI value; SI values stay unchanged. */
export function switchFields(
  fields: Fields,
  specs: readonly FieldSpec[],
  system: UnitSystem,
  text: typeof exactFieldText = exactFieldText,
): Fields {
  const next = { ...fields }
  for (const s of specs) {
    const f = fields[s.key]
    if (f?.si !== undefined) next[s.key] = { text: text(s.quantity, system, f.si), si: f.si }
  }
  return next
}

/** Map of field key to its SI number (`FieldValue.si`), undefined where the text does not parse. */
export function siValues(fields: Fields): Record<string, number | undefined> {
  return Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.si]))
}

/** A spec's text in the language of `i18n`. */
export const specText = (text: SpecText, i18n: I18n = linguiOf('en')) => i18n._(text)
