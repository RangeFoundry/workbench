import type { I18n } from '@lingui/core'
import type { Powder, UserPowderFit } from '@rangefoundry/schema'
import { linguiOf, loadEnglish, ungrouped } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/powder-record.json' with { type: 'json' }
import { localDay } from './dates.ts'
import { interiorQuantities } from './interior-quantities.ts'
import type { StoredPowderConfidence } from './powder-confidence-text.ts'
import { fixedFieldText, type UnitSystem } from './units.ts'

loadEnglish(englishMessages)

/** Fill, field marks, fit summary and the fit's bore resistance. */

/** A field value still equal to the record value `from`, within 1e-9 relative. */
const matchesRecordValue = (from: number, si: number | undefined) =>
  si !== undefined && Math.abs(si - from) <= 1e-9 * Math.abs(from)

/** Keys of the fields still holding the value a record filled (`origin`), not edited since. */
export const unchangedFromRecord = (
  origin: Record<string, number>,
  values: Record<string, number | undefined>,
) =>
  Object.entries(origin)
    .filter(([k, from]) => matchesRecordValue(from, values[k]))
    .map(([k]) => k)

type FittedKey = NonNullable<Powder['interior']>['fitted'][number]

/** The record's names of the fitted fields, by workbench field key. */
const fittedKey: Record<string, FittedKey> = {
  vivacity: 'vivacity',
  propellantEnergy: 'energy',
  formA: 'form.a',
}

/** A value typed as shown is no move, since `shown` writes at display precision. */
const handTuned = (
  p: Powder,
  origin: Record<string, number>,
  values: Record<string, number | undefined>,
  shown: (key: string, si: number) => string,
) =>
  Object.entries(fittedKey).some(([key, name]) => {
    const from = origin[key]
    const si = values[key]
    return (
      p.interior?.fitted.includes(name) &&
      from !== undefined &&
      (si === undefined || shown(key, si) !== shown(key, from))
    )
  })

/** Hand-tuned once a fitted value moved. */
export const fitMark = (
  strings: number,
  date: string,
  tuned: boolean,
  day: (iso: string) => string,
  i18n: I18n = linguiOf('en'),
) =>
  tuned
    ? i18n._({ id: 'powderRecord.handTuned', message: 'simulation parameters, hand-tuned' })
    : i18n._(
        'powderRecord.fittedStrings',
        { count: strings, date: day(localDay(new Date(date))) },
        {
          message:
            '{count, plural, one {simulation parameters fitted to # string, {date}} other {simulation parameters fitted to # strings, {date}}}',
          formats: ungrouped,
        },
      )

/** Whether any fitted parameter of `design` moved from its saved fit value `origin` at display precision in `s`. */
function isFitHandTuned(
  design: { powder: Powder; fit?: UserPowderFit | undefined } | undefined,
  origin: Record<string, number> | undefined,
  values: Record<string, number | undefined>,
  s: UnitSystem,
) {
  if (!design?.fit || !origin) return false
  const shown = (key: string, si: number) => {
    const quantity = Object.hasOwn(interiorQuantities, key)
      ? interiorQuantities[key as keyof typeof interiorQuantities]
      : undefined
    return quantity ? fixedFieldText(quantity, s, si) : `${si}`
  }
  return handTuned(design.powder, origin, values, shown)
}

/** The active saved fit's pressure confidence label when `design` has a fit with `origin` values and no fitted parameter was hand-tuned; undefined otherwise. */
export function activeFitConfidence(
  design: { powder: Powder; fit?: UserPowderFit | undefined } | undefined,
  origin: Record<string, number> | undefined,
  values: Record<string, number | undefined>,
  s: UnitSystem,
): StoredPowderConfidence | undefined {
  if (!design?.fit || !origin || isFitHandTuned(design, origin, values, s)) return
  return {
    label: design.fit.confidence,
    modelError: design.fit.pressureModelError,
  }
}

/** `origin`: the record values the fit filled, `values`: the SI field values, compared as the fields write them in `s`; undefined for a powder not saved from a fit. */
export function loadFitMark(
  design: { powder: Powder; fit?: UserPowderFit | undefined } | undefined,
  origin: Record<string, number> | undefined,
  values: Record<string, number | undefined>,
  s: UnitSystem,
  day: (iso: string) => string,
  i18n: I18n = linguiOf('en'),
) {
  if (!design?.fit || !origin) return
  return fitMark(
    design.fit.input.length,
    design.fit.date,
    isFitHandTuned(design, origin, values, s),
    day,
    i18n,
  )
}

/** Undefined for a field the record does not fill. */
export function recordMark(
  p: Powder,
  origin: Record<string, number>,
  key: string,
  si: number | undefined,
  shown: (si: number) => string,
  /** Where the values come from. */
  source: 'record' | 'user design',
  i18n: I18n = linguiOf('en'),
  /** The mark of a powder saved from a fit (`fitMark`), which its fitted fields carry. */
  fit?: string | undefined,
) {
  const from = origin[key]
  if (from === undefined) return
  const fitted = p.interior?.fitted.some((k) => k === fittedKey[key])
  if (fitted && fit)
    return i18n._({
      id: 'powderRecord.fromDesignMark',
      message: 'From the user design: {mark}.',
      values: { mark: fit },
    })
  if (matchesRecordValue(from, si)) {
    if (source === 'record')
      return fitted
        ? i18n._({ id: 'powderRecord.fromRecordFitted', message: 'From the record (fitted).' })
        : i18n._({
            id: 'powderRecord.fromRecordInput',
            message: 'From the record (input of the fit).',
          })
    return fitted
      ? i18n._({ id: 'powderRecord.fromDesignFitted', message: 'From the user design (fitted).' })
      : i18n._({
          id: 'powderRecord.fromDesignInput',
          message: 'From the user design (input of the fit).',
        })
  }
  const value = shown(from)
  return source === 'record'
    ? i18n._({
        id: 'powderRecord.changedFromRecord',
        message: 'Changed from the record value {value}.',
        values: { value },
      })
    : i18n._({
        id: 'powderRecord.changedFromDesign',
        message: 'Changed from the user design value {value}.',
        values: { value },
      })
}

/** Fitted energy over impetus / (gamma - 1) at the mean composition, a plausibility check; undefined without thermochemistry or a fit. */
export function fittedEnergyRatio(p: Powder) {
  const t = p.thermochemistry
  if (!t || !p.interior || !(t.gamma.value > 1)) return
  return p.interior.energy.value / (t.impetus.value / (t.gamma.value - 1))
}

/** One load table of a record's fit: title, training rows and cartridges. */
interface FitTable {
  title: string
  trainingRows?: number
  trainingCartridges?: number
}

/** The fitted sources of a record with their training rows. */
export function fitTables(p: Powder): FitTable[] {
  return (p.provenance?.sources ?? [])
    .filter(
      (s) =>
        (s.kind ?? p.provenance?.kind) === 'fitted' && (!s.fields || s.fields.includes('interior')),
    )
    .map((s, _, all) => {
      const rows = /^(\d+) training rows/.exec(s.note ?? '')?.[1]
      // one table: the record's own count of the fit's rows and cartridges
      const own = all.length === 1 ? p.interior : undefined
      return {
        title: s.title ?? '',
        ...(rows
          ? { trainingRows: Number(rows) }
          : own?.trainingRows !== undefined && { trainingRows: own.trainingRows }),
        ...(own?.trainingCartridges !== undefined && {
          trainingCartridges: own.trainingCartridges,
        }),
      }
    })
}
