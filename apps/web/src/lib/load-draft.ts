import { type Load, load } from '@rangefoundry/schema'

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

export const loadDraftKey = 'loadDraft'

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
export function parseLoadDraft(stored: string | null): LoadDraft | undefined {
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

/** Writes `draft`, or removes it when no open load has unsaved changes; false when the browser refused. */
export function keepLoadDraft(draft: LoadDraft): boolean {
  try {
    if (draft.tabs.length === 0) localStorage.removeItem(loadDraftKey)
    else localStorage.setItem(loadDraftKey, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}
