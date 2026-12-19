/** Dynamic vivacity in 1/(MPa s) from fitted M3 parameters (`apps/docs/docs/models/interior-burn-forms.md`, "Dynamic vivacity"), interval ± `uncertaintyFactor` standard uncertainties. */

import type { I18n, MessageDescriptor } from '@lingui/core'
import { dynamicVivacity, meanDynamicVivacity, type VivacityBurn } from '@rangefoundry/ballistics'
import { type ConfidenceClass, type Powder, shotgunOnly, toSi } from '@rangefoundry/schema'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import { formatNumber } from '../i18n/number.ts'
import englishMessages from '../locales/en/lib/burn-rate.json' with { type: 'json' }
import type { PowderSummary } from './api-types.ts'
import { notMetallic } from './complete-records.ts'
import { type ManufacturerNames, productLabel } from './manufacturers.ts'
import { nth } from './nth.ts'

loadEnglish(englishMessages)

/** Dash pattern per color slot of the burn-rate charts: identity is not carried by color alone. */
export const dashes = ['', '8 4', '2 3', '12 3 3 3', '4 4', '6 2 1 2'] as const

/** Number of standard uncertainties in the vivacity interval (2). */
export const uncertaintyFactor = 2

/** A powder with a curve: its burn law in SI and the relative interval of the fitted vivacity. */
export interface FittedPowder {
  id: string
  label: string
  /** Id of the manufacturer record; empty for typed parameters. */
  manufacturer: string
  form?: string | undefined
  base?: string | undefined
  burn: VivacityBurn
  /** `uncertaintyFactor` times sigma / vivacity; absent when the record has no sigma. */
  spread?: number | undefined
}

/** Why a powder has no curve: shotgun use only, no fit, a pressure exponent other than 1, an interval reaching 0. */
type UnfitKind = 'shotgun' | 'none' | 'exponent' | 'unresolved'

export interface UnfittedPowder {
  id: string
  label: string
  /** The class of the whole record. */
  confidence?: ConfidenceClass | undefined
  kind: UnfitKind
  /** `why` in English: what a reader of the data sees where nothing translates it. */
  reason: string
  /** `reason` as a message with its numbers, for the language shown (`i18n._(why)`). */
  why: MessageDescriptor
  /** The powder's own numbers behind `kind`, for a list grouped by kind. */
  detail?: string
  /** `detail` as a message with its numbers. */
  detailWhy?: MessageDescriptor
}

const english = linguiOf('en')

/** An unfitted powder with `reason` and `detail` written from their wordings in English. */
const unfit = (
  p: Pick<UnfittedPowder, 'id' | 'label' | 'kind'>,
  why: MessageDescriptor,
  detailWhy?: MessageDescriptor,
): UnfittedPowder => ({
  ...p,
  reason: english._(why),
  why,
  ...(detailWhy && { detail: english._(detailWhy), detailWhy }),
})

interface RateInterval {
  value: number
  low?: number | undefined
  high?: number | undefined
}

const noFitReason = /*i18n*/ {
  id: 'burnRate.noFit',
  message: 'No fitted parameters: the load-table fit needs at least 10 training rows from at least 2 cartridges.',
}

/** What `classifyPowder` reads: a powder record or a list summary, with its manufacturer's name where known. */
type BurnSource = Pick<Powder, 'id' | 'manufacturer' | 'name' | 'grainForm' | 'propellantBase' | 'scope'> & {
  manufacturerName?: string
  interior?: PowderSummary['interior']
}

/** Why a powder with a fitted pressure exponent `exponent` other than 1 has no curve. */
function exponentReason(exponent: number): MessageDescriptor {
  return /*i18n*/ {
    id: 'burnRate.exponentReason',
    message:
      'Pressure exponent {exponent, decimal}, not 1: the burn rate per pressure depends on the pressure, so there is no single curve.',
    values: { exponent },
  }
}

/** Why the powder has no curve: shotgun use only, no fit, an exponent other than 1, an interval reaching 0; none when it has one. */
function unfitReason(p: BurnSource, label: string): UnfittedPowder | undefined {
  const i = p.interior
  const own = { id: p.id, label }
  if (!i && shotgunOnly(p)) return unfit({ ...own, kind: 'shotgun' }, notMetallic)
  if (!i) return unfit({ ...own, kind: 'none' }, noFitReason)
  if (i.pressureExponent !== 1)
    return unfit(
      { ...own, kind: 'exponent' },
      exponentReason(i.pressureExponent),
      /*i18n*/ {
        id: 'burnRate.exponentDetail',
        message: 'exponent {exponent, decimal}',
        values: { exponent: i.pressureExponent },
      },
    )
  const { value, standardUncertainty: sigma } = i.vivacity
  if (sigma !== undefined && uncertaintyFactor * sigma >= value) {
    const numbers = { value, factor: uncertaintyFactor, sigma }
    return unfit(
      { ...own, kind: 'unresolved' },
      /*i18n*/ {
        id: 'burnRate.unresolvedReason',
        message:
          'Fit unresolved: the interval of the fitted vivacity ({value, decimal} 1/s, plus and minus {factor} times {sigma, decimal}) reaches 0, so the powder is not placed.',
        values: numbers,
      },
      /*i18n*/ {
        id: 'burnRate.unresolvedDetail',
        message: 'vivacity {value, decimal} 1/s, plus and minus {factor} times {sigma, decimal}',
        values: numbers,
      },
    )
  }
}

/** A vivacity burn law with pressure exponent 1, SI. */
const burnLawOf = (vivacity: number, referencePressure: number, form: VivacityBurn['form']): VivacityBurn => ({
  kind: 'vivacity',
  vivacity,
  exponent: 1,
  referencePressure,
  form,
})

/** The powder's burn law, or the reason it has no curve; labeled with the name from `names`. */
export function classifyPowder(p: BurnSource, names?: ManufacturerNames): FittedPowder | UnfittedPowder {
  const label = productLabel(p, names)
  const unfitted = unfitReason(p, label)
  if (unfitted) return unfitted
  const i = p.interior as NonNullable<BurnSource['interior']>
  const { value, standardUncertainty: sigma } = i.vivacity
  const { a, m, q, z1 } = i.burnForm
  return {
    id: p.id,
    label,
    manufacturer: p.manufacturer,
    form: p.grainForm,
    base: p.propellantBase,
    // stored in bar
    burn: burnLawOf(value, toSi('pressure', i.referencePressure.value), {
      kind: 'twoStage',
      a: a.value,
      m,
      q,
      z1,
    }),
    spread: sigma === undefined ? undefined : (uncertaintyFactor * sigma) / value,
  }
}

export const isFitted = (p: FittedPowder | UnfittedPowder): p is FittedPowder => 'burn' in p

/** SI field values as the workbench sends them: no interval, no record; undefined while a value is missing. */
export function typedBurn(
  v: Partial<Record<string, number>>,
  i18n: I18n = english,
): FittedPowder | UnfittedPowder | undefined {
  const { vivacity, exponent, referencePressure, formA, formM, formQ, formZ1 } = v
  if (vivacity === undefined || exponent === undefined || referencePressure === undefined) return
  const id = 'typed'
  const label = i18n._({ id: 'burnRate.typed', message: 'Typed model parameters' })
  if (exponent !== 1) return unfit({ id, label, kind: 'exponent' }, exponentReason(exponent))
  const form = [formA, formM, formQ, formZ1]
  return {
    id,
    label,
    manufacturer: '',
    burn: burnLawOf(
      vivacity,
      referencePressure,
      form.every((x) => x !== undefined)
        ? {
            kind: 'twoStage',
            a: formA as number,
            m: formM as number,
            q: formQ as number,
            z1: formZ1 as number,
          }
        : { kind: 'constant' },
    ),
  }
}

/** 1/(Pa s) to 1/(MPa s), with the interval (above 0: `classifyPowder` sets wider fits apart). */
function withInterval(p: FittedPowder, perPa: number): RateInterval {
  const value = perPa * 1e6
  if (p.spread === undefined) return { value }
  return { value, low: value * (1 - p.spread), high: value * (1 + p.spread) }
}

/** Dynamic vivacity at burnt fraction z, 1/(MPa s). */
export const curveAt = (p: FittedPowder, z: number) => withInterval(p, dynamicVivacity(p.burn, z))

/** Order scalar: mean dynamic vivacity over burnt fraction 0.1 to 0.9, 1/(MPa s). */
export const meanRate = (p: FittedPowder) => withInterval(p, meanDynamicVivacity(p.burn))

/** Burnt fractions of the chart (0 to 1 in steps of 0.01) and of the data tables (steps of 0.1). */
export const chartBurntFractions = Array.from({ length: 101 }, (_, i) => i / 100)
export const tableBurntFractions = Array.from({ length: 11 }, (_, i) => i / 10)

export const vivacityUnit = '1/(MPa·s)'

/** What a curve is: the caption of a powder record's chart. */
export const modelCaption = /*i18n*/ {
  id: 'burnRate.modelCaption',
  message: 'Model output from fitted M3 parameters, not manufacturer data.',
}

/** What the band of a curve and the bar of a mean cover; 2 is `uncertaintyFactor`. */
export const bandNote = /*i18n*/ {
  id: 'burnRate.bandNote',
  message: 'Plus and minus 2 standard uncertainties of the fitted vivacity, a lower bound.',
}

const n2 = (v: number) => formatNumber(v, 2)

/** The order scalar with its interval, as text. */
function meanText(p: FittedPowder, i18n: I18n): string {
  const m = meanRate(p)
  const unit = vivacityUnit
  return m.low === undefined || m.high === undefined
    ? i18n._({
        id: 'burnRate.mean',
        message: '{value} {unit}',
        values: { value: n2(m.value), unit },
      })
    : i18n._({
        id: 'burnRate.meanInterval',
        message: '{value} ({low} to {high}) {unit}',
        values: { value: n2(m.value), low: n2(m.low), high: n2(m.high), unit },
      })
}

/** Text alternative of one powder's curve: start, peak, end and the mean, in the language of `i18n`. */
export function describeCurve(p: FittedPowder, i18n: I18n): string {
  const values = chartBurntFractions.map((z) => curveAt(p, z).value)
  const peak = values.indexOf(Math.max(...values))
  return i18n._({
    id: 'burnRate.curve',
    message:
      'Dynamic vivacity of {label} over burnt fraction 0 to 1: {start} {unit} at z 0, highest {top} at z {z}, {end} at z 1. Mean over z 0.1 to 0.9: {mean}.',
    values: {
      label: p.label,
      start: n2(nth(values, 0)),
      unit: vivacityUnit,
      top: n2(values[peak] ?? Number.NaN),
      z: formatNumber(chartBurntFractions[peak] ?? Number.NaN, 2),
      end: n2(values.at(-1) ?? 0),
      mean: meanText(p, i18n),
    },
  })
}

/** The sentence of each group of powders without a curve. */
export const unfitTitles: Record<UnfitKind, MessageDescriptor> = {
  shotgun: /*i18n*/ {
    id: 'burnRate.unfit.shotgun',
    message: 'Shotgun powders: the maker states shotgun use only, and the app computes metallic cartridges.',
  },
  none: noFitReason,
  exponent: /*i18n*/ {
    id: 'burnRate.unfit.exponent',
    message:
      'Pressure exponent other than 1: the burn rate per pressure depends on the pressure, so there is no single curve.',
  },
  unresolved: /*i18n*/ {
    id: 'burnRate.unfit.unresolved',
    message:
      'Fit unresolved: the interval of the fitted vivacity (plus and minus {factor} standard uncertainties) reaches 0, so the powder is not placed.',
    values: { factor: uncertaintyFactor },
  },
}

/** Powders without a curve in groups by kind, in the order of `unfitTitles`; empty groups left out. */
export function unfittedGroups(powders: readonly UnfittedPowder[]) {
  return (Object.keys(unfitTitles) as UnfitKind[])
    .map((kind) => ({ kind, powders: powders.filter((p) => p.kind === kind) }))
    .filter((g) => g.powders.length > 0)
}

/** A row of the powder list: the summary, the order scalar and the burn-rate order among all fitted powders. */
export interface PowderRow {
  id: string
  /** `user`: a powder of the browser, a Mine row; a data set's id: a row of that set. */
  origin?: string | undefined
  /** Id of the manufacturer record. */
  manufacturer: string
  manufacturerName: string
  /** Other names of the manufacturer, searched by the list. */
  manufacturerAliases?: string[]
  name: string
  grainForm?: string | undefined
  propellantBase?: string | undefined
  /** The uses the maker states. */
  scope?: string[] | undefined
  /** The class of the whole record. */
  confidence?: ConfidenceClass | undefined
  /** Mean dynamic vivacity with its interval, 1/(MPa s); absent without a curve. */
  meanVivacity?: number | undefined
  low?: number | undefined
  high?: number | undefined
  /** 1 for the fastest fitted powder; kept when a filter hides others. */
  burnRateOrder?: number
  /** The powder has the burn values of an interior model (`complete-records.ts`), with or without a curve. */
  modelled?: true
  /** Load-table rows and cartridges the model was fitted to, and the day its fitted sources were read. */
  trainingRows?: number | undefined
  trainingCartridges?: number | undefined
  retrieved?: string | undefined
}

/** The list rows of `summaries` in their order, each fitted powder with its global order. */
export function orderPowders(
  summaries: readonly (PowderSummary & {
    manufacturerName: string
    manufacturerAliases?: string[]
    origin?: string | undefined
  })[],
): PowderRow[] {
  const rows = summaries.map((s): PowderRow => {
    const p = classifyPowder(s)
    const row: PowderRow = {
      id: s.id,
      ...(s.origin && { origin: s.origin }),
      manufacturer: s.manufacturer,
      manufacturerName: s.manufacturerName,
      ...(s.manufacturerAliases && { manufacturerAliases: s.manufacturerAliases }),
      name: s.name,
      grainForm: s.grainForm,
      propellantBase: s.propellantBase,
      ...(s.scope && { scope: s.scope }),
      ...(s.confidence && { confidence: s.confidence }),
      ...(s.interior && { modelled: true as const }),
      ...(s.interior?.trainingRows !== undefined && {
        trainingRows: s.interior.trainingRows,
        trainingCartridges: s.interior.trainingCartridges,
        retrieved: s.interior.retrieved,
      }),
    }
    if (!isFitted(p)) return row
    const m = meanRate(p)
    // 3 decimals: the list shows 2, and the page carries the numbers as text
    const r3 = (x: number | undefined) => (x === undefined ? undefined : Number(x.toFixed(3)))
    return { ...row, meanVivacity: r3(m.value), low: r3(m.low), high: r3(m.high) }
  })
  return rankByRate(rows)
}

/** Sets `burnRateOrder` in place on the rows with a mean rate, 1 the fastest; the rows keep their places. */
export function rankByRate<T extends PowderRow>(rows: T[]): T[] {
  const placed = rows.filter((r) => r.meanVivacity !== undefined)
  placed.sort((a, b) => (b.meanVivacity ?? 0) - (a.meanVivacity ?? 0))
  for (const [i, r] of placed.entries()) r.burnRateOrder = i + 1
  return rows
}

/** 1 is the fastest; nearest first, undefined for a powder without an order. */
export function neighbours(rows: readonly PowderRow[], id: string, n = 5) {
  const placed = rows
    .filter((r) => r.burnRateOrder !== undefined)
    .sort((a, b) => (a.burnRateOrder ?? 0) - (b.burnRateOrder ?? 0))
  const at = placed.findIndex((r) => r.id === id)
  if (at < 0) return
  return {
    order: at + 1,
    total: placed.length,
    faster: placed.slice(Math.max(0, at - n), at).reverse(),
    slower: placed.slice(at + 1, at + 1 + n),
  }
}

/** The plus-minus windows of "powders like this one", percent of the chosen powder's mean vivacity. */
export const vivacityWindows = [5, 10, 20] as const

/** The window without a `within` in the URL. */
export const defaultWindow = 10

/** The window of the URL's `within`; any other text is the default. */
export const windowPercent = (within: string | undefined) =>
  vivacityWindows.find((w) => String(w) === within) ?? defaultWindow

/** The row `id` and a test for the rows whose mean vivacity lies within plus or minus `percent` of its, bounds included; undefined for a row without a mean. */
export function vivacityWindow<T extends PowderRow>(rows: readonly T[], id: string, percent: number) {
  const like = rows.find((r) => r.id === id && r.meanVivacity !== undefined)
  if (like?.meanVivacity === undefined) return
  const low = like.meanVivacity * (1 - percent / 100)
  const high = like.meanVivacity * (1 + percent / 100)
  return {
    like,
    has: (r: PowderRow) =>
      r.meanVivacity !== undefined && r.meanVivacity * near >= low && r.meanVivacity <= high * near,
  }
}

/** Powders in the overlay at once. */
export const maxOverlay = 6

/** A powder of the overlay and its color slot. */
export type OverlayPick = { id: string; slot: number }

/** The overlay of the URL's `?add=`: its ids in order, deduplicated, at most `max`, color slots by place. */
export function overlayFrom(search: string, max: number): OverlayPick[] {
  const add = (new URLSearchParams(search).get('add') ?? '').split(',').filter(Boolean)
  return [...new Set(add)].slice(0, max).map((id, slot) => ({ id, slot }))
}

/** URL of `/powders/burn-rates` with `?add=` set to the comma-separated ids, no query for none. */
export const overlayHref = (ids: readonly string[]) =>
  `/powders/burn-rates${ids.length > 0 ? `?add=${ids.join(',')}` : ''}`

/** A log scale of burn rates, 1/(MPa s), its ends on the 1, 2, 5 steps. */
export type RateDomain = [number, number]

const steps = [1, 2, 5]
const near = 1 + 1e-9

/** The 1, 2, 5 step at or below `v` (`dir` -1) or at or above it (`dir` 1). */
function step(v: number, dir: -1 | 1): number {
  const e = 10 ** Math.floor(Math.log10(v))
  const at = steps.map((s) => s * e)
  return dir < 0 ? (at.findLast((s) => s <= v * near) ?? e) : (at.find((s) => s * near >= v) ?? 10 * e)
}

/** The scale over the lows and highs (else the means) of the fitted rows. */
export function rateDomain(rows: readonly PowderRow[]): RateDomain {
  const values = rows
    .flatMap((r) => [r.low ?? r.meanVivacity, r.high ?? r.meanVivacity])
    .filter((v): v is number => v !== undefined && v > 0 && Number.isFinite(v))
  if (values.length === 0) return [1, 10]
  const lo = step(Math.min(...values), -1)
  const hi = step(Math.max(...values), 1)
  return [lo, hi > lo ? hi : step(lo * 1.5, 1)]
}

/** The ticks of the scale: every 1, 2, 5 step from end to end. */
export function rateTicks([lo, hi]: RateDomain): number[] {
  const ticks: number[] = []
  for (let e = 10 ** Math.floor(Math.log10(lo)); e <= hi * near; e *= 10)
    for (const s of steps) {
      const t = Number((s * e).toPrecision(3))
      if (t * near >= lo && t <= hi * near) ticks.push(t)
    }
  return ticks
}

/** Where `v` sits on the scale, 0 to 1; values outside it at its ends. */
export function rateAt([lo, hi]: RateDomain, v: number): number {
  const f = (Math.log(Math.max(v, Number.MIN_VALUE)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))
  return Math.min(1, Math.max(0, f))
}
