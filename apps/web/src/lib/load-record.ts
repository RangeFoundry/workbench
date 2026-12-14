/** Values round to 12 significant digits (`storedOf`), so saving what was opened gives the same load (`packages/units/src/units.ts`). */
import {
  type AnalysisKey,
  analysisKinds,
  type LadderRecord,
  type Load,
  ladderStepKinds,
  type SessionSnapshot,
  toSi,
  type UserRecord,
  userRecord,
} from '@rangefoundry/schema'
import type { BaseType, BulletValueKey, BulletValues } from './bullet.ts'
import { storedOf } from './firearm.ts'
import type { Lots } from './load-notes.ts'
import type { LadderDirection, RunnableLadderKind } from './seating-ladder.ts'
import { waterGrams } from './units.ts'

/** The workbench fields a load may override, by key; `charge` is the load's own. */
export const overrideKeys = Object.keys(analysisKinds) as AnalysisKey[]

const isOverrideKey = (key: string): key is AnalysisKey => key in analysisKinds

/** The keys a load may mark as an approximate default under `analysis.fromDefault`. */
const fromDefaultKeys = ['startPressure']

/** A field value still equal to `from`, within 1e-9 relative. */
const same = (from: number | undefined, si: number | undefined) =>
  from !== undefined && si !== undefined && Math.abs(si - from) <= 1e-9 * Math.abs(from)

/** What gives a field its value without the user typing it. All SI. */
export interface Givers {
  /** The powder record's model values, only while the load keeps a reference to that record. */
  origin?: Record<string, number> | undefined
  /** The bullet record's or design's values by key, only while the load keeps a reference to it. */
  bullet?: BulletValues | undefined
  /** The cartridge sheet's and the powder's values (`record-specs.ts`), only while the load keeps a reference to that record. */
  specs?: Record<string, number | undefined> | undefined
  /** The Settings defaults and the fields still holding one. */
  defaults: Record<string, number | undefined>
  defaulted: ReadonlySet<string>
  /** The fields that follow a default, and the default each has now. */
  followed: ReadonlySet<string>
  suggestions: Record<string, number | undefined>
  /** The values the seating preview wrote and whether it can write them again. */
  previewed: Record<string, number | undefined>
  seatingKept: boolean
  /** The gun weight is the firearm's and the load keeps a reference to the firearm. */
  gunMass: boolean
}

/** What a record, the Settings, a default, the seating or the firearm gives again when the load opens. */
export function givenKeys(values: Record<string, number | undefined>, g: Givers) {
  const given = new Set<string>()
  for (const [key, si] of Object.entries(values)) {
    if (si === undefined) continue
    if (
      same(g.origin?.[key], si) ||
      same(g.bullet?.[key as BulletValueKey], si) ||
      same(g.specs?.[key], si) ||
      (g.defaulted.has(key) && same(g.defaults[key], si)) ||
      (g.followed.has(key) && same(g.suggestions[key], si)) ||
      (g.seatingKept && si === g.previewed[key]) ||
      (key === 'firearmMass' && g.gunMass)
    )
      given.add(key)
  }
  return given
}

/** Whether the user measured a capacity or it came from a link or a shared record. */
type CapacityOrigin = 'user' | 'shared'

/** The grams of a measured capacity as the schema stores it, rounded like every stored value. */
const gramsOf = (m3: number) => Number(waterGrams(m3).toPrecision(12))

/** `m3` is the water to the mouth, m³; a UUID v8 from both and the origin, so one measurement is one record, a changed value a new one that older loads keep, and a shared capacity never replaces the user's own. */
export function measuredCapacityId(cartridge: string, m3: number, origin: CapacityOrigin = 'user'): string {
  let [a, b, c, d] = [1779033703, 3144134277, 1013904242, 2773480762]
  for (const ch of `${cartridge}|${gramsOf(m3)}${origin === 'user' ? '' : `|${origin}`}`) {
    const k = ch.codePointAt(0) ?? 0
    a = b ^ Math.imul(a ^ k, 597399067)
    b = c ^ Math.imul(b ^ k, 2869860233)
    c = d ^ Math.imul(c ^ k, 951274213)
    d = a ^ Math.imul(d ^ k, 2716044179)
  }
  const hex = [a, b, c, d]
    .map((w) => (Math.imul(w ^ (w >>> 15), 2246822507) >>> 0).toString(16).padStart(8, '0'))
    .join('')
  const variant = ((Number.parseInt(hex[16] ?? '0', 16) & 3) | 8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/** The reference a load keeps for the measured capacity `m3` of `cartridge`. */
export const measuredCapacityRef = (cartridge: string, m3: number, origin: CapacityOrigin = 'user') =>
  `user:${measuredCapacityId(cartridge, m3, origin)}`

/** Water capacity in g, and whether someone else measured it (a shared record); a record of another cartridge is no capacity of this load. */
export function capacityOfRecord(raw: unknown, cartridge: string): { grams: number; shared: boolean } | undefined {
  const r = userRecord.safeParse(raw)
  return r.success && r.data.kind === 'caseCapacity' && r.data.data.cartridge === cartridge
    ? { grams: r.data.data.waterCapacity.value, shared: r.data.data.origin !== 'user' }
    : undefined
}

/** A choice clears the request (`got`), so it never stays behind a dangling `user:` reference. */
export function savedCapacityRef(
  measured: string | undefined,
  asked: string | undefined,
  chosen: string | undefined,
): string | undefined {
  return measured ?? asked ?? chosen
}

/** The user record of the measured capacity `m3` of `cartridge`, stored when the load is saved; `shared` when it came from a link or a shared record. */
export function capacityRecord(cartridge: string, m3: number, now: Date, origin: CapacityOrigin = 'user'): UserRecord {
  const value = gramsOf(m3)
  return {
    kind: 'caseCapacity',
    id: measuredCapacityId(cartridge, m3, origin),
    name: `${value} g`,
    saved: now.toISOString(),
    data: { origin, cartridge, waterCapacity: { value } },
  }
}

/** What the workbench holds of a load, SI. */
export interface LoadParts {
  /** The value of each field; the solver values of `given` stay out of the load. */
  values: Record<string, number | undefined>
  given: ReadonlySet<string>
  /** The saved values that are an approximate default, not typed: the workbench derives them again on opening; `undefined` writes no `analysis.fromDefault`. */
  fromDefault?: ReadonlySet<string> | undefined
  cartridge?: string | undefined
  firearm?: string | undefined
  bullet?: string | undefined
  powder?: string | undefined
  notes: string
  /** The case capacity: a catalogue capacity, or the user record of the measured one. */
  capacity?: string | undefined
  /** The case product of the catalogue the load names, a reference: its stated capacity is the default of `capacity`. */
  caseRecord?: string | undefined
  /** The catalogue primer the load names, a reference. */
  primerRecord?: string | undefined
  /** m. */
  seating?: { by: 'overallLength' | 'baseToOgive'; value: number } | undefined
  ladder?:
    | {
        kind: RunnableLadderKind
        stepCount: number
        /** In the SI unit of the kind: kg, m or K. */
        step?: number | undefined
        direction: LadderDirection
      }
    | undefined
  /** The base form typed over the bullet record's. */
  bulletBase?: BaseType | undefined
  /** The barrel length typed for this load, m: neither the firearm's nor a default. */
  barrelLength?: number | undefined
  /** The powder comparison's charge mode and filters, stored units; none while they are the defaults. */
  powders?: Analysis['powders']
  /** The chronograph sessions of the Ladder & Chrono tab, as references. */
  sessions: readonly string[]
  /** The lots as typed, and what the load was at each session. */
  lots?: Lots | undefined
  snapshots?: readonly SessionSnapshot[] | undefined
  /** What was measured at the range per ladder step, as stored. */
  ladderRecords?: readonly LadderRecord[] | undefined
}

type Analysis = NonNullable<Load['analysis']>

function analysisOf(
  overrides: Record<string, number>,
  fromDefault: ReadonlySet<string> | undefined,
  p: Pick<LoadParts, 'ladder' | 'bulletBase' | 'barrelLength' | 'powders'>,
) {
  const { ladder, bulletBase, powders } = p
  const barrelLength =
    p.barrelLength !== undefined && p.barrelLength > 0 ? storedOf('length', p.barrelLength).value : undefined
  const typed = Object.keys(overrides).length > 0
  if (!typed && !ladder && !bulletBase && barrelLength === undefined && !powders) return
  // written, also empty, wherever a key could be marked: a load without it predates the mark
  const marks =
    fromDefault && fromDefaultKeys.some((k) => k in overrides)
      ? fromDefaultKeys.filter((k) => k in overrides && fromDefault.has(k))
      : undefined
  return {
    ...(typed && { overrides }),
    ...(marks && { fromDefault: marks }),
    ...(bulletBase && { bulletBase }),
    ...(barrelLength !== undefined && { barrelLength }),
    ...(powders && { powders }),
    ...(ladder && {
      ladder: {
        // the charge is the default kind and stays out
        ...(ladder.kind !== 'charge' && { kind: ladder.kind }),
        stepCount: ladder.stepCount,
        // a step of 0 or less stays out: the schema would reject the load
        step:
          ladder.step !== undefined && ladder.step > 0
            ? storedOf(ladderStepKinds[ladder.kind], ladder.step).value
            : undefined,
        direction: ladder.direction,
      } as NonNullable<Analysis['ladder']>,
    }),
  }
}

/** The load the workbench holds: only the typed solver values, the rest by reference. */
export function toLoad(p: LoadParts): Load {
  const overrides: Record<string, number> = {}
  for (const key of overrideKeys) {
    const si = p.values[key]
    if (si !== undefined && Number.isFinite(si) && !p.given.has(key))
      overrides[key] = storedOf(analysisKinds[key], si).value
  }
  const charge = p.values.charge
  return {
    origin: 'user',
    cartridge: p.cartridge,
    firearm: p.firearm,
    bullet: p.bullet,
    powder: p.powder,
    // a charge of 0 or less stays out: the schema would reject the load
    charge: charge !== undefined && charge > 0 ? storedOf('mass', charge) : undefined,
    capacity: p.capacity,
    seating: p.seating && { by: p.seating.by, value: storedOf('length', p.seating.value) },
    note: p.notes || undefined,
    analysis: analysisOf(overrides, p.fromDefault, p),
    sessions: p.sessions.length > 0 ? [...p.sessions] : undefined,
    powderLot: p.lots?.powder.trim() || undefined,
    bulletLot: p.lots?.bullet.trim() || undefined,
    primer: primerOf(p.primerRecord, p.lots),
    case: caseOf(p.caseRecord, p.lots),
    snapshots: p.snapshots?.length ? [...p.snapshots] : undefined,
    ladderRecords: p.ladderRecords?.length ? [...p.ladderRecords] : undefined,
  }
}

/** The load's `primer`: the primer record chosen and the primer lot typed; none when neither is set. */
function primerOf(record: string | undefined, lots: Lots | undefined): Load['primer'] {
  const lot = lots?.primer.trim()
  if (!record && !lot) return undefined
  return { ...(record && { record }), ...(lot && { lot }) } as NonNullable<Load['primer']>
}

/** The load's `case`: the case record chosen and the case lot typed; none when neither is set. */
function caseOf(record: string | undefined, lots: Lots | undefined): Load['case'] {
  const lot = lots?.case.trim()
  if (!record && !lot) return undefined
  return { ...(record && { record }), ...(lot && { lot }) } as NonNullable<Load['case']>
}

/** Every solver value typed (the API invents none); user records other than a cartridge design in `catalogue.cartridge`, and what the route does not run, are left out. */
export function toApiLoad(
  p: LoadParts,
  catalogue: {
    cartridge?: string | undefined
    bullet?: string | undefined
    powder?: string | undefined
  },
): Load {
  const charge = p.ladder?.kind === 'charge'
  return toLoad({
    ...p,
    given: new Set(),
    fromDefault: undefined,
    cartridge: catalogue.cartridge,
    bullet: catalogue.bullet,
    powder: catalogue.powder,
    firearm: undefined,
    capacity: undefined,
    caseRecord: undefined,
    primerRecord: undefined,
    ladder: charge ? p.ladder : undefined,
    barrelLength: undefined,
    sessions: [],
    lots: undefined,
    snapshots: undefined,
    ladderRecords: undefined,
    powders: undefined,
  })
}

type Recorded<K extends UserRecord['kind']> = Extract<UserRecord, { kind: K }>

/** The records of the file for the API: the load, and the user's cartridge design it names, which the route takes as its cartridge. */
export function apiFileRecords(
  load: Recorded<'load'>,
  design: Pick<Recorded<'cartridge'>, 'id' | 'name' | 'data'> | undefined,
): UserRecord[] {
  if (!design || load.data.cartridge !== `user:${design.id}`) return [load]
  return [load, { kind: 'cartridge', ...design, saved: load.saved }]
}

/** A load as the workbench fills itself from it. */
export interface OpenedLoad {
  /** The typed values and the options, SI, under the keys of the workbench link. */
  query: URLSearchParams
  /** The solver values the load carries; the fields without one follow their records. */
  typed: ReadonlySet<string>
  /** The carried values the load marks as an approximate default, to be derived again; `undefined` for a load saved before the mark. */
  fromDefault: ReadonlySet<string> | undefined
  /** The references of the load's sessions. */
  sessions: string[]
}

/** The workbench state of `load`: a link's query, the typed keys and the session references. */
export function fromLoad(load: Load): OpenedLoad {
  const query = new URLSearchParams()
  const typed = new Set<string>()
  for (const [key, stored] of Object.entries(load.analysis?.overrides ?? {})) {
    if (stored === undefined || !isOverrideKey(key)) continue
    query.set(key, String(toSi(analysisKinds[key], stored)))
    typed.add(key)
  }
  if (load.analysis?.bulletBase) query.set('bulletBase', load.analysis.bulletBase)
  if (load.charge) query.set('charge', String(toSi('mass', load.charge.value)))
  const ladder = load.analysis?.ladder
  if (ladder) {
    const kind = ladder.kind ?? 'charge'
    query.set('ladderSteps', String(ladder.stepCount))
    if (ladder.step !== undefined) query.set('ladderStep', String(toSi(ladderStepKinds[kind], ladder.step)))
    query.set('ladderDirection', ladder.direction)
    if (ladder.kind) query.set('ladderKind', ladder.kind)
  }
  if (load.seating) query.set(load.seating.by, String(toSi('length', load.seating.value.value)))
  const barrel = load.analysis?.barrelLength
  if (barrel !== undefined) query.set('barrel', String(toSi('length', barrel)))
  const marks = load.analysis?.fromDefault
  const fromDefault = marks && new Set(marks.filter((k) => typed.has(k)))
  return { query, typed, fromDefault, sessions: load.sessions ?? [] }
}
