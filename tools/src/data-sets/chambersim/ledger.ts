import { z } from 'zod'
import { type KeyKind, keyText, type SourceKey } from './convert.ts'

export const keyKinds = ['bullets', 'powders'] as const satisfies readonly KeyKind[]

const text = z.string().min(1)
const commitId = z.string().regex(/^[0-9a-f]{40}$/)

const entry = z.strictObject({
  maker: text,
  name: text,
  lot: text.optional(),
  id: text,
  retired: commitId.optional(),
  excluded: z.literal(true).optional(),
})
/** A source key and the id it holds: `retired` names the commit it left the source at, `excluded` marks a key removed on request. */
export type LedgerEntry = z.infer<typeof entry>

/** The id ledger `ids.json` of a set: every source key the set ever held, by kind, sorted by id. */
export const ledger = z.strictObject({ bullets: z.array(entry), powders: z.array(entry) })
export type Ledger = z.infer<typeof ledger>

/** The source key of a ledger or `excluded.json` entry. */
export const entryKey = ({ maker, name, lot }: Omit<LedgerEntry, 'id'>): SourceKey => ({
  maker,
  name,
  ...(lot && { lot }),
})

/** What one update did to the keys of a kind, each list sorted by id. */
export type KeyEvents = {
  added: LedgerEntry[]
  retired: LedgerEntry[]
  restored: LedgerEntry[]
  renamed: { from: SourceKey; to: LedgerEntry }[]
  excluded: LedgerEntry[]
}

/** The ledger after an update, the id of each current source key by kind and key text, and the events by kind. */
type LedgerUpdate = {
  ledger: Ledger
  ids: Record<KeyKind, Map<string, string>>
  events: Record<KeyKind, KeyEvents>
}

/** The keys of the source at one commit, each with the id the converter would give it alone. */
type SourceKeys = Record<KeyKind, { key: SourceKey; slugId: string }[]>

const byId = <T>(list: T[], id: (x: T) => string) =>
  list.toSorted((a, b) => (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0))

type KeyEvent = 'retired' | 'restored' | 'excluded'

/** The entry of the known key of `e` that no rename moves, as the source at `commit` holds or lists it, and its event. */
function settle(
  e: LedgerEntry,
  inSource: boolean,
  excluded: boolean,
  commit: string,
): [LedgerEntry, KeyEvent | undefined] {
  const kept = { ...entryKey(e), id: e.id }
  if (excluded) return [{ ...kept, excluded: true }, e.excluded ? undefined : 'excluded']
  if (inSource) return [kept, e.retired || e.excluded ? 'restored' : undefined]
  if (e.retired || e.excluded) return [e, undefined]
  return [{ ...kept, retired: commit }, 'retired']
}

/** The entries of the keys of `fresh` the ledger does not know: each gets its slug id, with `-2`, `-3` in key order while `taken` holds it. */
function freshEntries(fresh: SourceKeys[KeyKind], excluded: Set<string>, taken: Set<string>) {
  return fresh
    .toSorted((a, b) => (keyText(a.key) < keyText(b.key) ? -1 : 1))
    .map(({ key, slugId }): LedgerEntry => {
      let id = slugId
      for (let n = 2; taken.has(id); n++) id = `${slugId}-${n}`
      taken.add(id)
      return excluded.has(keyText(key)) ? { ...key, id, excluded: true } : { ...key, id }
    })
}

/** Updates `previous` to the source keys `source` at `commit`: a known key keeps its id; a new key gets its slug id unless a ledger id holds it; a key that left the source is retired, one that came back restored; `renames` (old id to new key text) moves an old id onto a new key; a key of `excluded` (key texts by kind) is marked and gets no record. */
export function updateLedger(
  previous: Ledger,
  source: SourceKeys,
  excluded: Record<KeyKind, Set<string>>,
  renames: Map<string, string>,
  commit: string,
): LedgerUpdate {
  const taken = new Set(keyKinds.flatMap((kind) => previous[kind].map((e) => e.id)))
  const unused = new Map(renames)
  const run = (kind: KeyKind) => {
    const current = new Map(source[kind].map((s) => [keyText(s.key), s]))
    const known = new Map(previous[kind].map((e) => [keyText(entryKey(e)), e]))
    const events: KeyEvents = { added: [], retired: [], restored: [], renamed: [], excluded: [] }
    const entries: LedgerEntry[] = []
    for (const e of previous[kind]) {
      const was = keyText(entryKey(e))
      const to = renames.get(e.id)
      if (to === undefined) {
        const [entry, event] = settle(e, current.has(was), excluded[kind].has(was), commit)
        entries.push(entry)
        if (event) events[event].push(entry)
        continue
      }
      const target = current.get(to)
      if (!target || e.excluded || current.has(was) || known.has(to) || excluded[kind].has(to))
        throw new Error(
          `--rename ${e.id}=${to}: needs a key the source dropped and a new key it added`,
        )
      unused.delete(e.id)
      const moved = { ...target.key, id: e.id }
      entries.push(moved)
      events.renamed.push({ from: entryKey(e), to: moved })
    }
    const targets = new Set(events.renamed.map((r) => keyText(entryKey(r.to))))
    const fresh = source[kind].filter(
      (s) => !known.has(keyText(s.key)) && !targets.has(keyText(s.key)),
    )
    for (const entry of freshEntries(fresh, excluded[kind], taken)) {
      entries.push(entry)
      events[entry.excluded ? 'excluded' : 'added'].push(entry)
    }
    for (const listed of excluded[kind])
      if (!current.has(listed) && !known.has(listed))
        throw new Error(`excluded.json: ${kind} ${listed} is in neither the source nor ids.json`)
    const ids = new Map(
      entries.filter((e) => !e.retired && !e.excluded).map((e) => [keyText(entryKey(e)), e.id]),
    )
    const sorted: KeyEvents = {
      added: byId(events.added, (e) => e.id),
      retired: byId(events.retired, (e) => e.id),
      restored: byId(events.restored, (e) => e.id),
      renamed: byId(events.renamed, (r) => r.to.id),
      excluded: byId(events.excluded, (e) => e.id),
    }
    return { entries: byId(entries, (e) => e.id), ids, events: sorted }
  }
  const bullets = run('bullets')
  const powders = run('powders')
  if (unused.size > 0)
    throw new Error(`--rename: no ledger entry has the id ${[...unused.keys()].join(', ')}`)
  return {
    ledger: { bullets: bullets.entries, powders: powders.entries },
    ids: { bullets: bullets.ids, powders: powders.ids },
    events: { bullets: bullets.events, powders: powders.events },
  }
}
