import { type Load, load } from '@rangefoundry/schema'
import { msg } from '../i18n/translate.ts'
import { newId } from './new-id.ts'
import { WordedError } from './worded-error.ts'

/** The File menu state a draft tab keeps; a file handle does not survive a reload. */
type DraftFile = {
  id?: string | undefined
  known?: string | undefined
  saved?: { file: string; json: string } | undefined
  initial?: string | undefined
}

/** An open load with unsaved changes, as the workbench keeps it in this browser. */
export type DraftTab = {
  /** Stable id for target sheets attached before the load is saved; reused as the saved load id on Save. */
  draftId?: string | undefined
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
      const draftId = text(t.draftId)
      return [
        {
          ...(draftId !== undefined && { draftId }),
          name,
          custom: text(t.custom),
          data: data.data,
          file: draftFile(t.file),
          changed: t.changed === true,
        },
      ]
    })
    if (tabs.length === 0) return
    const active = typeof json.active === 'number' && (json.active === -1 || tabs[json.active]) ? json.active : 0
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

const draftGone = msg('This unsaved load is no longer open in the workbench.')

/** This page's own draft (`key`, from {@link claimDraftKey}), none when it holds no tab or a tab this version cannot read. */
export function ownDraft(key: string): LoadDraft | undefined {
  try {
    return readable(localStorage.getItem(key))
  } catch {
    return undefined
  }
}

/** Changes the load of tab `index` of this page's own draft, the other tabs and fields kept as written; throws when that tab is gone or the browser refuses. */
export function changeDraftLoad(key: string, index: number, change: (l: Load) => Load): Load {
  const stored = localStorage.getItem(key)
  const tab = readable(stored)?.tabs[index]
  if (!tab || stored === null) throw new WordedError((t) => t(draftGone))
  const next = load.parse(change(tab.data))
  const d = JSON.parse(stored) as { tabs: { data: unknown }[] }
  ;(d.tabs[index] as { data: unknown }).data = next
  localStorage.setItem(key, JSON.stringify(d))
  return next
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

/** A stored draft whose every tab this version reads. */
function readable(stored: string | null): LoadDraft | undefined {
  const d = parseLoadDraft(stored)
  return d && d.tabs.length === writtenTabs(stored) ? d : undefined
}

/** The drafts this tab opens: its own (`key`), then those of closed tabs whose lock it holds (`closed`), then the shared one of earlier versions; `adopted` (key and the text read) are removed once this tab's draft is written. A draft with a tab this version cannot read stays stored, unopened; `ownKept` says this tab's own one is such a draft. */
export function gatherDrafts(
  entries: readonly (readonly [string, string | null])[],
  key: string,
  closed: ReadonlySet<string>,
): { draft: LoadDraft | undefined; adopted: [string, string][]; ownKept: boolean } {
  const ownText = entries.find(([k]) => k === key)?.[1] ?? null
  const own = readable(ownText)
  const ownKept = !own && writtenTabs(ownText) > 0
  const others = entries
    .filter(([k]) => k !== key && closed.has(k) && k.startsWith(tabKeyPrefix))
    .toSorted(([a], [b]) => a.localeCompare(b))
    .concat(entries.filter(([k]) => k === loadDraftKey && closed.has(k)))
    .flatMap(([k, v]) => {
      const d = readable(v)
      return d && v !== null ? [{ key: k, text: v, draft: d }] : []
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
      // an empty start text keeps it unsaved, as a new record's
      return { ...tb, file: { initial: '' } }
    })
  const first = drafts[0]
  const adopted = others.map((x): [string, string] => [x.key, x.text])
  if (!first) return { draft: undefined, adopted, ownKept }
  return { draft: { tabs, active: first.active }, adopted, ownKept }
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
    const options = wait === undefined ? { ifAvailable: true } : { signal: AbortSignal.timeout(wait) }
    locks.request(name, options, granted).catch(() => resolve(false))
  })

async function claim(fresh = false): Promise<string> {
  const locks = lockManager()
  // without Web Locks (an insecure origin) no tab can tell an open tab from a closed one: all share one draft, as before
  if (!locks) return loadDraftKey
  let id: string | null = null
  try {
    if (!fresh) id = sessionStorage.getItem(tabIdKey)
  } catch {}
  // a reload's old page can still hold the lock a moment; a duplicated tab copied the id of an open one
  if (!id || !(await hold(locks, tabKeyPrefix + id, 1000)))
    do id = newId()
    while (!(await hold(locks, tabKeyPrefix + id)))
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

/** A new key for this tab, whose own draft holds a tab this version cannot read: that draft stays stored for a version that reads it. Without Web Locks every tab shares one key, so none: this tab then keeps no draft. */
export function renewDraftKey(): Promise<string> {
  claimed = lockManager() ? claim(true) : Promise.resolve('')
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

/** Removes the drafts this tab has taken over, after it has written its own; one written again since it was read (by a page of an earlier version) stays. */
export function dropAdopted(adopted: readonly (readonly [string, string])[]) {
  for (const [k, text] of adopted)
    try {
      if (localStorage.getItem(k) === text) localStorage.removeItem(k)
    } catch {}
}

/** An unsaved load of a closed tab's draft, as Range mode lists it: `text` is the draft as read. */
export type ClosedDraftTab = { key: string; text: string; index: number; tab: DraftTab }

/** The loads of drafts no open tab holds, each of whose tabs this version reads; none without Web Locks, where an open tab's draft cannot be told. */
export async function closedDraftTabs(): Promise<ClosedDraftTab[]> {
  const locks = lockManager()
  if (!locks) return []
  const held = new Set((await locks.query().catch(() => undefined))?.held?.map((l) => l.name))
  return draftEntries().flatMap(([key, text]) => {
    const d = held.has(key) ? undefined : readable(text)
    return d && text !== null ? d.tabs.map((tab, index) => ({ key, text, index, tab })) : []
  })
}

/** Runs `first` (the load kept elsewhere), then removes it from a closed tab's draft, while no tab holds the draft and it still holds the text read; false when the draft was not changed. */
export async function removeDraftTab(
  { key, text, index }: ClosedDraftTab,
  first?: () => Promise<unknown>,
): Promise<boolean> {
  const remove = async () => {
    if (localStorage.getItem(key) !== text) return false
    await first?.()
    // a page of an earlier version takes no lock: a draft it wrote meanwhile stays
    if (localStorage.getItem(key) !== text) return false
    // the stored tabs as written, so a later version's fields stay
    const d = JSON.parse(text) as { tabs: unknown[]; active: number }
    d.tabs.splice(index, 1)
    if (d.active === index) d.active = -1
    else if (d.active > index) d.active -= 1
    if (d.tabs.length === 0) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(d))
    return true
  }
  return lockManager()?.request(key, { ifAvailable: true }, (lock) => (lock ? remove() : false)) ?? false
}
