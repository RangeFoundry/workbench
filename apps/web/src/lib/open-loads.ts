/** The home page reads the newest without the schema. */

import { allRecords } from '@/platform/user-db.ts'

/** The saved loads open in the tabs and the one shown, stored in `localStorage` (`openLoads`). */
type OpenLoads = { ids: string[]; active?: string | undefined }

export const openLoadsKey = 'openLoads'

export const openLoadsText = (set: OpenLoads) => JSON.stringify(set)

/** A stored set; anything damaged reads as empty. */
export function parseOpenLoads(text: string | null): OpenLoads {
  try {
    const json = JSON.parse(text ?? 'null') as { ids?: unknown; active?: unknown } | null
    const ids = Array.isArray(json?.ids) ? [...new Set(json.ids.filter((x): x is string => typeof x === 'string'))] : []
    return typeof json?.active === 'string' ? { ids, active: json.active } : { ids }
  } catch {
    return { ids: [] }
  }
}

/** `set` with load `id` added and shown, the other open loads kept. */
export const withOpened = (set: OpenLoads, id: string): OpenLoads => ({
  ids: [...new Set([...set.ids, id])],
  active: id,
})

/** The load a link of another page chose to show, in this browser tab only (`sessionStorage`): it comes before a kept draft. */
const chosenLoadKey = 'chosenLoad'

/** The button and keys of a link's click. */
type Click = Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>

/** Adds load `id` to the workbench's open loads as the shown one; the workbench opens it on mounting. */
export function openOnWorkbench(id: string, click: Click) {
  try {
    const set = parseOpenLoads(localStorage.getItem(openLoadsKey))
    localStorage.setItem(openLoadsKey, openLoadsText(withOpened(set, id)))
    // a click that opens another tab or window leaves this tab's workbench as it was
    if (click.button === 0 && !(click.metaKey || click.ctrlKey || click.shiftKey || click.altKey))
      sessionStorage.setItem(chosenLoadKey, id)
  } catch {}
}

/** The load `openOnWorkbench` chose in this tab, forgotten once read so a later reload shows the load left open. */
export function takeChosenLoad(): string | undefined {
  try {
    const id = sessionStorage.getItem(chosenLoadKey) ?? undefined
    sessionStorage.removeItem(chosenLoadKey)
    return id
  } catch {
    return
  }
}

/** A stored load's id, name and saved time; the workbench checks the record when it opens it. */
export type RecentLoad = { id: string; name: string; saved: string }

/** The `count` loads of `values` (stored records as written) with the newest `saved` time. */
export function newestLoads(values: unknown[], count: number): RecentLoad[] {
  return values
    .flatMap((v) => {
      const r = v as { kind?: unknown; id?: unknown; name?: unknown; saved?: unknown } | null
      return r?.kind === 'load' && typeof r.id === 'string' && typeof r.name === 'string' && typeof r.saved === 'string'
        ? [{ id: r.id, name: r.name, saved: r.saved }]
        : []
    })
    .sort((a, b) => (a.saved < b.saved ? 1 : -1))
    .slice(0, count)
}

/** The three newest saved loads of the browser store. */
export const recentLoads = async () => newestLoads(await allRecords(), 3)

/** The name of the load the workbench shows, kept while it holds something (`localStorage` `shownLoad`): record pages offer to put a record into it. */
const shownLoadKey = 'shownLoad'
const shownCartridgeKey = 'shownLoadCartridge'

/** The shown load's name, undefined for none. */
export function readShownLoad(): string | undefined {
  try {
    return localStorage.getItem(shownLoadKey) || undefined
  } catch {
    return
  }
}

/** The shown load's catalogue cartridge id, undefined when none is set. */
export function readShownCartridge(): string | undefined {
  try {
    return localStorage.getItem(shownCartridgeKey) || undefined
  } catch {
    return
  }
}

/** Same-window event fired when the shown workbench load or cartridge changes. */
export const shownLoadEvent = 'shown-load-change'

/** Keeps `name` as the shown load's (and its catalogue cartridge id when set), or forgets them for an empty load. */
export function keepShownLoad(name: string | undefined, cartridge?: string | undefined) {
  const prevName = readShownLoad()
  const prevCartridge = readShownCartridge()
  const nextCartridge = name && cartridge ? cartridge : undefined
  try {
    if (name) localStorage.setItem(shownLoadKey, name)
    else localStorage.removeItem(shownLoadKey)
  } catch {}
  try {
    if (nextCartridge) localStorage.setItem(shownCartridgeKey, nextCartridge)
    else localStorage.removeItem(shownCartridgeKey)
  } catch {
    // a failed cartridge write must not leave a previous load's cartridge behind
    try {
      localStorage.removeItem(shownCartridgeKey)
    } catch {}
  }
  if (prevName !== readShownLoad() || prevCartridge !== readShownCartridge()) {
    try {
      window.dispatchEvent(new Event(shownLoadEvent))
    } catch {}
  }
}

/** The query of a record page's link that puts its record into the shown load instead of a new one. */
export const intoParam = 'into'
