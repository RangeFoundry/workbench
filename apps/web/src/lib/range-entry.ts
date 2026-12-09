import type { I18n } from '@lingui/core'
import type { Load, SessionRecord, UserRecord } from '@rangefoundry/schema'
import { fromSi, toSi } from '@rangefoundry/schema'
import { linguiOf } from '../i18n/lingui.ts'
import { parseNumber, untranslated } from '../i18n/number.ts'
import { msg, type Translator } from '../i18n/translate.ts'
import { ambiguousMessage } from './ambiguous-number.ts'
import { fixedFieldText, type Unit, type UnitSystem, withUnit } from './units.ts'

type SessionString = SessionRecord['data']['strings'][number]
type Conditions = NonNullable<SessionString['conditions']>

/** Largest velocity the range page accepts, m/s: a typo such as an extra digit is refused. */
const maxVelocity = 3000

/** The references of a load the range page names, by the API kind of their records. */
export type ComponentKind = 'cartridges' | 'bullets' | 'powders' | 'primers' | 'manufacturers'

/** The record references of `load` to name, by kind; a described bullet or powder names its manufacturer. */
export function componentRefs(load: Load): [ComponentKind, string][] {
  const { bullet, powder } = load
  const refs: [ComponentKind, string | undefined][] = [
    ['cartridges', load.cartridge],
    ['bullets', typeof bullet === 'string' ? bullet : undefined],
    ['powders', typeof powder === 'string' ? powder : undefined],
    ['primers', load.primer?.record],
    ['manufacturers', typeof bullet === 'object' ? bullet.manufacturer : undefined],
    ['manufacturers', typeof powder === 'object' ? powder.manufacturer : undefined],
  ]
  return refs.flatMap(([kind, ref]) => (ref ? [[kind, ref] as [ComponentKind, string]] : []))
}

/** A reference without a known name is left out. */
export function loadSummary(
  load: Load,
  nameOf: (kind: ComponentKind, ref: string) => string | undefined,
  system: UnitSystem,
  t: Translator['t'],
): string[] {
  const named = (kind: ComponentKind, ref: string | undefined) => (ref ? nameOf(kind, ref) : undefined)
  const made = (manufacturer: string, product: string) =>
    [named('manufacturers', manufacturer), product].filter(Boolean).join(' ')
  const { bullet: b, powder: p, seating } = load
  const bullet =
    typeof b === 'object'
      ? made(b.manufacturer, `${b.model} ${withUnit('mass', system, toSi('mass', b.bulletMass.value))}`)
      : named('bullets', b)
  const powder = typeof p === 'object' ? made(p.manufacturer, p.name) : named('powders', p)
  const charge = load.charge && withUnit('charge', system, toSi('mass', load.charge.value))
  const seated = seating && withUnit('length', system, toSi('length', seating.value.value))
  const length =
    seated &&
    (seating?.by === 'overallLength' ? t('COAL {coal}', { coal: seated }) : t('CBTO {cbto}', { cbto: seated }))
  const lines = [
    [named('cartridges', load.cartridge), bullet],
    [[powder, charge].filter(Boolean).join(' '), named('primers', load.primer?.record), length],
  ]
  return lines.map((parts) => parts.filter(Boolean).join(', ')).filter(Boolean)
}

/** Either decimal mark ({@link parseNumber}). */
export function parseVelocity(
  text: string,
  toSi: (x: number) => number,
  t: Translator['t'] = untranslated(),
  i18n: I18n = linguiOf('en'),
): { velocity: number } | { error: string } {
  const p = parseNumber(text)
  if (p.kind === 'ambiguous') return { error: ambiguousMessage(p, i18n) }
  if (p.kind !== 'number' || p.value <= 0) return { error: t('Enter the velocity as a number above zero.') }
  const si = toSi(p.value)
  return si > maxVelocity ? { error: t('That is too fast for a velocity.') } : { velocity: si }
}

/** Rounds typed as text: a whole number of 1 or more in the language shown ({@link parseNumber}), else undefined. */
export function typedRounds(text: string) {
  const p = parseNumber(text, { min: 1, integer: true })
  return p.kind === 'number' && Number.isInteger(p.value) && p.value >= 1 ? p.value : undefined
}

/** Adds what another tab stored since opening; a reference removed here stays removed. */
export const mergeSessionRefs = (stored: readonly string[], opened: readonly string[], current: readonly string[]) => [
  ...current,
  ...stored.filter((r) => !opened.includes(r) && !current.includes(r)),
]

/** The same record when the stored copy gained none. */
export function withStoredSessions(
  record: UserRecord,
  stored: UserRecord | undefined,
  opened: readonly string[],
): UserRecord {
  if (record.kind !== 'load') return record
  const refs = stored?.kind === 'load' && Array.isArray(stored.data.sessions) ? stored.data.sessions : []
  const own = record.data.sessions ?? []
  const merged = mergeSessionRefs(refs, opened, own)
  if (merged.length === own.length) return record
  // the snapshots of the sessions added go with them
  const snapshots = (stored?.kind === 'load' ? (stored.data.snapshots ?? []) : []).filter(
    (x) => merged.includes(x.session) && !own.includes(x.session),
  )
  return {
    ...record,
    data: {
      ...record.data,
      sessions: merged,
      ...(snapshots.length > 0 && { snapshots: [...(record.data.snapshots ?? []), ...snapshots] }),
    },
  }
}

/** The weather fields as typed, in the units shown. */
export interface WeatherText {
  temperature: string
  pressure: string
  wind: string
}

/** Empty fields are left out; the first bad field gives its reason. */
export function parseWeather(
  text: WeatherText,
  units: { temperature: Unit; airPressure: Unit; windSpeed: Unit },
  t: Translator['t'] = untranslated(),
  i18n: I18n = linguiOf('en'),
): { conditions: Conditions } | { error: string } {
  const conditions: Conditions = {}
  let ambiguous: string | undefined
  const read = (typed: string, name: string, valid: (x: number) => boolean) => {
    const p = parseNumber(typed)
    if (p.kind === 'empty') return
    if (p.kind === 'ambiguous') ambiguous ??= ambiguousMessage(p, i18n)
    return p.kind === 'number' && valid(p.value) ? p.value : name
  }
  const temperature = read(text.temperature, 'temperature', () => true)
  const pressure = read(text.pressure, 'pressure', (x) => x > 0)
  const wind = read(text.wind, 'wind', (x) => x >= 0)
  if (ambiguous) return { error: ambiguous }
  for (const [x, refusal] of [
    [temperature, msg('Enter the temperature as a number.')],
    [pressure, msg('Enter the air pressure as a number.')],
    [wind, msg('Enter the wind speed as a number.')],
  ] as const)
    if (typeof x === 'string') return { error: t(refusal) }
  if (typeof temperature === 'number')
    conditions.airTemperature = {
      value: fromSi('temperature', units.temperature.toSi(temperature)),
    }
  if (typeof pressure === 'number')
    conditions.stationPressure = { value: fromSi('pressure', units.airPressure.toSi(pressure)) }
  if (typeof wind === 'number') conditions.windSpeed = { value: fromSi('velocity', units.windSpeed.toSi(wind)) }
  return { conditions }
}

/** Stored conditions as the weather fields' text, in the units shown. */
export function weatherText(c: Conditions | undefined, system: UnitSystem): WeatherText {
  const at = (q: 'temperature' | 'airPressure' | 'windSpeed', si: number | undefined) =>
    si === undefined ? '' : fixedFieldText(q, system, si)
  return {
    temperature: at('temperature', c?.airTemperature && toSi('temperature', c.airTemperature.value)),
    pressure: at('airPressure', c?.stationPressure && toSi('pressure', c.stationPressure.value)),
    wind: at('windSpeed', c?.windSpeed && toSi('velocity', c.windSpeed.value)),
  }
}

/** The weather of a string as one line in the units shown, `''` without any. */
export function conditionsText(c: Conditions | undefined, system: UnitSystem, t: Translator['t'] = untranslated()) {
  return [
    c?.airTemperature &&
      t('air {value}', {
        value: withUnit('temperature', system, toSi('temperature', c.airTemperature.value)),
      }),
    c?.stationPressure && `${withUnit('airPressure', system, toSi('pressure', c.stationPressure.value))}`,
    c?.windSpeed &&
      t('wind {value}', {
        value: withUnit('windSpeed', system, toSi('velocity', c.windSpeed.value)),
      }),
  ]
    .filter((x) => x)
    .join(', ')
}
