import type { ChronographString, InteriorLoad } from '@rangefoundry/ballistics'
import { type Firearm, type Powder, type SessionRecord, toSi, type UserRecord } from '@rangefoundry/schema'
import { parseNumber } from '../i18n/number.ts'
import type { Shot } from './chrono.ts'
import { cartridgeClass } from './input-defaults.ts'
import { sessionRef, stringCharge } from './measurements.ts'

/** A string on the tuning screen: charge, kg, its shots and the powder temperature, K; default the load's. */
export type TuneString = {
  charge: number
  shots: Pick<Shot, 'velocity' | 'excluded'>[]
  temperature?: number | undefined
}

/** `str` as a string of the tuning screen, mapped to `charge`, kg. */
const tuneString = (str: SessionRecord['data']['strings'][number], charge: number): TuneString => ({
  charge,
  shots: str.shots,
  ...(str.propellantTemperature && {
    temperature: toSi('temperature', str.propellantTemperature.value),
  }),
})

/** The tuning route with the strings of the stored sessions `ids` preloaded. */
export const tuneHref = (ids: readonly string[]) =>
  `/powders/tune${ids.length > 0 ? `?${new URLSearchParams(ids.map((id) => ['session', id]))}` : ''}`

/** The session storage key of the load the workbench hands to the tuning route for load `load`, a reference. */
export const tuneLoadKey = (load: string) => `tuneLoad:${load}`

/** The session storage key of the powder record of the load handed over for load `load`, a reference. */
export const tuneBaseKey = (load: string) => `tunePowder:${load}`

/** The session storage key of the CIP table of the cartridge record of the load handed over for load `load`, a reference. */
export const tuneTableKey = (load: string) => `tuneTable:${load}`

/** Kept when the record was still loading, so the tuning route reads its table. */
export const tuneCartridgeKey = (load: string) => `tuneCartridge:${load}`

/** The session storage key of the `action` of the firearm the load links, handed over for load `load`, a reference. */
export const tuneActionKey = (load: string) => `tuneAction:${load}`

/** A record still loading would leave nothing to hand over; one that failed (`failed`) does not hold the link. */
export const tuneHeld = (asked: Record<string, { id: string; failed?: true } | undefined>) =>
  Object.values(asked).some((a) => a !== undefined && !a.failed)

/** Asked while the chosen cartridge is not the loaded one; `failed` once its request failed. */
export const tuneDetail = (cartridge: string | undefined, loaded: string | undefined, failedId: string | undefined) =>
  cartridge && loaded !== cartridge
    ? { id: cartridge, ...(failedId === cartridge && { failed: true as const }) }
    : undefined

/** A still-loading cartridge goes over by id for the route to fetch; undefined removes an earlier hand-over. */
export function writeTuneLoad(
  load: string,
  interior: InteriorLoad | undefined,
  powder?: Powder | undefined,
  table?: string | undefined,
  cartridge?: string | undefined,
  action?: Firearm['action'],
) {
  const put = (key: string, value: unknown) => {
    if (value) sessionStorage.setItem(key, JSON.stringify(value))
    else sessionStorage.removeItem(key)
  }
  try {
    put(tuneLoadKey(load), interior)
    put(tuneBaseKey(load), interior && powder)
    put(tuneTableKey(load), interior && table)
    put(tuneCartridgeKey(load), interior && !table && cartridge)
    put(tuneActionKey(load), interior && action)
  } catch {}
}

/** Without a leak area a fit puts the cylinder gap loss into the burn values; revolver by the firearm's `action`, else by `cartridgeClass`. */
export const revolverLeakNote = (
  table: string | undefined,
  load: InteriorLoad | undefined,
  action?: Firearm['action'],
) =>
  load !== undefined &&
  (action ? action === 'revolver' : cartridgeClass(table) === 'pistol') &&
  !load.leakage?.area.some((p) => p.area > 0)

/** The powder reference a search string of the tuning route names. */
export const tunePowder = (search: string) => new URLSearchParams(search).get('powder') ?? undefined

/** The saved loads of `records` that use the powder `powder` (a reference) and have strings mapped to a charge, by name. */
export function loadsWithPowder(records: readonly UserRecord[], powder: string) {
  const sessions = new Map(records.flatMap((r) => (r.kind === 'session' ? [[sessionRef(r.id), r] as const] : [])))
  return records
    .flatMap((r) => {
      if (r.kind !== 'load' || r.data.powder !== powder) return []
      const own = (r.data.sessions ?? []).flatMap((ref) => sessions.get(ref) ?? [])
      return sessionStrings(own).length > 0 ? [{ id: r.id, name: r.name }] : []
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** The session ids a search string of the tuning route names, in order. */
export const tuneSessionIds = (search: string) => new URLSearchParams(search).getAll('session')

/** The strings of `sessions` mapped to a charge, in session and file order. */
export const sessionStrings = (sessions: readonly SessionRecord[]): TuneString[] =>
  sessions.flatMap((s) =>
    s.data.strings.flatMap((str) => {
      const charge = stringCharge(str)
      return charge === undefined || str.leftOutOfFits ? [] : [tuneString(str, charge)]
    }),
  )

/** The load the first string names, which the fit keeps; other loads' strings and those the user left out of fits are left out. */
export function loadStrings(sessions: readonly SessionRecord[]) {
  const mapped = sessions.flatMap((s) =>
    s.data.strings.flatMap((str) => {
      const charge = stringCharge(str)
      return charge === undefined ? [] : [{ str, string: tuneString(str, charge) }]
    }),
  )
  const load = mapped[0]?.str.load
  const flagged = mapped.filter((m) => m.str.leftOutOfFits).map((m) => m.string)
  const kept = mapped.filter((m) => !m.str.leftOutOfFits)
  const pick = (same: boolean) => kept.filter((m) => (m.str.load === load) === same).map((m) => m.string)
  return { load, strings: pick(true), left: pick(false), flagged }
}

export const fitStrings = (strings: readonly TuneString[]): ChronographString[] =>
  strings.flatMap(({ charge, shots, temperature }) => {
    const velocities = shots.filter((s) => !s.excluded).map((s) => s.velocity.value)
    if (velocities.length === 0) return []
    return [{ charge, velocities, ...(temperature && { propellantTemperature: temperature }) }]
  })

/** Spaces or semicolons separate, since a comma may be the decimal mark; undefined when none or one is no positive number. */
export function parseVelocities(text: string, toSi: (x: number) => number) {
  const parts = text.split(/[\s;]+/).filter((p) => p !== '')
  const values = parts.map((p) => parseNumber(p, { min: 0 }))
  if (values.length === 0) return
  const si: number[] = []
  for (const v of values) {
    if (v.kind !== 'number' || !(v.value > 0)) return
    si.push(toSi(v.value))
  }
  return si
}
