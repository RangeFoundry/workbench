import type { I18n } from '@lingui/core'
import type { Load, SessionRecord, UserRecord } from '@rangefoundry/schema'
import { chronoSession, fromSi, toSi, userRecord } from '@rangefoundry/schema'
import { linguiOf } from '../i18n/lingui.ts'
import { parseNumber, untranslated } from '../i18n/number.ts'
import { msg, type Translator } from '../i18n/translate.ts'
import { ambiguousMessage } from './ambiguous-number.ts'
import { stringStats } from './string-stats.ts'
import { fixedFieldText, type Unit, type UnitSystem, withUnit } from './units.ts'
import { WordedError } from './worded-error.ts'

type SessionString = SessionRecord['data']['strings'][number]
type Conditions = NonNullable<SessionString['conditions']>

/** Largest velocity the range page accepts, m/s: a typo such as an extra digit is refused. */
const maxVelocity = 3000

/** One string of the range session: a rung of the load's ladder, or the load as it is. */
export interface RangeStep {
  /** Identifies the step across reloads: the charge to 0.1 mg, or `load` without a charge. */
  key: string
  /** The rung against the main charge: `0`, `+1`, `−2`; undefined without a ladder. */
  offset: number | undefined
  /** The charge of the step, g (stored unit); undefined when the load has none. */
  charge: number | undefined
}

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
  const named = (kind: ComponentKind, ref: string | undefined) =>
    ref ? nameOf(kind, ref) : undefined
  const made = (manufacturer: string, product: string) =>
    [named('manufacturers', manufacturer), product].filter(Boolean).join(' ')
  const { bullet: b, powder: p, seating } = load
  const bullet =
    typeof b === 'object'
      ? made(
          b.manufacturer,
          `${b.model} ${withUnit('mass', system, toSi('mass', b.bulletMass.value))}`,
        )
      : named('bullets', b)
  const powder = typeof p === 'object' ? made(p.manufacturer, p.name) : named('powders', p)
  const charge = load.charge && withUnit('charge', system, toSi('mass', load.charge.value))
  const seated = seating && withUnit('length', system, toSi('length', seating.value.value))
  const length =
    seated &&
    (seating?.by === 'overallLength'
      ? t('COAL {coal}', { coal: seated })
      : t('CBTO {cbto}', { cbto: seated }))
  const lines = [
    [named('cartridges', load.cartridge), bullet],
    [[powder, charge].filter(Boolean).join(' '), named('primers', load.primer?.record), length],
  ]
  return lines.map((parts) => parts.filter(Boolean).join(', ')).filter(Boolean)
}

/** The charge ladder of `load` as steps, lowest first; a load without a usable ladder has one step. */
export function rangeSteps(load: Load): RangeStep[] {
  const charge = load.charge?.value
  const key = (g: number | undefined) => (g === undefined ? 'load' : `charge:${g.toFixed(4)}`)
  const ladder = load.analysis?.ladder
  if (
    charge === undefined ||
    ladder === undefined ||
    (ladder.kind ?? 'charge') !== 'charge' ||
    ladder.step === undefined
  )
    return [{ key: key(charge), offset: charge === undefined ? undefined : 0, charge }]
  const { stepCount: n, step, direction } = ladder
  const offsets = Array.from({ length: n }, (_, i) =>
    direction === 'around' ? i - (n - 1) / 2 : direction === 'up' ? i : -i,
  ).sort((a, b) => a - b)
  return offsets.map((k) => {
    const g = Number((charge + k * step).toFixed(4))
    return { key: key(g), offset: k, charge: g }
  })
}

/** The local calendar day of `now`, ISO 8601. */
export const localDate = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

const fnv = (text: string, seed: number) => {
  let h = seed
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
  return h.toString(16).padStart(8, '0')
}

/** Derived from load and date, so every tab and reload writes the one record; four seeded FNV-1a hashes, not a secret. */
export function rangeSessionId(loadRef: string, date: string) {
  const text = `range:${loadRef}:${date}`
  const [a = '', b = '', c = '', d = ''] = [2166136261, 3339675911, 1013904223, 1664525].map((x) =>
    fnv(text, x),
  )
  return `${a}-${b.slice(0, 4)}-8${b.slice(5, 8)}-a${c.slice(1, 4)}-${c.slice(4)}${d}`
}

/** The index of the string of `step` in `session`, -1 when none was entered. */
export const stringIndex = (session: SessionRecord | undefined, step: RangeStep) =>
  session?.data.strings.findIndex((s) =>
    step.charge === undefined
      ? s.variation === undefined
      : s.variation?.kind === 'charge' && s.variation.value.value.toFixed(4) === step.key.slice(7),
  ) ?? -1

/** What a change of the range session needs to create it. */
export interface RangeContext {
  id: string
  name: string
  loadRef: string
  now: Date
}

/** Applied to what is stored at that moment; a stored record that is not this load's session throws and is left alone. */
const changeString =
  (context: RangeContext, step: RangeStep, edit: (s: SessionString | undefined) => SessionString) =>
  (stored: unknown): SessionRecord => {
    const found = stored === undefined ? undefined : userRecord.safeParse(stored)
    if (found && !(found.success && found.data.kind === 'session'))
      throw new WordedError((t) => t('The stored record of this session is not a valid session.'))
    const base: SessionRecord =
      found?.data.kind === 'session'
        ? found.data
        : {
            kind: 'session',
            id: context.id,
            name: context.name,
            saved: '',
            data: {
              origin: 'user',
              date: localDate(context.now),
              device: { kind: 'other' },
              strings: [],
              provenance: { kind: 'measured', sources: [{ entry: 'range' }] },
            },
          }
    const at = stringIndex(base, step)
    const strings = [...base.data.strings]
    // a missing string (index -1) reads as undefined: the edit starts a new one
    const made = edit(strings[at])
    if (at < 0) strings.push(made)
    else strings[at] = made
    // never a record the schema rejects: it would block every later change of this session
    return {
      ...base,
      saved: context.now.toISOString(),
      data: chronoSession.parse({ ...base.data, strings }),
    }
  }

/** A new string of `step` for `loadRef` holding `shots`. */
const freshString = (
  loadRef: string,
  step: RangeStep,
  shots: SessionString['shots'],
): SessionString => ({
  load: loadRef,
  ...(step.offset !== undefined && {
    label: step.offset === 0 ? 'Main charge' : `Step ${signed(step.offset)}`,
  }),
  ...(step.charge !== undefined && {
    variation: { kind: 'charge' as const, value: { value: step.charge } },
  }),
  shots,
})

/** `+1` or `−1` (minus sign U+2212). */
const signed = (k: number) => `${k > 0 ? '+' : '−'}${Math.abs(k)}`

/** The change that appends a shot of `velocity` m/s, with the weather and note typed so far for a new string. */
export const addShot = (
  context: RangeContext,
  step: RangeStep,
  velocity: number,
  typed: { conditions?: Conditions | undefined; note?: string | undefined } = {},
) =>
  changeString(context, step, (s) => {
    const shots = [...(s?.shots ?? []), { velocity: { value: velocity } }]
    return s
      ? { ...s, shots }
      : {
          ...freshString(context.loadRef, step, shots),
          ...(typed.conditions && { conditions: typed.conditions }),
          ...(typed.note && { note: typed.note }),
        }
  })

/** The change that marks shot `index` as excluded, or takes the mark off. A missing shot changes nothing. */
export const setExcluded = (
  context: RangeContext,
  step: RangeStep,
  index: number,
  excluded: boolean,
) =>
  changeString(context, step, (s) => {
    if (!s || index < 0 || index >= s.shots.length) throw new WordedError((t) => t('No such shot.'))
    return {
      ...s,
      shots: s.shots.map((shot, i) => {
        if (i !== index) return shot
        const { excluded: _, ...rest } = shot
        return excluded ? { ...rest, excluded: true } : rest
      }),
    }
  })

/** The change that sets the weather of a string (a field left out is removed) and its note. */
export const setNotes = (
  context: RangeContext,
  step: RangeStep,
  fields: { conditions: Conditions; note: string },
) =>
  changeString(context, step, (s) => {
    if (!s) throw new WordedError((t) => t('The string has no shot yet.'))
    const { conditions: _c, note: _n, ...rest } = s
    return {
      ...rest,
      ...(Object.keys(fields.conditions).length > 0 && { conditions: fields.conditions }),
      ...(fields.note && { note: fields.note }),
    }
  })

/** The statistics of a string over its shots that are not excluded; undefined when none is left. */
export const rangeStats = (s: SessionString | undefined) => s && stringStats(s.shots)

/** Either decimal mark ({@link parseNumber}). */
export function parseVelocity(
  text: string,
  toSi: (x: number) => number,
  t: Translator['t'] = untranslated(),
  i18n: I18n = linguiOf('en'),
): { velocity: number } | { error: string } {
  const p = parseNumber(text)
  if (p.kind === 'ambiguous') return { error: ambiguousMessage(p, i18n) }
  if (p.kind !== 'number' || p.value <= 0)
    return { error: t('Enter the velocity as a number above zero.') }
  const si = toSi(p.value)
  return si > maxVelocity ? { error: t('That is too fast for a velocity.') } : { velocity: si }
}

/** Rounds typed as text: a whole number of 1 or more in the language shown ({@link parseNumber}), else undefined. */
export function typedRounds(text: string) {
  const p = parseNumber(text, { min: 1, integer: true })
  return p.kind === 'number' && Number.isInteger(p.value) && p.value >= 1 ? p.value : undefined
}

/** Adds what another tab stored since opening; a reference removed here stays removed. */
export const mergeSessionRefs = (
  stored: readonly string[],
  opened: readonly string[],
  current: readonly string[],
) => [...current, ...stored.filter((r) => !opened.includes(r) && !current.includes(r))]

/** The same record when the stored copy gained none. */
export function withStoredSessions(
  record: UserRecord,
  stored: UserRecord | undefined,
  opened: readonly string[],
): UserRecord {
  if (record.kind !== 'load') return record
  const refs =
    stored?.kind === 'load' && Array.isArray(stored.data.sessions) ? stored.data.sessions : []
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
  if (typeof wind === 'number')
    conditions.windSpeed = { value: fromSi('velocity', units.windSpeed.toSi(wind)) }
  return { conditions }
}

/** Stored conditions as the weather fields' text, in the units shown. */
export function weatherText(c: Conditions | undefined, system: UnitSystem): WeatherText {
  const at = (q: 'temperature' | 'airPressure' | 'windSpeed', si: number | undefined) =>
    si === undefined ? '' : fixedFieldText(q, system, si)
  return {
    temperature: at(
      'temperature',
      c?.airTemperature && toSi('temperature', c.airTemperature.value),
    ),
    pressure: at('airPressure', c?.stationPressure && toSi('pressure', c.stationPressure.value)),
    wind: at('windSpeed', c?.windSpeed && toSi('velocity', c.windSpeed.value)),
  }
}

/** The weather of a string as one line in the units shown, `''` without any. */
export function conditionsText(
  c: Conditions | undefined,
  system: UnitSystem,
  t: Translator['t'] = untranslated(),
) {
  return [
    c?.airTemperature &&
      t('air {value}', {
        value: withUnit('temperature', system, toSi('temperature', c.airTemperature.value)),
      }),
    c?.stationPressure &&
      `${withUnit('airPressure', system, toSi('pressure', c.stationPressure.value))}`,
    c?.windSpeed &&
      t('wind {value}', {
        value: withUnit('windSpeed', system, toSi('velocity', c.windSpeed.value)),
      }),
  ]
    .filter((x) => x)
    .join(', ')
}

/** Sessions a load names at most (`Load.sessions`, and as many snapshots). */
const maxSessions = 50

const lot = (text: string | undefined) => text?.trim() || undefined

/** The snapshot keeps the session from reading later changes of the load; throws at the load's session limit; undefined when it names the session already. */
export function withSession(
  record: UserRecord,
  ref: string,
  roundCount: number | undefined,
  now: Date,
): UserRecord | undefined {
  if (record.kind !== 'load')
    throw new WordedError((t) => t('The stored load is not a valid load.'))
  const d = record.data
  const sessions = d.sessions ?? []
  if (sessions.includes(ref)) return undefined
  if (sessions.length >= maxSessions)
    throw new WordedError((t) => t('A load keeps {max} sessions at most.', { max: maxSessions }))
  const lots = {
    powderLot: lot(d.powderLot),
    primerLot: lot(d.primer?.lot),
    caseLot: lot(d.case?.lot),
    bulletLot: lot(d.bulletLot),
  }
  const snapshot = {
    session: ref,
    ...Object.fromEntries(Object.entries(lots).filter(([, v]) => v !== undefined)),
    ...(d.seating && { seating: d.seating }),
    ...(roundCount !== undefined && { roundCount }),
  }
  return userRecord.parse({
    ...record,
    saved: now.toISOString(),
    data: {
      ...d,
      sessions: [...sessions, ref],
      snapshots: [...(d.snapshots ?? []).filter((x) => x.session !== ref), snapshot],
    },
  })
}
