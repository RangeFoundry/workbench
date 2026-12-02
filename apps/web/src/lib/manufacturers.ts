/** One request per page load, or at build time from `getManufacturerNames` (`api.ts`). */

import { checkUserRefs, fold, type UserRecord, userIdRegex } from '@rangefoundry/schema'
import type { ManufacturerSummary } from './api-types.ts'
import { readOnSets } from './data-set-choice.ts'
import type { InvalidRecord } from './user-data.ts'

/** Manufacturer names by id. */
export type ManufacturerNames = ReadonlyMap<string, string>

export const noManufacturerNames: ManufacturerNames = new Map()

export const manufacturerNames = (items: readonly ManufacturerSummary[]): ManufacturerNames =>
  new Map(items.map((m) => [m.id, m.name]))

/** Empty for none or an unknown reference. */
export const refName = (names: ManufacturerNames, ref: string | undefined) =>
  (ref?.startsWith('catalogue:')
    ? names.get(ref.slice('catalogue:'.length))
    : ref && names.get(ref)) || ''

/** The user manufacturers of `records` as `user:<id>` references with their names, added to `names`. */
export const withUserManufacturers = (
  names: ManufacturerNames,
  records: readonly UserRecord[],
): ManufacturerNames =>
  new Map([
    ...names,
    ...records.flatMap((r): [string, string][] =>
      r.kind === 'manufacturer' && userIdRegex.test(r.id) ? [[`user:${r.id}`, r.name]] : [],
    ),
  ])

/** A manufacturer to pick or to match a typed name against: its reference, name and other names. */
export interface KnownManufacturer {
  ref: string
  name: string
  aliases: string[]
}

/** The catalogue manufacturers, then the user manufacturers of `records`. */
export const knownManufacturers = (
  catalogue: readonly ManufacturerSummary[],
  records: readonly UserRecord[],
): KnownManufacturer[] => [
  ...catalogue.map((m) => ({ ref: `catalogue:${m.id}`, name: m.name, aliases: m.aliases ?? [] })),
  ...records.flatMap((r): KnownManufacturer[] =>
    r.kind === 'manufacturer' && userIdRegex.test(r.id)
      ? [{ ref: `user:${r.id}`, name: r.name, aliases: [] }]
      : [],
  ),
]

const sameName = (a: string, b: string) =>
  fold(a).replace(/[\s-]+/g, '') === fold(b).replace(/[\s-]+/g, '')

/** Ignoring case, accents, spaces and hyphens; the first in `known` wins, so a catalogue maker beats a user one. */
export const findManufacturer = (known: readonly KnownManufacturer[], typed: string) =>
  typed.trim() === ''
    ? undefined
    : known.find((m) => [m.name, ...m.aliases].some((n) => sameName(n, typed)))

/** The user manufacturer record a new typed name creates, `id` a new UUID. */
export const newManufacturerRecord = (id: string, typed: string, now: Date): UserRecord => ({
  kind: 'manufacturer',
  id,
  name: typed.trim().slice(0, 200),
  saved: now.toISOString(),
  data: { origin: 'user' },
})

/** The caller stores `created` and adds it to `known`, or the reference dangles and the next name duplicates it; undefined for an unmatched name while the catalogue is unknown. */
export function referTo(
  known: readonly KnownManufacturer[],
  typed: string,
  newUuid: () => string,
  now: Date,
  catalogueKnown = true,
): { ref: string; created?: UserRecord } | undefined {
  if (typed.trim() === '') return undefined
  const found = findManufacturer(known, typed)
  if (found) return { ref: found.ref }
  if (!catalogueKnown) return undefined
  const created = newManufacturerRecord(newUuid(), typed, now)
  return { ref: `user:${created.id}`, created }
}

/** A user manufacturer and the number of places that name it. */
export interface ManufacturerUse {
  record: UserRecord
  uses: number
}

/** A `user:<id>` reference of a record open in a page, with the id the browser keeps that record under, if any. */
interface ShownRef {
  ref: string
  record?: string | undefined
}

/** The references of the records open in a page; Settings counts each as in use. */
export const shownManufacturerRefs = new Map<object, ShownRef>()

/** Fired on `window` after Settings deleted or restored a user manufacturer, for the fields' lists to read the store again. */
export const manufacturersChanged = 'user-manufacturers-changed'

/** Invalid records are read as stored, so one the format rejects keeps its maker; one nothing names can be deleted. */
export function manufacturerUses(
  records: readonly UserRecord[],
  invalid: readonly InvalidRecord[],
  shown: Iterable<ShownRef> = shownManufacturerRefs.values(),
): ManufacturerUse[] {
  // with no manufacturer record in the set, every reference to one is reported as dangling
  const named = new Map<string, number>()
  const counted = new Set<string>()
  const count = (ref: string) => named.set(ref, (named.get(ref) ?? 0) + 1)
  for (const d of checkUserRefs(records.filter((r) => r.kind !== 'manufacturer')))
    if (d.field === 'manufacturer' || d.field === 'caseManufacturer') {
      count(d.target)
      counted.add(`${d.record}\n${d.target}`)
    }
  // a page that keeps its record in the browser shows a reference the stored record already counts
  for (const { ref, record } of shown) if (!counted.has(`${record}\n${ref}`)) count(ref)
  const raw = invalid.map((i) => JSON.stringify(i.raw))
  return records
    .filter((r) => r.kind === 'manufacturer' && userIdRegex.test(r.id))
    .map((record) => {
      const ref = `user:${record.id}`
      return {
        record,
        uses: (named.get(ref) ?? 0) + raw.filter((text) => text.includes(ref)).length,
      }
    })
    .sort((a, b) => a.record.name.localeCompare(b.record.name))
}

/** The maker's name is left out while it is not known. */
export function productLabel(
  r: { name: string; manufacturer?: string | undefined; manufacturerName?: string },
  names: ManufacturerNames = noManufacturerNames,
) {
  const manufacturer = r.manufacturerName ?? (r.manufacturer && names.get(r.manufacturer))
  return [manufacturer, r.name].filter(Boolean).join(' ')
}

/** Manufacturer aliases by id, for the list searches; only manufacturers that have aliases. */
type ManufacturerAliases = ReadonlyMap<string, string[]>

export const manufacturerAliases = (items: readonly ManufacturerSummary[]): ManufacturerAliases =>
  new Map(items.flatMap((m) => (m.aliases?.length ? [[m.id, m.aliases]] : [])))

/** Empty while the name is not known. */
export const withManufacturerName = <T extends { manufacturer: string }>(
  rows: readonly T[],
  names: ManufacturerNames,
  aliases: ManufacturerAliases = new Map(),
): (T & { manufacturerName: string; manufacturerAliases?: string[] })[] =>
  rows.map((r) => {
    const manufacturerAliases = aliases.get(r.manufacturer)
    return {
      ...r,
      manufacturerName: names.get(r.manufacturer) ?? '',
      ...(manufacturerAliases && { manufacturerAliases }),
    }
  })

let listing: { sets: string; items: Promise<ManufacturerSummary[]> } | undefined

/** Every catalogue manufacturer through the static API, those of the data sets switched on included; once per page load and choice of sets, retried after a failure. */
export function fetchManufacturers() {
  const sets = readOnSets().join(',')
  if (listing?.sets !== sets) {
    const items = import('./static-api.ts')
      .then(({ staticFetch }) => {
        // the catalogue reads the choice in this same step, when `staticFetch` starts: one switched since the call is not kept under `sets`
        if (readOnSets().join(',') !== sets && listing?.items === items) listing = undefined
        return staticFetch('manufacturers')
      })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return ((await res.json()) as { items: ManufacturerSummary[] }).items
      })
      .catch((e) => {
        if (listing?.items === items) listing = undefined
        throw e
      })
    listing = { sets, items }
  }
  return listing.items
}

/** Every manufacturer name through `fetchManufacturers`. */
export const fetchManufacturerNames = () => fetchManufacturers().then(manufacturerNames)
