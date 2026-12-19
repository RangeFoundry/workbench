/** The catalogue records the user's saved records rely on: they stay in the lists whatever the settings hide. */
import { parseRef } from '@rangefoundry/schema'
import { useEffect, useState } from 'react'
import { storedRecords } from '@/platform/user-store.ts'

const idOf = (ref: unknown) => {
  const parsed = typeof ref === 'string' ? parseRef(ref) : undefined
  return parsed?.scope === 'catalogue' ? [parsed.id] : []
}

/** The ids of the catalogue records that saved loads, firearms, cases and designs name; none while the store cannot be read. */
/** The ids now, read from the store. */
async function readKeptIds(): Promise<Set<string>> {
  const { records } = await storedRecords().catch(() => ({ records: [] }))
  return new Set(
    records.flatMap((r) => {
      switch (r.kind) {
        case 'load':
          return [r.data.cartridge, r.data.bullet, r.data.powder, r.data.primer?.record, r.data.case?.record].flatMap(
            idOf,
          )
        case 'bullet':
        case 'cartridge':
          return idOf(r.data.basedOn)
        case 'firearm':
          return [r.data.landsBullet, r.data.cartridge].flatMap(idOf)
        case 'case':
          return [r.data.cartridge, r.data.basedOn].flatMap(idOf)
        case 'caseCapacity':
          return idOf(r.data.cartridge)
        default:
          return []
      }
    }),
  )
}

let memo: { at: number; ids: Promise<Set<string>> } | undefined

/** `readKeptIds`, at most once per five seconds, for the list reads that every page makes. shortcut: a record saved in that time joins on the next read after it; drop the memo when saves announce themselves. */
export function recentKeptIds(): Promise<Set<string>> {
  if (!memo || Date.now() - memo.at > 5000) memo = { at: Date.now(), ids: readKeptIds() }
  return memo.ids
}

const none: ReadonlySet<string> = new Set()

/** The ids when the page mounted; none until read. */
export function useKeptIds(): ReadonlySet<string> {
  const [ids, setIds] = useState(none)
  useEffect(() => {
    let live = true
    void readKeptIds().then((read) => live && setIds(read))
    return () => {
      live = false
    }
  }, [])
  return ids
}
