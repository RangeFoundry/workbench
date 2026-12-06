import type { I18n } from '@lingui/core'
import { fillLoadRatioLimit, loadRatio, solidFill, solidFillLimit } from '@rangefoundry/ballistics'
import { fromSi, sheetId, toSi } from '@rangefoundry/schema'
// the words alone: the package root would pull the schemas of the runs into the workbench
import type { advisoryText } from '@rangefoundry/use-cases/advisories'
import { formatNumber } from '../i18n/number.ts'
import { type LinguiSay, type Message, msg, type Translator } from '../i18n/translate.ts'
import type { InteriorResponse } from './api-types.ts'
import { translateMessage } from './core-messages.ts'
import type { LadderDirection } from './seating-ladder.ts'
import { formatQuantity, type UnitSystem } from './units.ts'

/** Input panels of the load workbench, in reading order. */
const panelOrder = ['cartridge', 'bullet', 'powder', 'firearm'] as const
export type InputPanel = (typeof panelOrder)[number]

type Limit = NonNullable<InteriorResponse['limits']>[number]

/** Undefined without one or when the cartridge's variants compare different limits. */
export function pressureLimit(limits: Limit[] | undefined) {
  const compared = limits?.filter((l) => l.compared && l.pressure !== undefined) ?? []
  const [first] = compared
  return compared.every((l) => l.pressure === first?.pressure) ? first : undefined
}

/** `100 * peakPressure / p_limit` with `p_limit` the compared limit (`pressureLimit`); undefined without one. */
export function percentOfPressureLimit(peakPressure: number, limits: Limit[] | undefined) {
  const limit = pressureLimit(limits)
  if (!limit?.pressure) return
  return { percent: (100 * peakPressure) / limit.pressure, limit }
}

/** Bullet lead time: muzzle time less 10 % pressure time, both from ignition; undefined when the latter is 0. */
export function bulletLeadTime(r: { muzzleTime: number; tenPercentPressureTime: number }) {
  return r.tenPercentPressureTime > 0 ? r.muzzleTime - r.tenPercentPressureTime : undefined
}

/** Charge kg, densities kg/m³, volume m³. */
export function solidFillWarning(
  charge: number,
  density: number,
  bulkDensity: number | undefined,
  volume: number,
  t: Translator['t'],
) {
  const fill = solidFill(charge, density, volume)
  if (!(fill > solidFillLimit)) return
  const ratio = loadRatio(charge, bulkDensity, volume)
  const limit = solidFillLimit
  const max =
    ratio === undefined || bulkDensity === undefined
      ? undefined
      : formatNumber(fillLoadRatioLimit(density, bulkDensity), 2)
  return {
    code: 'solidFill',
    text:
      ratio === undefined || max === undefined
        ? t(
            'Simulation: solid fill {fill} is above {limit}; the model is outside the range it was built for.',
            { fill: formatNumber(fill, 2), limit },
          )
        : t(
            'Simulation: load ratio {ratio} is above {max}, solid fill {limit} for this powder; the model is outside the range it was built for.',
            { ratio: formatNumber(ratio, 2), max, limit },
          ),
    line:
      ratio === undefined || max === undefined
        ? t('Solid fill {fill} is above the model limit of {limit}.', {
            fill: formatNumber(fill, 2),
            limit,
          })
        : t('Load ratio {ratio} is above the model limit of {max}.', {
            ratio: formatNumber(ratio, 2),
            max,
          }),
  }
}

/** Steps count 1 to n in ladder order: up and down start at the charge as entered, around is lowest first. */
export const stepLabel = (i: number) => String(i + 1)

/** The index of the step that runs the load as entered: the first up or down, the middle one around. */
export const mainStep = (steps: number, direction: LadderDirection) =>
  direction === 'around' ? (steps - 1) / 2 : 0

/** `widths` and `room` in px; the rest go into More; a row not yet measured (0) keeps them all. */
export function resultTabsFit(widths: number[], room: number) {
  if (room <= 0) return widths.length
  let used = 0
  for (const [i, w] of widths.entries()) {
    used += w
    if (used > room) return i
  }
  return widths.length
}

/** A `say` follows the language shown now, a plain string stays as written. */
export type Status = string | { say: LinguiSay } | { prefix: string | LinguiSay }

/** The status text; `line` is the shown result's line in the units shown now, undefined without a result. */
export const statusText = (
  status: Status,
  line: string | undefined,
  t: Translator['t'],
  i18n: I18n,
) => {
  const text = (x: string | LinguiSay) => (typeof x === 'string' ? x : x(t, i18n))
  if (typeof status === 'string') return status
  if ('say' in status) return status.say(t, i18n)
  return line === undefined ? '' : text(status.prefix) + line
}

/** One short sentence per rule of the advisory registry: what holds, for the list of a result's notes. */
const ruleLines: Readonly<Record<keyof typeof advisoryText, Message>> = {
  limitExceeded: msg('The peak pressure is above a CIP limit.'),
  noCartridge: msg('No cartridge is chosen, so no CIP limit was checked.'),
  noComparableLimit: msg('The cartridge has no CIP limit this result can be compared with.'),
  rangeIncomplete: msg('Part of the pressure range could not be computed.'),
  chargeTooSmall: msg('The charge is too small for the model.'),
  resistanceNotApplied: msg('The bore resistance of the powder record is not applied.'),
  loadRatioHigh: msg('The solid fill is above the model limit.'),
  startPressureBelowResistance: msg('The start pressure has no effect.'),
  gyrationRadiusWithoutTwist: msg('The radius of gyration is ignored: the twist is 0.'),
  startPressureHeldOnce: msg('The start pressure holds the bullet once.'),
}

/** The sentence of a warning code; none for a code the registry does not hold. */
const ruleLine = (code: string, t: Translator['t']) => {
  const line = Object.entries(ruleLines).find(([id]) => id === code)?.[1]
  return line && t(line)
}

/** A limit as shown with `d` decimals: in bar the record's value while it needs no more. */
function limitNumber(pa: number, system: UnitSystem, d: number) {
  const u = system.pressure
  return u.symbol === 'bar' && d === u.decimals
    ? +fromSi('pressure', pa).toPrecision(12)
    : +u.fromSi(pa).toFixed(d)
}

/** More decimals while rounding would put a pressure on or across the limit (the API's rule in bar). */
function digitsAgainst(values: number[], limit: number, system: UnitSystem) {
  const u = system.pressure
  let d = u.decimals
  const kept = (pa: number) =>
    Math.sign(+u.fromSi(pa).toFixed(d) - limitNumber(limit, system, d)) === Math.sign(pa - limit)
  while (d < u.decimals + 5 && !values.every(kept)) d++
  return d
}

/** A plain warning message with its bar values written in the pressure unit of `system`. */
function convertBarMessage(message: string, system: UnitSystem) {
  const u = system.pressure
  return u.symbol === 'bar'
    ? message
    : message.replace(
        /(?<!\d)(\d+(?:\.\d+)?) bar\b/g,
        (_, v: string) =>
          `${formatNumber(u.fromSi(toSi('pressure', Number(v))), u.decimals)} ${u.symbol}`,
      )
}

/** A warning as the page shows it: the full text, its one sentence where the code has one, and the code of its rule. */
export type ShownWarning = { text: string; line?: string | undefined; code: string }

/** `pressure` in Pa; its source as the standard with the sheet's date and the measuring method. */
function limitExceededText(
  body: InteriorResponse,
  l: Limit,
  pressure: number,
  system: UnitSystem,
  t: Translator['t'],
  i18n: I18n,
): ShownWarning {
  const u = system.pressure
  const range = body.pressureRange
  const name = `CIP ${l.symbol}${l.variant ? ` (${l.variant})` : ''}`
  const d = digitsAgainst([range.nominalPressure, range.highPressure], pressure, system)
  const shown = {
    name,
    variant: l.variant ? ` (${l.variant})` : '',
    unit: u.symbol,
    limit: limitNumber(pressure, system, d),
    revised: l.revised ?? '',
    method: translateMessage(l.method ?? 'measuring method not stated', i18n),
    nominal: formatNumber(u.fromSi(range.nominalPressure), d),
    low: formatNumber(u.fromSi(range.lowPressure), u.decimals),
    high: formatNumber(u.fromSi(range.highPressure), d),
  }
  if (l.typed) return typedLimitExceededText(l, shown, t)
  return l.nominalExceeded
    ? {
        text: t(
          'Simulated peak pressure {nominal} {unit} (range {low} to {high} {unit}) is above {name} {limit} {unit}, source CIP ({revised}, {method}).',
          shown,
        ),
        line: t(
          'Peak pressure {nominal} {unit} is above the CIP limit{variant} of {limit} {unit}.',
          shown,
        ),
        code: 'limitExceeded',
      }
    : {
        text: t(
          'The upper end of the simulated peak pressure range, {high} {unit}, is above {name} {limit} {unit}, source CIP ({revised}, {method}); the nominal value is {nominal} {unit}.',
          shown,
        ),
        line: t(
          'The pressure range reaches {high} {unit}, above the CIP limit{variant} of {limit} {unit}.',
          shown,
        ),
        code: 'limitExceeded',
      }
}

/** The warning of a Pmax the user typed: no sheet and no method to name. */
function typedLimitExceededText(
  l: Limit,
  shown: Readonly<Record<string, string | number>>,
  t: Translator['t'],
): ShownWarning {
  return l.nominalExceeded
    ? {
        text: t(
          'Simulated peak pressure {nominal} {unit} (range {low} to {high} {unit}) is above your Pmax {limit} {unit}.',
          shown,
        ),
        line: t('Peak pressure {nominal} {unit} is above your Pmax of {limit} {unit}.', shown),
        code: 'limitExceeded',
      }
    : {
        text: t(
          'The upper end of the simulated peak pressure range, {high} {unit}, is above your Pmax {limit} {unit}; the nominal value is {nominal} {unit}.',
          shown,
        ),
        line: t(
          'The pressure range reaches {high} {unit}, above your Pmax of {limit} {unit}.',
          shown,
        ),
        code: 'limitExceeded',
      }
}

/** The limit a `limitExceeded` warning names: its sheet (a typed Pmax has none), symbol, variant and method. */
const warnedLimit = (x: Limit, w: InteriorResponse['warnings'][number]) =>
  x.exceeded &&
  (x.typed
    ? w.spec === undefined
    : x.cartridge !== undefined &&
      sheetId({ id: x.cartridge, published: x.revised ?? '' }) === w.spec) &&
  x.symbol === w.symbol &&
  x.variant === w.variant &&
  x.method === w.method

/** An exceeded limit is written again from the limit and the range; bar values of other lines are converted. */
export function shownWarnings(
  body: InteriorResponse,
  system: UnitSystem,
  t: Translator['t'],
  i18n: I18n,
): ShownWarning[] {
  return body.warnings.map((w) => {
    const l = w.code === 'limitExceeded' ? body.limits?.find((x) => warnedLimit(x, w)) : undefined
    if (l?.pressure === undefined || !l.exceeded)
      return {
        text: translateMessage(convertBarMessage(w.message, system), i18n),
        line: ruleLine(w.code, t),
        code: w.code,
      }
    return limitExceededText(body, l, l.pressure, system, t, i18n)
  })
}

/** A missing bullet record at once; other reasons only after the Trajectory result has stayed away, never during the wait. */
export const rangeCardNote = (
  ran: boolean,
  bullet: string | undefined,
  waited: boolean,
  t: Translator['t'],
) =>
  !ran
    ? ''
    : !bullet
      ? t('The range card needs a bullet record.')
      : waited
        ? t('The range card needs a Trajectory result: see the Trajectory tab.')
        : ''

/** In the page's units, with the step's label on a ladder. */
export function rangeHero(
  system: UnitSystem,
  charge: number,
  velocity: number,
  label: string | undefined,
  t: Translator['t'],
) {
  return {
    step: label === undefined ? undefined : t('Step {label}', { label }),
    charge: { value: formatQuantity('charge', system, charge), unit: system.charge.symbol },
    velocity: { value: formatQuantity('velocity', system, velocity), unit: system.velocity.symbol },
  }
}

/** Peak pressure (Pa) and muzzle velocity (m/s): 5th to 95th percentile of the sampled band, else the corner cases; `cornerOnly` so a print does not depend on sampling. */
export function resultBand(body: InteriorResponse, cornerOnly = false) {
  const { sampled, pressureRange: range } = body
  const sample = sampled?.status === 'sampled' && !cornerOnly ? sampled : undefined
  return {
    sampled: sample !== undefined,
    pressure: sample?.pressure
      ? { low: sample.pressure.p05, high: sample.pressure.p95 }
      : { low: range.lowPressure, high: range.highPressure },
    velocity: sample?.velocity && { low: sample.velocity.p05, high: sample.velocity.p95 },
  }
}

/** What the sampled band of a result says: its reach, or why the corner-case range stands in (shown instead); undefined without one. */
export function bandNotice(
  sampled: InteriorResponse['sampled'],
  t: Translator['t'],
): string | undefined {
  if (sampled === undefined) return
  if (sampled.status === 'sampled') return t('input tolerances only')
  return t(
    {
      overBudget: msg('over budget'),
      invalid: msg('no valid draw'),
      failed: msg('not finished'),
    }[sampled.status],
  )
}

/** Undefined without a sampling answer. */
export function bandLine(
  body: InteriorResponse,
  system: UnitSystem,
  t: Translator['t'],
): string | undefined {
  const notice = bandNotice(body.sampled, t)
  if (notice === undefined) return
  const { velocity } = resultBand(body)
  if (!velocity) return t('Sampled bands {notice}: corner-case range shown.', { notice })
  const v = (si: number) => formatQuantity('velocity', system, si)
  return t('Velocity {low} to {high} {unit}. 5th to 95th percentile, {notice}.', {
    low: v(velocity.low),
    high: v(velocity.high),
    unit: system.velocity.symbol,
    notice,
  })
}

/** The API's largest tolerance of the chamber volume (`packages/use-cases/src/interior-schema.ts`); a wider volume estimate is capped at it. */
export const maxVolumeFraction = 0.2
