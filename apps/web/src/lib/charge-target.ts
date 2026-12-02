import type { I18n, MessageDescriptor } from '@lingui/core'
import type { ChargeRange, ChargeTargetKind } from '@rangefoundry/ballistics'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import { formatNumber, plainNumber } from '../i18n/number.ts'
import type { LinguiSay, Translator } from '../i18n/translate.ts'
import englishMessages from '../locales/en/lib/charge-target.json' with { type: 'json' }
import type { ErrorBody, InteriorResponse } from './api-types.ts'
import { translateMessage } from './core-messages.ts'
import { interiorFields } from './interior-input.ts'
import { thrownSay } from './thrown-say.ts'
import { type UnitSystem, withUnit } from './units.ts'

loadEnglish(englishMessages)

/** Targets of `POST /interior/charge-target`. */
export type TargetKind = ChargeTargetKind

export const targetKinds: { value: TargetKind; label: MessageDescriptor }[] = [
  {
    value: 'peakPressure',
    label: /*i18n*/ { id: 'chargeTarget.peakPressure', message: 'Peak pressure' },
  },
  {
    value: 'muzzleVelocity',
    label: /*i18n*/ { id: 'chargeTarget.muzzleVelocity', message: 'Muzzle velocity' },
  },
  { value: 'loadRatio', label: /*i18n*/ { id: 'chargeTarget.loadRatio', message: 'Load ratio' } },
  {
    value: 'barrelTime',
    label: /*i18n*/ { id: 'chargeTarget.barrelTime', message: 'Barrel time' },
  },
  {
    value: 'bulletLeadTime',
    label: /*i18n*/ { id: 'chargeTarget.bulletLeadTime', message: 'Bullet lead time' },
  },
]

/** The unit a target is typed and shown in; `toSi` and `fromSi` for the request's SI value. */
interface TargetUnit {
  symbol: string
  toSi(x: number): number
  fromSi(si: number): number
  decimals: number
}

/** `percent`: the peak pressure as a percentage of the cartridge's compared CIP limit. */
export function targetUnit(kind: TargetKind, system: UnitSystem, percent = false): TargetUnit {
  if (kind === 'peakPressure')
    return percent ? { symbol: '% of Pmax', ...same, decimals: 1 } : system.pressure
  if (kind === 'muzzleVelocity') return system.velocity
  if (kind === 'loadRatio') return { symbol: '', ...same, decimals: 3 }
  return { symbol: 'ms', toSi: (x) => x * 1e-3, fromSi: (si) => si * 1e3, decimals: 3 }
}
const same = { toSi: (x: number) => x, fromSi: (x: number) => x }

/** 200 answer; `result` has no `points`. */
export interface ChargeTargetResponse {
  notice: string
  /** kg. */
  charge: number
  achievedValue: number
  relativeTolerance: number
  target: { kind: TargetKind; value: number; limit?: { pressure: number } }
  reachable: ChargeRange
  burnoutInBarrel: boolean
  result: Omit<InteriorResponse['result'], 'points'>
  pressureRange: InteriorResponse['pressureRange']
  limits?: InteriorResponse['limits']
  warnings: InteriorResponse['warnings']
}

/** 422 answer of a target the solver refuses, or any other error body. */
export type ChargeTargetRefusal = ErrorBody & {
  target?: { limit?: { pressure: number } }
  reachable?: ChargeRange
  /** `noValidRun`: `reason` and `field` of the first scanned run that failed. */
  failure?: { reason: string; field?: string }
}

/** A target as typed: a number, or the text of a `NumberInput` such as "12." or "0.", NaN where it is no number. */
export function targetNumber(typed: string | number): number {
  if (typeof typed === 'number') return typed
  const text = typed.trim()
  return text === '' ? Number.NaN : Number(text)
}

/** Highest `target.value` the API accepts (`packages/use-cases/src/charge-schema.ts`), Pa or percent. */
const targetMax = 1e12

/** Not above 0 or above what the API accepts, in the unit shown. */
export function targetError(
  typed: string | number,
  unit: TargetUnit,
  i18n: I18n,
): string | undefined {
  const x = targetNumber(typed)
  const symbol = unit.symbol ? ` ${unit.symbol}` : ''
  if (!(x > 0))
    return i18n._({
      id: 'chargeTarget.enterTargetAbove0',
      message: 'Enter a target above 0{unit}.',
      values: { unit: symbol },
    })
  if (!Number.isFinite(unit.toSi(x)) || unit.toSi(x) > targetMax)
    return i18n._({
      id: 'chargeTarget.enterTargetAtMost',
      message: 'Enter a target of at most {max}{unit}.',
      values: {
        max: plainNumber(unit.fromSi(targetMax)),
        unit: symbol,
      },
    })
}

/** With a bulk density (kg/m³) the charge is capped at the load ratio limit. */
export function chargeTargetBody(
  base: {
    model?: string | undefined
    load: { propellant: object }
    cartridge?: string | undefined
  },
  bulkDensity: number | undefined,
  target: { kind: TargetKind; value: number; percent: boolean },
) {
  const { model: _model, load, ...rest } = base
  return {
    ...rest,
    load:
      bulkDensity === undefined
        ? load
        : { ...load, propellant: { ...load.propellant, bulkDensity } },
    target: {
      kind: target.kind,
      value: target.value,
      ...(target.percent && { unit: 'percentOfLimit' as const }),
    },
  }
}

/** The sentence for a percentage target of a cartridge without a comparable CIP limit. */
export const noComparableLimitText = /*i18n*/ {
  id: 'chargeTarget.noComparableLimit',
  message: 'The cartridge has no CIP limit to compare with.',
}

const number = (u: TargetUnit, si: number) => formatNumber(u.fromSi(si), u.decimals)

/** The workbench field behind each load path the model reports as invalid. */
const loadFieldKeys: Record<string, string> = {
  'chamber.volume': 'volume',
  'chamber.boreArea': 'boreArea',
  'chamber.boreDiameter': 'boreDiameter',
  'chamber.throatWear': 'throatWear',
  'barrel.length': 'travel',
  'barrel.twist': 'twist',
  'bullet.mass': 'bulletMass',
  charge: 'charge',
  'propellant.specificEnergy': 'propellantEnergy',
  'propellant.gamma': 'gamma',
  'propellant.density': 'density',
  'propellant.covolume': 'covolume',
  propellantTemperature: 'propellantTemperature',
  ignitionPressure: 'ignitionPressure',
  startPressure: 'startPressure',
  'resistance.friction': 'boreFriction',
  'leakage.area': 'leakArea',
}

/** The label the workbench shows for a load field, else the model's own name for it. */
function fieldLabel(field: string, i18n: I18n): string {
  const key = loadFieldKeys[field]
  const spec = key === undefined ? undefined : interiorFields.find((f) => f.key === key)
  return spec ? i18n._(spec.label) : field
}

/** The refusal in words, in the units shown; the reachable range is part of it. */
export function refusalText(
  refusal: ChargeTargetRefusal,
  kind: TargetKind,
  system: UnitSystem,
  percent: boolean,
  t: Translator['t'],
  i18n: I18n,
): string {
  const { reason, reachable, failure } = refusal
  if ((reason === 'belowRange' || reason === 'aboveRange') && reachable) {
    const limit = refusal.target?.limit?.pressure
    const u = targetUnit(kind, system, percent)
    // a percentage target: the reachable pressures as a share of the limit
    const shown = (si: number) => number(u, percent && limit ? (si / limit) * 100 : si)
    const at = ({ value, charge }: ChargeRange['minValue']) =>
      i18n._({
        id: 'chargeTarget.valueAt',
        message: '{value} at {charge}',
        values: {
          value: `${shown(value)}${u.symbol ? ` ${u.symbol}` : ''}`,
          charge: withUnit('charge', system, charge),
        },
      })
    const range = { low: at(reachable.minValue), high: at(reachable.maxValue) }
    return reason === 'aboveRange'
      ? i18n._({
          id: 'chargeTarget.aboveRange',
          message:
            'The simulation does not reach this high a value; over the charges tried it spans {low} to {high}.',
          values: range,
        })
      : i18n._({
          id: 'chargeTarget.belowRange',
          message:
            'The simulation does not reach this low a value; over the charges tried it spans {low} to {high}.',
          values: range,
        })
  }
  // the load is the problem, not the target
  if (reason === 'noValidRun' && failure) {
    const why = translateMessage(failure.reason, i18n)
    return failure.field
      ? i18n._({
          id: 'chargeTarget.noValidRunField',
          message:
            'The simulation gives no valid run for this load. Reason: {reason}; field: {field}.',
          values: {
            reason: why,
            field: fieldLabel(failure.field, i18n),
          },
        })
      : i18n._({
          id: 'chargeTarget.noValidRunReason',
          message: 'The simulation gives no valid run for this load. Reason: {reason}.',
          values: { reason: why },
        })
  }
  const reasons: Record<string, MessageDescriptor> = {
    notMonotone: /*i18n*/ {
      id: 'chargeTarget.notMonotone',
      message: 'The value crosses the target at more than one charge.',
    },
    bracketFailed: /*i18n*/ {
      id: 'chargeTarget.bracketFailed',
      message: 'No two neighboring charges with a valid run enclose the target.',
    },
    toleranceNotReached: /*i18n*/ {
      id: 'chargeTarget.toleranceNotReached',
      message: 'The search did not reach its tolerance.',
    },
    noValidRun: /*i18n*/ {
      id: 'chargeTarget.noValidRun',
      message: 'No charge in the range gives a valid run with this value.',
    },
    noComparableLimit: noComparableLimitText,
    severalLimits: /*i18n*/ {
      id: 'chargeTarget.severalLimits',
      message:
        'The cartridge has a CIP limit per variant, so a percentage has no single limit. Enter the pressure instead.',
    },
  }
  const known = reason && reasons[reason]
  if (known) return i18n._(known)
  return refusal.message
    ? translateMessage(refusal.message, i18n)
    : i18n._({ id: 'chargeTarget.notFound', message: 'The charge could not be found.' })
}

/** What the dialog keeps of an answer: the text is written in the language shown, not the one it came in. */
export type Outcome =
  | { kind: 'found'; body: ChargeTargetResponse }
  | { kind: 'refused'; text: LinguiSay }
  | { kind: 'failed'; text: LinguiSay }

/** The load request to post, or the text that says why not: a bad value, an unbuilt load, no bulk density. */
export function checkedRequest<R extends { bulkDensity?: number | undefined }>(
  value: string | number,
  unit: ReturnType<typeof targetUnit>,
  kind: TargetKind,
  loadRequest: () => R,
): { req: R } | { text: LinguiSay } {
  if (targetError(value, unit, linguiOf('en')))
    return { text: (_, i18n) => targetError(value, unit, i18n) ?? '' }
  let req: R
  try {
    req = loadRequest()
  } catch (err) {
    return { text: thrownSay(err) }
  }
  if (kind === 'loadRatio' && req.bulkDensity === undefined)
    return {
      text: (_, i18n) =>
        i18n._({
          id: 'chargeTarget.needsBulkDensity',
          message: 'The load ratio needs a powder with a bulk density.',
        }),
    }
  return { req }
}

/** The answer for an HTTP response of the solver: found, refused (422) or failed. */
export function answerOf(
  res: Response,
  json: unknown,
  kind: TargetKind,
  system: UnitSystem,
  asPercent: boolean,
): Outcome {
  if (res.ok && json) return { kind: 'found', body: json as ChargeTargetResponse }
  if (res.status === 422 && json)
    return {
      kind: 'refused',
      text: (t, i18n) => refusalText(json as ChargeTargetRefusal, kind, system, asPercent, t, i18n),
    }
  const message = (json as ChargeTargetRefusal | undefined)?.message ?? `Error ${res.status}.`
  return { kind: 'failed', text: (_, i18n) => translateMessage(message, i18n) }
}
