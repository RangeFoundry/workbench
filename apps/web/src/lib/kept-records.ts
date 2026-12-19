/** The catalogue records the user's saved records rely on: they stay in the lists whatever the settings hide. */
import { parseRef } from '@rangefoundry/schema'
import { storedRecords } from '@/platform/user-store.ts'

const idOf = (ref: unknown) => {
  const parsed = typeof ref === 'string' ? parseRef(ref) : undefined
  return parsed?.scope === 'catalogue' ? [parsed.id] : []
}

/** The ids of the catalogue cartridges, bullets and powders that saved loads, firearms and designs name; none while the store cannot be read. */
async function read(): Promise<Set<string>> {
  const { records } = await storedRecords().catch(() => ({ records: [] }))
  return new Set(
    records.flatMap((r) => {
      switch (r.kind) {
        case 'load':
          return [r.data.cartridge, r.data.bullet, r.data.powder].flatMap(idOf)
        case 'bullet':
        case 'cartridge':
          return idOf(r.data.basedOn)
        case 'firearm':
          return idOf(r.data.landsBullet)
        default:
          return []
      }
    }),
  )
}

let memo: { at: number; ids: Promise<Set<string>> } | undefined

/** `read`, once per five seconds: every list read asks. shortcut: a record saved in that time joins on the next read after it, drop the memo when saves announce themselves. */
export function keptRecordIds(): Promise<Set<string>> {
  if (!memo || Date.now() - memo.at > 5000) memo = { at: Date.now(), ids: read() }
  return memo.ids
}
