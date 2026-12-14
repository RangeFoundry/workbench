import type { I18n } from '@lingui/core'
import { boreArea, cylinderGapDischarge } from '@rangefoundry/ballistics'
import { toSi } from '@rangefoundry/schema'
import type { Translator } from '../i18n/translate.ts'
import { dayText } from '../lib/dates.ts'
import { type FieldSpec, siValues, specText } from '../lib/field-spec.ts'
import type { Cylinder } from '../lib/firearm.ts'
import type { interiorFields } from '../lib/interior-input.ts'
import { loadFitMark, recordMark } from '../lib/powder-record.ts'
import type { SpecKey } from '../lib/record-specs.ts'
import { formatQuantity, type UnitSystem } from '../lib/units.ts'
import { type DefaultKey, defaultSource } from '../lib/workbench-defaults.ts'
import type { useLoad } from './workbench-context.ts'
import { isPreviewKey, type Outcome } from './workbench-outcome.ts'
import { refusalOf } from './workbench-readouts.tsx'

export type LoadValues = ReturnType<typeof useLoad>
type InteriorSpec = (typeof interiorFields)[number]

/** What an empty field stands for: its record or rule value, else "not set". */
export function fieldPlaceholder(
  key: string,
  quantity: InteriorSpec['quantity'],
  fromRecord: number | undefined,
  boreDiameter: number | undefined,
  bore: {
    cartridgeBoreArea: LoadValues['cartridgeBoreArea']
    grooveDiameter: LoadValues['grooveDiameter']
  },
  t: Translator['t'],
) {
  if (key === 'boreArea' && boreDiameter)
    return (s: UnitSystem) =>
      formatQuantity(
        'area',
        s,
        boreArea({
          area: bore.cartridgeBoreArea,
          boreDiameter: boreDiameter ?? 0,
          grooveDiameter: bore.grooveDiameter,
        }),
      )
  if (key === 'sebert') return t('not set')
  if (key.startsWith('form')) return t('constant')
  if (fromRecord !== undefined) return (s: UnitSystem) => formatQuantity(quantity, s, fromRecord)
  return t('not set')
}

/** The note of a field that holds a Settings or cited default. */
function defaultMark(key: string, defaults: LoadValues['defaults'], t: Translator['t']) {
  return t('Default: {source}.', { source: defaultSource(key as DefaultKey, defaults, t) })
}

/** A value of a field with its unit, as a mark or an action text names it. */
export const valueWithUnit = (quantity: FieldSpec['quantity'], s: UnitSystem, si: number) =>
  [formatQuantity(quantity, s, si), s[quantity].symbol].filter(Boolean).join(' ')

/** The restore action of a field changed over its record's value or its default: that value comes back. */
export function changeAction(
  spec: Pick<FieldSpec, 'key' | 'label' | 'quantity'>,
  from: number | undefined,
  resetKeys: LoadValues['resetKeys'],
  t: Translator['t'],
  i18n: I18n,
  toDefault = false,
) {
  if (from === undefined) return
  return {
    kind: 'restore' as const,
    text: (s: UnitSystem) => {
      const fill = {
        label: specText(spec.label, i18n),
        value: valueWithUnit(spec.quantity, s, from),
      }
      return toDefault
        ? t('Reset {label} to the default {value}', fill)
        : t('Reset {label} to the record value {value}', fill)
    },
    onClick: () => resetKeys([spec.key]),
  }
}

type LoadFieldMarkArgs = {
  key: string
  spec: InteriorSpec
  fields: LoadValues['fields']
  defaulted: LoadValues['defaulted']
  defaults: LoadValues['defaults']
  given: ReturnType<LoadValues['defaultOf']>
  fromRecord: number | undefined
  powder: LoadValues['powder']
  powderDesign: LoadValues['powderDesign']
  origin: LoadValues['origin']
  /** The record's value or the default where the user changed it. */
  changed: number | undefined
  /** `changed` is a default, not a record's value. */
  toDefault: boolean
  i18n: I18n
}

/** The mark of a field in the units it shows: where its value comes from. */
export function loadFieldMark(
  s: UnitSystem,
  {
    key,
    spec,
    fields,
    defaulted,
    defaults,
    given,
    fromRecord,
    powder,
    powderDesign,
    origin,
    changed,
    toDefault,
    i18n,
  }: LoadFieldMarkArgs,
  t: Translator['t'],
) {
  // a default that follows the load (`input-defaults.ts`) says where its value comes from now
  if (given?.fromFirearm)
    return given.record === undefined
      ? t('From {source}.', { source: given.source })
      : t('From {source}. The cartridge record gives {value}.', {
          source: given.source,
          value: valueWithUnit(spec.quantity, s, given.record),
        })
  if (given) return t('Default: {source}.', { source: given.source })
  if (defaulted.has(key)) return defaultMark(key, defaults, t)
  if (fromRecord !== undefined)
    return fields[key]?.si === undefined
      ? t("From the powder record's bore-resistance law. A typed value replaces it.")
      : t('Typed. The powder record gives {value} {unit}.', {
          value: formatQuantity(spec.quantity, s, fromRecord),
          unit: s[spec.quantity].symbol,
        })
  return (
    (powder &&
      origin &&
      recordMark(
        powder,
        origin,
        key,
        fields[key]?.si,
        (si) => valueWithUnit(spec.quantity, s, si),
        powderDesign ? 'user design' : 'record',
        i18n,
        loadFitMark(powderDesign, origin, siValues(fields), s, dayText, i18n),
      )) ||
    (changed === undefined
      ? undefined
      : toDefault
        ? t('Changed from the default {value}.', {
            value: valueWithUnit(spec.quantity, s, changed),
          })
        : t('Changed from the record value {value}.', {
            value: valueWithUnit(spec.quantity, s, changed),
          }))
  )
}

/** The shown run's peak pressure travel, m, where its cylinder gap leak opened before it: the peak holds the gap's relief. */
export function gapReliefPeak(outcome: Outcome | undefined) {
  if (outcome?.kind !== 'ok' || !outcome.printed.gapLeak) return
  const opens = outcome.load.leakage?.area[0]?.travel
  const peak = outcome.body.result.maxPressureTravel
  return opens !== undefined && opens < peak ? peak : undefined
}

/** The leak area at a revolver: the firearm's cylinder gap leaks from where the bullet leaves the cylinder, a typed constant area from travel 0 instead. */
export function leakAreaMark(
  s: UnitSystem,
  o: {
    typed: boolean
    gun: { revolver: boolean; cylinder?: Cylinder | undefined } | undefined
    seated: LoadValues['seated']
    /** The Travel to the muzzle field, m. */
    travel: number | undefined
    /** The shown run's peak pressure travel, m, when its gap leak opened before it. */
    reliefPeak: number | undefined
  },
  t: Translator['t'],
) {
  const { typed, gun, seated, travel, reliefPeak } = o
  if (!gun?.revolver) return
  const gap = gun.cylinder?.gap
  if (typed)
    return gap
      ? t(
          'A constant leak area leaks from the start of travel, before the bullet leaves the cylinder, and replaces the cylinder gap of the firearm: the simulated pressure can come out too low. Empty the field to take the cylinder gap of the firearm.',
        )
      : t(
          'A constant leak area leaks from the start of travel, before the bullet leaves the cylinder: the simulated pressure can come out too low. Enter the cylinder gap in the firearm and empty this field to leak from where the bullet leaves the cylinder.',
        )
  if (!gap) return
  const c = seated.cylinder
  if (!c)
    return t(
      'The cylinder gap of the firearm leaks only with a bullet seated in the Cartridge card; without one, no leak.',
    )
  const gapText = valueWithUnit('length', s, c.gap)
  // as `cylinderGapLeakage`: no leak unless the base crosses the whole gap before the muzzle
  if (travel !== undefined && !(c.exit + c.gap < travel))
    return t(
      'The bullet base does not cross the cylinder gap of the firearm {gap} before the muzzle at this travel: no leak.',
      { gap: gapText },
    )
  const leak = t(
    'From the cylinder gap of the firearm {gap}: pi × bore diameter × gap, opening as the bullet base leaves the cylinder at {exit} of travel, discharge coefficient {cd}.',
    { gap: gapText, exit: valueWithUnit('length', s, c.exit), cd: cylinderGapDischarge },
  )
  if (reliefPeak === undefined) return leak
  const relief = t(
    'The gap opened before the simulated peak pressure at {peak} of travel, so the peak includes its relief. The cylinder face is taken at the larger of cartridge L6 and the COAL: a longer cylinder opens the gap later and keeps the peak higher.',
    { peak: valueWithUnit('length', s, reliefPeak) },
  )
  return `${leak} ${relief}`
}

/** The flag of a field that holds the seated bullet's value. */
export function seatingFlag(
  key: string,
  seated: LoadValues['seated'],
  previewed: LoadValues['previewed'],
  fields: LoadValues['fields'],
  sources: LoadValues['seatedSources'],
  t: Translator['t'],
) {
  if (!isPreviewKey(key) || seated[key] === undefined || previewed[key] === undefined) return
  if (fields[key]?.si !== previewed[key]) return
  return {
    kind: 'seating' as const,
    text: t('{source} A typed value replaces it; an emptied field follows it again.', {
      source: sources[key] ?? t('Approximate, from the seated bullet in the Cartridge card.'),
    }),
  }
}

/** The action of a field that holds another value than the seated bullet's: use it again. */
export function seatingAction(
  key: string,
  spec: InteriorSpec,
  seated: LoadValues['seated'],
  previewed: LoadValues['previewed'],
  fields: LoadValues['fields'],
  resetKeys: LoadValues['resetKeys'],
  t: Translator['t'],
  i18n: I18n,
) {
  if (!isPreviewKey(key) || seated[key] === undefined || fields[key]?.si === previewed[key]) return
  return {
    kind: 'restore' as const,
    text: (s: UnitSystem) =>
      t('Use seating: {label} {value} {unit} from the seated bullet, and follow it again', {
        label: specText(spec.label, i18n),
        value: formatQuantity(spec.quantity, s, seated[key] as number),
        unit: s[spec.quantity].symbol,
      }),
    onClick: () => resetKeys([key]),
  }
}

/** The sentence of a run the model refused, at the field it names; an edit since (`changed`) leaves it to the next run. */
export function refusedAt(outcome: Outcome | undefined, changed: boolean, key: string, t: Translator['t'], i18n: I18n) {
  const refused = changed ? undefined : refusalOf(outcome, t, i18n)
  return refused?.field === key ? refused.line : undefined
}

/** The case length's mark while it holds the chosen brass's trim length, with the sheet's L3. */
export function brassMark(key: SpecKey, brass: LoadValues['caseLengthBrass'], s: UnitSystem, t: Translator['t']) {
  if (key !== 'caseLength' || !brass) return
  return brass.cip === undefined
    ? t('Trim length of your brass group {name}.', { name: brass.name })
    : t('Trim length of your brass group {name}. The CIP L3 is {value}.', {
        name: brass.name,
        value: valueWithUnit('length', s, toSi('length', brass.cip)),
      })
}

/** The mark of a value a name-only bullet record lacks and nobody typed: a field to type. */
export const missingValueMark = (
  record: { nameOnly?: true | undefined } | undefined,
  empty: boolean,
  t: Translator['t'],
) =>
  record?.nameOnly === true && empty ? t('Not in this record, which only names the bullet: type the value.') : undefined
