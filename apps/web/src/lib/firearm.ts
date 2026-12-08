import {
  type CompetitionEvent,
  type Firearm,
  firearm,
  fromSi,
  type OpticMount,
  parseRef,
  type QuantityKind,
  type QuantityValue,
  toSi,
  type UserRecord,
  userRecord,
} from '@rangefoundry/schema'
import { formatNumber, untranslated } from '../i18n/number.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { localDay } from './dates.ts'
import { formatQuantity, type Quantity, type UnitSystem, unitsOf, withUnit } from './units.ts'

/** Zod issues of `firearm.safeParse(f)` in schema order, empty when valid. */
export const firearmIssues = (f: Firearm) => firearm.safeParse(f).error?.issues ?? []

/** The schema's own refusals of a firearm, by their text, as messages the catalogue holds. */
const schemaMessages: Record<string, Message> = {
  'Below the lowest magnification': msg('Below the lowest magnification'),
  'Before the mount date': msg('Before the mount date'),
  'Duplicate id': msg('Duplicate id'),
  'Name the bullet the lands contact was measured with': msg(
    'Name the bullet the lands contact was measured with',
  ),
  'Not an optic of this firearm': msg('Not an optic of this firearm'),
  'Not a configuration of this firearm': msg('Not a configuration of this firearm'),
  'Only a revolver has this value': msg('Only a revolver has this value'),
}

/** A refusal of the schema in the language of `t`; a text the table lacks stays as it is. */
export const schemaMessage = (text: string, t: Translator['t'] = untranslated()) => {
  const known = schemaMessages[text]
  return known ? t(known) : text
}

/** A stored quantity in SI, undefined without one. */
export const siOf = (kind: QuantityKind, q: QuantityValue | undefined) =>
  q === undefined ? undefined : toSi(kind, q.value)

/** An SI value as the stored quantity of `kind`, without the noise of the unit round trip. */
export const storedOf = (kind: QuantityKind, si: number): QuantityValue => ({
  value: Number(fromSi(kind, si).toPrecision(12)),
})

/** The stored kind of each form quantity a firearm field holds; the others are plain numbers. */
const storedKinds: Partial<Record<Quantity, QuantityKind>> = {
  barrelLength: 'length',
  twist: 'length',
  length: 'length',
  range: 'length',
  firearmMass: 'mass',
  mass: 'mass',
  correction: 'angle',
  angle: 'angle',
  temperature: 'temperature',
  airPressure: 'pressure',
  percent: 'relativeHumidity',
}

/** A firearm field's value in SI: a stored quantity converted, a plain number as it is. */
export function fieldSi(spec: { quantity: Quantity }, v: number | QuantityValue | undefined) {
  if (v === undefined) return
  const kind = storedKinds[spec.quantity]
  return typeof v === 'number' || !kind ? (v as number) : toSi(kind, v.value)
}

/** An SI field value as the record stores it: a quantity in its stored unit, or the plain number. */
export function fieldStored(spec: { quantity: Quantity }, si: number | undefined) {
  const kind = storedKinds[spec.quantity]
  return si === undefined || !kind ? si : storedOf(kind, si)
}

/** A firearm's measured lands contact, m: the bullet reference it was measured with and the lengths. */
export interface LandsContact {
  bullet: string
  baseToOgive?: number | undefined
  overallLength?: number | undefined
}

/** The lands contact of a firearm; undefined without a measured length and the bullet it names. */
export function landsOf(f: Firearm): LandsContact | undefined {
  const [baseToOgive, overallLength] = [
    siOf('length', f.baseToOgiveAtLands),
    siOf('length', f.overallLengthAtLands),
  ]
  if (f.landsBullet === undefined || (baseToOgive === undefined && overallLength === undefined))
    return undefined
  return { bullet: f.landsBullet, baseToOgive, overallLength }
}

/** A contact measured with another bullet is reported as `other` and not used for the jump. */
export function landsFor(lands: LandsContact | undefined, bulletRef: string | undefined) {
  const same = lands !== undefined && lands.bullet === bulletRef
  return { contact: same ? lands : undefined, other: lands !== undefined && !same }
}

/** A revolver's cylinder as the seating takes it: the gap in m, 0 where not given. */
export interface Cylinder {
  gap: number
  /** The barrel length is measured from the forcing cone. */
  fromForcingCone: boolean
}

/** Undefined without a gap or a barrel length from the forcing cone, which only a revolver has. */
function cylinderOf(f: Firearm): Cylinder | undefined {
  const gap = siOf('length', f.cylinderGap)
  const fromForcingCone = f.barrelLengthFrom === 'forcingCone'
  if (gap === undefined && !fromForcingCone) return
  return { gap: gap ?? 0, fromForcingCone }
}

/** What the workbench reads from a firearm: lengths in m, mass in kg. */
export const gunValues = (f: Firearm) => ({
  twist: siOf('length', f.twist),
  barrelLength: siOf('length', f.barrelLength),
  boreDiameter: siOf('length', f.boreDiameter),
  grooveDiameter: siOf('length', f.grooveDiameter),
  freebore: siOf('length', f.freebore),
  firearmMass: siOf('mass', f.firearmMass),
  lands: landsOf(f),
  cylinder: cylinderOf(f),
  revolver: f.action === 'revolver',
})

/** A firearm of the Gun chooser: its name, barrel length and twist (m). */
export interface FirearmRow {
  id: string
  name: string
  barrelLength?: number | undefined
  twist?: number | undefined
}

const firearmRow = (id: string, name: string, f: Firearm): FirearmRow => ({
  id,
  name,
  barrelLength: siOf('length', f.barrelLength),
  twist: siOf('length', f.twist),
})

export const gunPicker = (
  stored: readonly { id: string; name: string; data: Firearm }[],
  t: Translator['t'],
) => ({
  rows: stored.map((f) => firearmRow(f.id, f.name, f.data)),
  placeholder: stored.length ? t('Choose a firearm') : t('No firearm in your library yet'),
})

/** The catalogue record id a cartridge reference names; undefined for a `user:` reference. */
export const catalogueCartridgeId = (ref: string | undefined) => {
  const parsed = ref === undefined ? undefined : parseRef(ref)
  return parsed?.scope === 'catalogue' ? parsed.id : undefined
}

/** The schema's limit (`.max(5000)` in packages/schema/src/firearm.ts): a log entry has no snapshot to fall back on, so a dropped one would offer its rounds again (#928). */
const maxCountedSessions = 5000

/** A new firearm: no optics or configurations yet. */
export const blankFirearm = (): Firearm => ({
  origin: 'user',
  name: '',
  twistHand: 'right',
  optics: [],
  configurations: [],
})

/** Only a count change dates the count, so the date tells how old the count is, not the record. */
export function firearmPatch(f: Firearm, p: Partial<Firearm>, now = new Date()): Firearm {
  const next = { ...f, ...p }
  if (!('roundCount' in p) || p.roundCount === f.roundCount) return next
  return { ...next, roundCountDate: p.roundCount === undefined ? undefined : localDay(now) }
}

/** Without an entry in `countedSessions`, all shots unless the count already reaches `base + shots`. */
export function roundsDue(f: Firearm, session: string, base: number | undefined, shots: number) {
  if (f.roundCount === undefined) return 0
  const counted = f.countedSessions?.find((c) => c.session === session)?.rounds
  if (counted !== undefined) return Math.max(0, shots - counted)
  return base === undefined || f.roundCount >= base + shots ? 0 : shots
}

/** Undefined when {@link roundsDue} is 0, so a session added here or in another tab counts once. */
export function withSessionRounds(
  record: UserRecord,
  session: string,
  base: number | undefined,
  shots: number,
  n: number,
  now = new Date(),
): UserRecord | undefined {
  if (record.kind !== 'firearm' || n < 1) return undefined
  if (roundsDue(record.data, session, base, shots) < 1) return undefined
  return withCountedRounds(record, session, n, now)
}

/** The firearm `record` with `n` rounds added for `key` in `countedSessions`, the oldest entry dropped at the limit. */
export function withCountedRounds(
  record: Extract<UserRecord, { kind: 'firearm' }>,
  key: string,
  n: number,
  now: Date,
): UserRecord | undefined {
  const f = record.data
  if (f.roundCount === undefined) return undefined
  const entries = f.countedSessions ?? []
  const counted = entries.find((c) => c.session === key)?.rounds ?? 0
  const countedSessions = [
    ...entries.filter((c) => c.session !== key),
    { session: key, rounds: counted + n },
  ].slice(-maxCountedSessions)
  return userRecord.parse({
    ...record,
    saved: now.toISOString(),
    data: { ...firearmPatch(f, { roundCount: f.roundCount + n }, now), countedSessions },
  })
}

/** `rounds`, else the ring series' shots when every series lists them; undefined when neither tells. */
export function eventRounds(e: CompetitionEvent): number | undefined {
  if (e.rounds !== undefined) return e.rounds
  if (e.results.method !== 'rings' || e.results.series.length === 0) return undefined
  let shots = 0
  for (const s of e.results.series) {
    if (!s.shots) return undefined
    shots += s.shots.length
  }
  return shots
}

/** The rounds `countedSessions` of `f` holds for the references `keys`. */
export const countedFor = (f: Firearm, keys: readonly string[]) =>
  (f.countedSessions ?? []).reduce((n, c) => (keys.includes(c.session) ? n + c.rounds : n), 0)

/** Less what log entries of the same match counted (#919); events share `countedSessions` with sessions, so each counts once (#633). */
export function eventRoundsDue(
  f: Firearm,
  event: string,
  rounds: number,
  entries: readonly string[] = [],
) {
  if (f.roundCount === undefined) return 0
  return Math.max(0, rounds - countedFor(f, [event, ...entries]))
}

/** The same one-confirm flow as a session's rounds; undefined when {@link eventRoundsDue} is 0. */
export function withEventRounds(
  record: UserRecord,
  event: string,
  rounds: number,
  n: number,
  now = new Date(),
  entries: readonly string[] = [],
): UserRecord | undefined {
  if (record.kind !== 'firearm' || n < 1) return undefined
  const due = eventRoundsDue(record.data, event, rounds, entries)
  return due < 1 ? undefined : withCountedRounds(record, event, Math.min(n, due), now)
}

/** The first `<prefix><n>` not in `taken`; optic and configuration ids are local to a firearm. */
export function freeId(prefix: string, taken: string[]) {
  for (let n = 1; ; n++) if (!taken.includes(`${prefix}${n}`)) return `${prefix}${n}`
}

/** What a choice fills in the Trajectory tab, SI. */
type SightFill = {
  sightHeight: number
  zeroRange: number
  /** The mounted optic's turret click, rad, with how the turrets are marked. */
  click?: { value: number; unit?: 'MOA' | 'mrad' | undefined }
  twist?: number
  twistHand: 'right' | 'left'
  /** The zero air: K, Pa and a fraction. */
  zeroTemperature?: number
  zeroPressure?: number
  zeroHumidity?: number
  dragFactor?: number
  dragFactorSource?: string
}

/** The mount's zero air in the stored kind of each. */
const zeroAirKinds = {
  zeroTemperature: 'temperature',
  zeroPressure: 'pressure',
  zeroHumidity: 'relativeHumidity',
} as const satisfies Partial<Record<keyof OpticMount, QuantityKind>>

/** The mount's zero air, drag factor and its source, as {@link SightFill} holds them. */
export function zeroFill(m: OpticMount): Partial<SightFill> {
  return {
    ...Object.fromEntries(
      Object.entries(zeroAirKinds).flatMap(([k, kind]) => {
        const q = m[k as keyof typeof zeroAirKinds]
        return q === undefined ? [] : [[k, toSi(kind, q.value)]]
      }),
    ),
    ...(m.dragFactor !== undefined && { dragFactor: m.dragFactor }),
    ...(m.dragFactorSource !== undefined && { dragFactorSource: m.dragFactorSource }),
  }
}

/** The active configuration of each firearm first. */
function* mountedOptics(records: UserRecord[]) {
  for (const r of records) {
    if (r.kind !== 'firearm') continue
    const f = r.data
    const configs = [...f.configurations].sort(
      (a, b) => Number(b.id === f.active) - Number(a.id === f.active),
    )
    for (const c of configs) for (const [i, m] of c.mounts.entries()) yield { r, f, c, m, i }
  }
}

/** Option value and label of mount `i` of configuration `c`, with the optic named `optic`. */
const mountOption = (
  { r, f, c, i }: { r: UserRecord; f: Firearm; c: Firearm['configurations'][number]; i: number },
  optic: string,
  t: Translator['t'],
) => ({
  value: `${r.id}/${c.id}/${i}`,
  label:
    c.id === f.active
      ? t('{record}, {configuration}, {optic} (active)', {
          record: r.name,
          configuration: c.name,
          optic,
        })
      : `${r.name}, ${c.name}, ${optic}`,
})

/** The active configuration of each firearm first. */
export function sightOptions(records: UserRecord[], t: Translator['t'] = untranslated()) {
  return [...mountedOptics(records)].map((x) => {
    const optic = x.f.optics.find((o) => o.id === x.m.optic)
    return {
      ...mountOption(x, optic?.name ?? x.m.optic, t),
      fill: {
        sightHeight: toSi('length', x.m.sightHeight.value),
        zeroRange: toSi('length', x.m.zeroRange.value),
        ...(optic?.clickValue && {
          click: { value: toSi('angle', optic.clickValue.value), unit: optic.clickUnit },
        }),
        ...zeroFill(x.m),
        // a twist of 0 is no twist
        ...(x.f.twist?.value && { twist: toSi('length', x.f.twist.value) }),
        twistHand: x.f.twistHand,
      } satisfies SightFill as SightFill,
    }
  })
}

export function sightPicker(records: UserRecord[], t: Translator['t']) {
  return {
    options: sightOptions(records, t),
    none: records.some((r) => r.kind === 'firearm') ? t('None') : t('Add a firearm under Firearms'),
  }
}

/** Only optics with a click value; the active configuration first. */
export function clickOptions(records: UserRecord[], t: Translator['t'] = untranslated()) {
  return [...mountedOptics(records)].flatMap((x) => {
    const o = x.f.optics.find((y) => y.id === x.m.optic)
    if (!o?.clickValue) return []
    return [
      { ...mountOption(x, o.name, t), click: toSi('angle', o.clickValue.value), unit: o.clickUnit },
    ]
  })
}

/** The first optic with a click value of a firearm's active configuration (else its first). */
export function activeClick(r: UserRecord | undefined) {
  if (r?.kind !== 'firearm') return
  const c = r.data.active ?? r.data.configurations[0]?.id
  return clickOptions([r]).find((o) => o.value.startsWith(`${r.id}/${c}/`))
}

/** The twist as length per turn with its direction: "1:10.0 in, right". */
export const twistText = (f: Firearm, system: UnitSystem, t: Translator['t'] = untranslated()) =>
  f.twist?.value
    ? t('1:{twist}, {hand}', {
        twist: withUnit('twist', system, toSi('length', f.twist.value)),
        hand: f.twistHand === 'left' ? t('left') : t('right'),
      })
    : undefined

/** A click value (rad) in the turret marking `clickUnit`, else in the units of `system`. */
export function clickText(
  o: { clickValue?: number | undefined; clickUnit?: 'MOA' | 'mrad' | undefined },
  system: UnitSystem,
) {
  if (!o.clickValue) return
  const unit =
    o.clickUnit === 'MOA'
      ? unitsOf.correction.MOA
      : o.clickUnit === 'mrad'
        ? unitsOf.correction.mrad
        : system.correction
  return `${formatNumber(unit.fromSi(o.clickValue), unit.decimals)} ${unit.symbol}`
}

/** The active configuration (else the first) at index `i`, its first mount and that mount's optic. */
function firstMount(f: Firearm) {
  const i = Math.max(
    0,
    f.configurations.findIndex((c) => c.id === f.active),
  )
  const config = f.configurations[i]
  const mount = config?.mounts[0]
  const optic = mount && f.optics.find((o) => o.id === mount.optic)
  return { i, config, mount, optic }
}

/** The first optic of the active configuration, else the first. */
export function cardFacts(f: Firearm, system: UnitSystem, t: Translator['t']) {
  const barrel = [
    f.barrelLength?.value
      ? t('{length} barrel', {
          length: withUnit('barrelLength', system, toSi('length', f.barrelLength.value)),
        })
      : undefined,
    f.twist?.value
      ? t('1:{twist}, {hand}', {
          twist: withUnit('twist', system, toSi('length', f.twist.value)),
          hand: f.twistHand === 'left' ? t('left') : t('right'),
        })
      : undefined,
  ]
    .filter(Boolean)
    .join(', ')
  const { mount, optic } = firstMount(f)
  const sight = mount
    ? t('{optic}, zero {range}', {
        optic: optic?.name || t('Optic'),
        range: withUnit('range', system, toSi('length', mount.zeroRange.value)),
      })
    : undefined
  return { barrel: barrel || undefined, sight }
}

/** Numbers without units; '' where nothing is entered. */
export function firearmCells(f: Firearm, system: UnitSystem, t: Translator['t']) {
  const { i, config, mount, optic } = firstMount(f)
  return {
    barrel: f.barrelLength?.value
      ? formatQuantity('barrelLength', system, toSi('length', f.barrelLength.value))
      : '',
    twist: f.twist?.value ? formatQuantity('twist', system, toSi('length', f.twist.value)) : '',
    hand: f.twist?.value ? f.twistHand : '',
    optic: mount ? optic?.name || t('Optic') : '',
    zero: mount ? formatQuantity('range', system, toSi('length', mount.zeroRange.value)) : '',
    // `sortRows` pads digit runs, so the stored zero range after the name orders as a number
    opticZero: mount ? `${optic?.name || t('Optic')}\u001f${mount.zeroRange.value}` : undefined,
    configuration: config ? config.name || t('Configuration {n}', { n: i + 1 }) : '',
  }
}
