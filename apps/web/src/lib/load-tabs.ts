/** The workbench loads, tabs and the saved-loads list. */
import type { UserRecord } from '@rangefoundry/schema'
import { putRecords, storedRecord } from '@/platform/user-store.ts'
import type { Translator } from '../i18n/translate.ts'
import { matchesQuery } from './lists.ts'
import { copyName } from './user-file-names.ts'
import { catalogueIdOf } from './variants.ts'

export type LoadRecord = Extract<UserRecord, { kind: 'load' }>

/** Tab titles; equal names are numbered from the second on. */
export function tabTitles(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((n) => {
    const count = (seen.get(n) ?? 0) + 1
    seen.set(n, count)
    return count === 1 ? n : `${n} ${count}`
  })
}

/** The tab to show when `key` closes: the next one, else the previous; undefined for the only tab. */
export function tabAfterClose(keys: string[], key: string): string | undefined {
  const i = keys.indexOf(key)
  return keys[i + 1] ?? keys[i - 1]
}

type NameParts = {
  cartridge?: string | undefined
  bullet?: string | undefined
  /** The powder with its maker, for the long name. */
  powder?: string | undefined
  /** The powder's own name without the maker, for the short one. */
  powderName?: string | undefined
  charge?: string | undefined
}

/** The name of a load nobody named, "cartridge · powder charge", else the bullet; "New load" when none is set. */
export function generatedName(p: NameParts, t: Translator['t']): string {
  const powder = [p.powderName ?? p.powder, p.charge].filter(Boolean).join(' ')
  return [p.cartridge, powder].filter(Boolean).join(' · ') || p.bullet || t('New load')
}

/** The long name of the tooltip and the printed sheet: cartridge, bullet, and powder with the charge. */
export function fullName(p: NameParts, t: Translator['t']): string {
  const parts = [p.cartridge, p.bullet, [p.powder, p.charge].filter(Boolean).join(' ')]
  return parts.filter(Boolean).join(', ') || t('New load')
}

/** The load's name: the one typed, else the generated one (an empty name falls back to it). */
export const loadName = (custom: string | undefined, generated: string) =>
  custom?.trim() ? custom : generated

/** Renames the stored copy of load `id`, which another tab may have saved since the list was read. */
export async function renameStored(id: string, name: string) {
  const stored = await storedRecord(id)
  if (!stored) throw new Error('the load is no longer in this browser')
  await putRecords([{ ...stored, name }])
}

/** Stores a copy of the stored load `r` (else `r`) under `id`, named as a copy. */
export async function duplicateStored(r: LoadRecord, id: string) {
  const from = (await storedRecord(r.id)) ?? r
  await putRecords([{ ...from, id, name: copyName(from.name), saved: new Date().toISOString() }])
}

/** The group of a load's cartridge: a catalogue record by its id, however it is written, a design by its reference. */
export const cartridgeGroup = (cartridge: string | undefined) =>
  cartridge ? (catalogueIdOf(cartridge) ?? cartridge) : ''

/** Grouped by cartridge, the group without one last, newest first; titled by id while the name lookup lacks it. */
export function loadGroups(
  records: LoadRecord[],
  query: string,
  cartridgeNames: Record<string, string>,
  t: Translator['t'],
) {
  const groups = new Map<string, { key: string; title: string; records: LoadRecord[] }>()
  for (const r of records) {
    const { powderLot, bulletLot, primer, case: brass, snapshots = [] } = r.data
    const lots = snapshots.flatMap((s) => [s.powderLot, s.primerLot, s.caseLot, s.bulletLot])
    if (!matchesQuery([r.name, powderLot, primer?.lot, brass?.lot, bulletLot, ...lots], query))
      continue
    const key = cartridgeGroup(r.data.cartridge)
    const group = groups.get(key) ?? {
      key,
      title: key ? (cartridgeNames[key] ?? key) : t('No cartridge'),
      records: [],
    }
    group.records.push(r)
    groups.set(key, group)
  }
  return [...groups.values()]
    .map((g) => ({ ...g, records: g.records.sort((a, b) => (a.saved < b.saved ? 1 : -1)) }))
    .sort((a, b) =>
      !a.key || !b.key
        ? Number(!a.key) - Number(!b.key)
        : a.title.localeCompare(b.title, 'en', { numeric: true }),
    )
}
