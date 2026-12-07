import { type Load, load } from '@rangefoundry/schema'
import { newId } from './new-id.ts'

/** The File menu state a draft tab keeps; a file handle does not survive a reload. */
type DraftFile = {
  id?: string | undefined
  known?: string | undefined
  saved?: { file: string; json: string } | undefined
  initial?: string | undefined
}

/** An open load with unsaved changes, as the workbench keeps it in this browser. */
export type DraftTab = {
  name: string
  custom?: string | undefined
  data: Load
  file: DraftFile
  changed: boolean
}

/** The unsaved open loads, `active` the index of the one shown (-1 when the shown load has no draft); kept apart from saved loads and files. */
export type LoadDraft = { tabs: DraftTab[]; active: number }

/** The one draft key every tab shared before drafts were kept per tab: read once, then removed. */
const loadDraftKey = 'loadDraft'
const tabKeyPrefix = `${loadDraftKey}.`
const tabIdKey = 'loadDraftTab'

const text = (x: unknown) => (typeof x === 'string' ? x : undefined)

function draftFile(x: unknown): DraftFile {
  const f = (x ?? {}) as Record<string, unknown>
  const s = (f.saved ?? {}) as Record<string, unknown>
  const file = text(s.file)
  const json = text(s.json)
  return {
    id: text(f.id),
    known: text(f.known),
    saved: file !== undefined && json !== undefined ? { file, json } : undefined,
    initial: text(f.initial),
  }
}

/** A stored draft; tabs whose load fails the schema are left out, anything else damaged reads as none. */
function parseLoadDraft(stored: string | null): LoadDraft | undefined {
  try {
    const json = JSON.parse(stored ?? 'null') as { tabs?: unknown; active?: unknown } | null
    if (!Array.isArray(json?.tabs)) return
    const tabs = json.tabs.flatMap((x: unknown): DraftTab[] => {
      const t = (x ?? {}) as Record<string, unknown>
      const data = load.safeParse(t.data)
      const name = text(t.name)
      if (!data.success || name === undefined) return []
      return [
        {
          name,
          custom: text(t.custom),
          data: data.data,
          file: draftFile(t.file),
          changed: t.changed === true,
        },
      ]
    })
    if (tabs.length === 0) return
    const active =
      typeof json.active === 'number' && (json.active === -1 || tabs[json.active]) ? json.active : 0
    return { tabs, active }
  } catch {
    return
  }
}

/** Writes `draft` under this tab's `key`, or removes it when no open load has unsaved changes; false when the browser refused. */
export function keepLoadDraft(key: string, draft: LoadDraft): boolean {
  try {
    if (draft.tabs.length === 0) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

/** The tab count of a stored draft as written, -1 when it is no draft. */
function writtenTabs(stored: string | null): number {
  try {
    const json = JSON.parse(stored ?? 'null') as { tabs?: unknown } | null
    return Array.isArray(json?.tabs) ? json.tabs.length : -1
  } catch {
    return -1
  }
}

/** The drafts this tab opens: its own (`key`), then those of closed tabs whose lock it holds (`closed`), then the shared one of earlier versions; `adopted` are removed once this tab's draft is written. A draft with a tab this version cannot read stays stored, unopened. */
export function gatherDrafts(
  entries: readonly (readonly [string, string | null])[],
  key: string,
  closed: ReadonlySet<string>,
): { draft: LoadDraft | undefined; adopted: string[] } {
  const own = parseLoadDraft(entries.find(([k]) => k === key)?.[1] ?? null)
  const others = entries
    .filter(([k]) => k !== key && closed.has(k) && k.startsWith(tabKeyPrefix))
    .toSorted(([a], [b]) => a.localeCompare(b))
    .concat(entries.filter(([k]) => k === loadDraftKey && closed.has(k)))
    .flatMap(([k, v]) => {
      const d = parseLoadDraft(v)
      return d && d.tabs.length === writtenTabs(v) ? [{ key: k, draft: d }] : []
    })
  const drafts = (own ? [own] : []).concat(others.map((x) => x.draft))
  const ids = new Set<string>()
  // a second draft of one saved load stays as unsaved work of its own: the workbench keeps one tab per saved load
  const tabs = drafts
    .flatMap((d) => d.tabs)
    .map((tb) => {
      const id = tb.file.id
      if (id === undefined || !ids.has(id)) {
        if (id !== undefined) ids.add(id)
        return tb
      }
      return { ...tb, file: {} }
    })
  const first = drafts[0]
  if (!first) return { draft: undefined, adopted: [] }
  return { draft: { tabs, active: first.active }, adopted: others.map((x) => x.key) }
}

let claimed: Promise<string> | undefined
/** The draft keys whose lock this page holds: its own and those it took over. */
const heldHere = new Set<string>()

const lockManager = () => (typeof navigator.locks === 'object' ? navigator.locks : undefined)

/** Holds the lock `name` while the page lives; false when another tab holds it after `wait` ms, or at once without a wait. */
const hold = (locks: LockManager, name: string, wait?: number) =>
  new Promise<boolean>((resolve) => {
    const granted = (lock: Lock | null) => {
      resolve(lock !== null)
      if (!lock) return
      heldHere.add(name)
      return new Promise<never>(() => {})
    }
    const options =
      wait === undefined ? { ifAvailable: true } : { signal: AbortSignal.timeout(wait) }
    locks.request(name, options, granted).catch(() => resolve(false))
  })

async function claim(): Promise<string> {
  const locks = lockManager()
  // without Web Locks (an insecure origin) no tab can tell an open tab from a closed one: all share one draft, as before
  if (!locks) return loadDraftKey
  let id: string | null = null
  try {
    id = sessionStorage.getItem(tabIdKey)
  } catch {}
  // a reload's old page can still hold the lock a moment; a duplicated tab copied the id of an open one
  if (!id || !(await hold(locks, tabKeyPrefix + id, 1000))) {
    id = newId()
    await hold(locks, tabKeyPrefix + id, 1000)
  }
  try {
    sessionStorage.setItem(tabIdKey, id)
  } catch {}
  return tabKeyPrefix + id
}

/** This tab's draft key, kept over reloads while the tab lives; the one shared key without Web Locks. */
export function claimDraftKey(): Promise<string> {
  claimed ??= claim()
  return claimed
}

/** The keys of closed tabs' drafts this tab takes over, holding their locks so no other tab takes them too; none without Web Locks. */
export async function lockClosed(keys: readonly string[]): Promise<Set<string>> {
  const locks = lockManager()
  if (!locks) return new Set()
  const taken = await Promise.all(keys.map(async (k) => heldHere.has(k) || hold(locks, k)))
  return new Set(keys.filter((_, i) => taken[i]))
}

/** The stored entries a draft can be under, empty when the browser refuses storage. */
export function draftEntries(): [string, string | null][] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k === loadDraftKey || k.startsWith(tabKeyPrefix))
      .map((k) => [k, localStorage.getItem(k)])
  } catch {
    return []
  }
}

/** Removes the drafts this tab has taken over, after it has written its own. */
export function dropAdopted(keys: readonly string[]) {
  for (const k of keys)
    try {
      localStorage.removeItem(k)
    } catch {}
}
