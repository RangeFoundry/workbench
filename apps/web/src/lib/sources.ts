/** List sources: RangeFoundry records, the user records of the browser and the data sets switched on. */
import type { I18n, MessageDescriptor } from '@lingui/core'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/sources.json' with { type: 'json' }
import type { BulletRow } from './bullet-rows.ts'
import type { CartridgeRow } from './cartridge-rows.ts'
import type { ListedSet } from './data-sets.ts'
import type { UserBulletView, UserCartridgeView } from './variants.ts'

loadEnglish(englishMessages)

export const origins = ['rangefoundry', 'user'] as const
type OwnOrigin = (typeof origins)[number]
/** RangeFoundry, Mine, or the id of a data set (`data-sets.ts`). */
export type Origin = string

/** Full names, the chips' labels and the badges' hover text; shown through `i18n._`. */
export const originNames: Record<OwnOrigin, MessageDescriptor> = {
  rangefoundry: /*i18n*/ { id: 'sources.rangefoundry', message: 'RangeFoundry' },
  user: /*i18n*/ { id: 'sources.user', message: 'Mine' },
}

/** The name of `origin` in the language shown; a data set's title from `sets`, its id when not listed. */
export const originName = (i18n: I18n, origin: Origin, sets: readonly ListedSet[] = []) =>
  origin === 'rangefoundry' || origin === 'user'
    ? i18n._(originNames[origin])
    : (sets.find((s) => s.id === origin)?.title ?? origin)

/** A row without `origin` is a catalogue row. */
export const originOf = (row: { origin?: Origin | undefined }): Origin =>
  row.origin ?? 'rangefoundry'

/** All of them when it is empty or names none of them. */
export function readOrigins(
  param: string | undefined,
  available: readonly Origin[] = origins,
): Origin[] {
  const names = (param ?? '').split(',')
  const on = available.filter((o) => names.includes(o))
  return on.length > 0 ? on : [...available]
}

/** The `src` parameter for these sources: empty while all of `available` are on. */
export const writeOrigins = (on: readonly Origin[], available: readonly Origin[] = origins) =>
  on.length === available.length ? '' : on.join(',')

/** `src` with `origin` switched; the last source on stays on. */
export function toggleOrigin(
  src: string | undefined,
  origin: Origin,
  available: readonly Origin[] = origins,
): string {
  const on = readOrigins(src, available)
  if (!on.includes(origin))
    return writeOrigins(
      available.filter((o) => o === origin || on.includes(o)),
      available,
    )
  return writeOrigins(on.length === 1 ? on : on.filter((o) => o !== origin), available)
}

export const inOrigins = (
  row: { origin?: Origin | undefined },
  src: string | undefined,
  available: readonly Origin[] = origins,
) => readOrigins(src, available).includes(originOf(row))

/** The source filter as a named filter ("Mine only", "RangeFoundry, Mine only"); false while every source of `available` is on. */
export const onlyText = (
  i18n: I18n,
  on: readonly Origin[],
  available: readonly Origin[] = origins,
  sets: readonly ListedSet[] = [],
) =>
  on.length < available.length &&
  on.length > 0 &&
  i18n._({
    id: 'sources.only',
    message: '{source} only',
    values: { source: on.map((o) => originName(i18n, o, sets)).join(', ') },
  })

/** Rows per source; a data set's rows under its id. */
export function countOrigins(
  rows: readonly { origin?: Origin | undefined }[],
): Record<OwnOrigin, number> & Record<Origin, number> {
  const counts: Record<OwnOrigin, number> & Record<Origin, number> = { rangefoundry: 0, user: 0 }
  for (const r of rows) {
    const o = originOf(r)
    counts[o] = (counts[o] ?? 0) + 1
  }
  return counts
}

const prefix = 'user:'
export const userRowId = (recordId: string) => `${prefix}${recordId}`
/** The browser record of a user row's id; undefined for a catalogue id. */
export const userRecordId = (rowId: string) =>
  rowId.startsWith(prefix) ? rowId.slice(prefix.length) : undefined

/** The designer that opens a user row's record (`?record=`). */
export const designerHref = (
  kind: 'bullets' | 'cartridges' | 'powders' | 'targets',
  rowId: string,
) => `/${kind}/designer?record=${encodeURIComponent(userRecordId(rowId) ?? rowId)}`

/** User bullets with a diameter as list rows: lengths in mm, mass in g; absent values stay absent. */
export function userBulletRows(
  views: readonly UserBulletView[],
  kinds?: (record: UserBulletView['resolved']['record']) => Partial<BulletRow>,
): BulletRow[] {
  return views.flatMap(({ id, name, manufacturerName, resolved: { record } }) => {
    // the diameter is the designer's one required value: a bullet without it has no caliber to list
    if (record.diameter === undefined) return []
    return [
      {
        id: userRowId(id),
        origin: 'user' as const,
        manufacturerName,
        name: record.name || name,
        diameter: record.diameter.value,
        mass: record.mass?.value ?? null,
        length: record.length?.value ?? null,
        ballisticCoefficientG1: null,
        ballisticCoefficientG7: null,
        // the bullet list's own fields, where it asks for them: other pages need not load them
        ...kinds?.(record),
      },
    ]
  })
}

/** User cartridges as list rows: the smallest cartridge-side G1, L3, L6 and the largest Pmax. */
export function userCartridgeRows(views: readonly UserCartridgeView[]): CartridgeRow[] {
  return views.map(({ id, name, resolved: { record } }) => {
    const of = (symbol: string, side: 'cartridge' | undefined) =>
      record.values
        .filter((v) => v.symbol === symbol && v.side === side && v.value !== undefined)
        .map((v) => v.value as number)
    const smallest = (symbol: string) => {
      const v = of(symbol, 'cartridge')
      return v.length > 0 ? Math.min(...v) : undefined
    }
    const [g1, l3, l6] = [smallest('G1'), smallest('L3'), smallest('L6')]
    const pmax = of('Pmax', undefined)
    return {
      id: userRowId(id),
      origin: 'user' as const,
      name,
      aliases: [],
      ...(g1 !== undefined && { maxBulletDiameter: g1 }),
      ...(l3 !== undefined && { caseLength: l3 }),
      ...(l6 !== undefined && { cartridgeLength: l6 }),
      ...(pmax.length > 0 && { pmax: Math.max(...pmax) }),
    }
  })
}
