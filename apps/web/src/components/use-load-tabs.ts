import type { LadderRecord, Load, UserRecord } from '@rangefoundry/schema'
import { useEffect, useReducer, useRef, useState } from 'react'
import { storedRecords } from '@/platform/user-store.ts'
import { useTranslation } from '../i18n/language.ts'
import type { Say } from '../i18n/translate.ts'
import {
  claimDraftKey,
  type DraftTab,
  draftEntries,
  dropAdopted,
  gatherDrafts,
  keepLoadDraft,
  lockClosed,
  renewDraftKey,
} from '../lib/load-draft.ts'
import { type LoadRecord, tabAfterClose, tabTitles } from '../lib/load-tabs.ts'
import { newId } from '../lib/new-id.ts'
import { nth } from '../lib/nth.ts'
import {
  intoParam,
  keepShownLoad,
  openLoadsKey,
  openLoadsText,
  parseOpenLoads,
  takeChosenLoad,
} from '../lib/open-loads.ts'
import { type LinkedRecords, linkedLoad, linkParams } from '../lib/query.ts'
import { namedKey, renamedKey } from '../lib/user-data.ts'
import { catalogueIdOf } from '../lib/variants.ts'
import { choiceDialog, loadUndo, offerUndo, withdrawUndo } from './confirm.tsx'
import type { FileState } from './file-menu.tsx'
import type { UseWorkbenchStateResult } from './use-workbench-load.ts'

/** The shown tab is the live workbench and its entry the one it was installed from; every other entry is a snapshot that `install` puts back. */
type Tab = {
  key: string
  /** Stable id for target sheets attached before Save; reused as the saved load id when saved. */
  draftId?: string | undefined
  /** The saved record the tab was installed from, if any. */
  recordId?: string | undefined
  /** Worded where it shows; undefined: a load with nothing set. */
  title?: Say | undefined
  /** The long name for the tooltip: cartridge, bullet, powder and charge; undefined: the title. */
  full?: Say | undefined
  /** The name the user typed or the record carries; undefined: the generated name. */
  custom?: string | undefined
  /** Undefined: a load with nothing chosen or typed, restored by `reset()`. */
  data?: Load | undefined
  outcome?: UseWorkbenchStateResult['outcome']
  baseline?: UseWorkbenchStateResult['baseline']
  /** The step records the store held when the tab's load was opened or saved; undefined when unknown. */
  ladderOpened?: readonly LadderRecord[] | undefined
  changed: boolean
  file?: FileState | undefined
  unsaved: boolean
}

/** The undo scope of a closed tab. */
const tabsUndo = 'tabs'
/** Keeps a fresh tab's draft id across reloads of this window (`sessionStorage`), isolated from other open windows. */
const blankDraftIdKey = 'workbenchBlankDraftId'

const readBlankDraftId = (scope: string): string | undefined => {
  if (!scope) return
  try {
    return sessionStorage.getItem(`${blankDraftIdKey}:${scope}`) || undefined
  } catch {
    return
  }
}

const writeBlankDraftId = (scope: string, id: string | undefined) => {
  if (!scope) return
  try {
    if (id) sessionStorage.setItem(`${blankDraftIdKey}:${scope}`, id)
    else sessionStorage.removeItem(`${blankDraftIdKey}:${scope}`)
  } catch {}
}

let counter = 0
const newKey = () => `tab-${++counter}`
const blank = (): Tab => ({ key: newKey(), changed: false, unsaved: false })

/** A saved load as an installable tab: its file state reads "<name> (browser)", as a saved record of the Open menu. */
const savedTab = (r: LoadRecord): Tab => ({
  key: newKey(),
  recordId: r.id,
  title: () => r.name,
  custom: r.name,
  data: r.data,
  changed: false,
  unsaved: false,
  file: {
    id: r.id,
    known: r.saved,
    saved: { file: `${r.name} (browser)`, json: namedKey(r.data, r.name) },
    unsaved: false,
  },
})

/** A draft kept in this browser, as unsaved work: a saved load's draft keeps that load's file state. */
const draftTab = (d: DraftTab): Tab => ({
  key: newKey(),
  draftId: d.draftId,
  recordId: d.file.id,
  title: () => d.name,
  custom: d.custom,
  data: d.data,
  changed: d.changed,
  unsaved: true,
  file: { ...d.file, unsaved: true },
})

/** The records of a record page's link into the open load (`into=open`), undefined for any other address. */
function intoOpenLoad() {
  const query = new URLSearchParams(window.location.search)
  const link = linkedLoad(query)
  return query.get(intoParam) === 'open' && link?.kind === 'records' ? link : undefined
}

/** Whether the URL asks for a load of its own, which then is the shown one; a result tab alone (`tab`) asks for none. */
const urlAsksForLoad = () =>
  [...new URLSearchParams(window.location.search).keys()].some((k) => k !== 'tab') ||
  window.location.hash.startsWith('#record=') ||
  linkParams(window.location).has('units')

/** The open loads: the tabs, switching, opening saved loads and the stored open set. */
export function useLoadTabs(load: UseWorkbenchStateResult) {
  const { t } = useTranslation()
  const [tabs, setTabs] = useState<Tab[]>(() => [blank()])
  const [active, setActive] = useState(() => nth(tabs, 0).key)
  /** Whether the shown load has unsaved changes (the File menu reports it). */
  const [unsaved, setUnsaved] = useState(false)
  const [restored, setRestored] = useState(false)
  /** The browser refused the draft: leaving asks again, as nothing would keep the changes. */
  const [draftFailed, setDraftFailed] = useState(false)
  /** This tab's draft key, and the drafts of closed tabs it took over, removed once its own holds every restored draft tab. */
  const draftKey = useRef('')
  const adopted = useRef<[string, string][]>([])
  const restoredTabs = useRef<ReadonlySet<string>>(new Set())
  const fileId = load.fileMenu.current?.id()
  const live = useRef({ load, tabs, active, unsaved })
  live.current = { load, tabs, active, unsaved }
  /** A Save of Save and close is under way, settled when it ends: the File menu writes its result into the load shown, so no other load is shown meanwhile. */
  const saving = useRef<Promise<void>>(undefined)
  /** The saved load of the closed tab that Undo opens again, whose rename or delete withdraws the Undo. */
  const undoRecord = useRef<string>(undefined)

  const titles = tabTitles(tabs.map((tb) => (tb.key === active ? load.name : (tb.title?.(t) ?? t('New load')))))
  /** Waiters for the next committed render, so the File menu and `live` hold what the last update set. */
  const committed = useRef<(() => void)[]>([])
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    for (const done of committed.current.splice(0)) done()
  })
  const nextCommit = () => new Promise<void>((done) => committed.current.push(done))
  const afterCommit = () => {
    const next = nextCommit()
    rerender()
    return next
  }

  function snapshot(): Tab {
    const { load, tabs, active, unsaved } = live.current
    const menu = load.fileMenu.current
    const tb = tabs.find((x) => x.key === active) ?? nth(tabs, 0)
    return {
      key: tb.key,
      draftId: tb.draftId,
      recordId: menu?.id(),
      title: load.nameSay,
      full: load.fullNameSay,
      custom: load.customName,
      data: load.fresh ? undefined : load.fileData,
      outcome: load.outcome,
      baseline: load.baseline,
      ladderOpened: load.ladderOpened.current,
      changed: load.changed,
      file: menu?.snapshot(),
      unsaved,
    }
  }

  /** Puts `tab` on the workbench: its load, its File menu state and its result. */
  function install(tab: Tab) {
    const { load } = live.current
    withdrawUndo(loadUndo)
    if (tab.data) load.onOpenFile(tab.data, tab.custom)
    else load.reset()
    // the tab's data holds its edits, not what the store held; a tab without edits holds what it held
    if (tab.data)
      load.ladderOpened.current = tab.ladderOpened ?? (tab.unsaved ? undefined : (tab.data.ladderRecords ?? []))
    load.fileMenu.current?.restore(tab.file ?? { unsaved: false })
    load.restoreResult(tab.outcome, tab.changed, tab.baseline)
    setActive(tab.key)
    setUnsaved(tab.unsaved)
  }

  const replace = (ts: Tab[], tab: Tab) => ts.map((tb) => (tb.key === tab.key ? tab : tb))

  function switchTo(key: string) {
    const target = live.current.tabs.find((tb) => tb.key === key)
    if (!target || key === live.current.active || saving.current) return
    const current = snapshot()
    setTabs((ts) => replace(ts, current))
    install(target)
  }

  /** Adds `tab` and shows it, false while a save holds the shown load; a shown load with nothing in it is replaced instead. */
  function add(tab: Tab) {
    if (saving.current) return false
    const { load, unsaved, active } = live.current
    const current = snapshot()
    const empty = load.fresh && !unsaved && !current.recordId
    setTabs((ts) => (empty ? ts.filter((tb) => tb.key !== active) : replace(ts, current)).concat(tab))
    install(tab)
    return true
  }

  const newTab = () => add(blank())

  /** The open tab that holds saved load `id`. */
  function holding(id: string) {
    const { tabs, active, load } = live.current
    return tabs.find((tb) => (tb.key === active ? load.fileMenu.current?.id() === id : tb.recordId === id))
  }

  /** A saved load: its own tab, or that tab when it is open. */
  function openRecord(record: LoadRecord) {
    const open = holding(record.id)
    if (open) return switchTo(open.key)
    add(savedTab(record))
  }

  /** Saves tab `key` with the File menu's Save, which writes the shown load: a load behind it is shown first, and again the one shown before when Save fails. */
  async function saveTab(key: string): Promise<{ saved: boolean; back?: string | undefined }> {
    const back = key === live.current.active ? undefined : live.current.active
    if (back) {
      switchTo(key)
      await afterCommit()
    }
    // a record still loading has not yet cleared what it replaces (a picked bullet's typed BC)
    while (live.current.load.recordsPending) await nextCommit()
    // the user may have moved on while the records loaded, or confirmed another Save and close: Save would write that load, or twice
    if (live.current.active !== key || saving.current) return { saved: false }
    let ended = () => {}
    saving.current = new Promise<void>((done) => {
      ended = done
    })
    let saved = false
    try {
      saved = (await live.current.load.fileMenu.current?.save()) === true
      // the snapshot for Undo must hold the saved state
      await afterCommit()
    } finally {
      saving.current = undefined
      ended()
    }
    if (!saved && back) switchTo(back)
    return { saved, back }
  }

  /** Closes tab `key`, after Save or a yes to dropping its unsaved changes; Undo opens it again in its place. */
  async function close(key: string) {
    // a close during a save would install another tab before the save ends
    if (saving.current) return
    const { tabs, active, unsaved } = live.current
    const tab = tabs.find((tb) => tb.key === key)
    if (!tab || tabs.length < 2) return
    const title = titles[tabs.indexOf(tab)] ?? ''
    /** The tab shown before a Save switched to the closing one, shown again after. */
    let back: string | undefined
    if (key === active ? unsaved : tab.unsaved) {
      const choice = await choiceDialog({
        title: t('Close {title}?', { title }),
        message: t('It has changes that are not saved.'),
        confirmLabel: t('Save and close'),
        alternativeLabel: t('Close without saving'),
      })
      if (!choice || saving.current) return
      if (choice === 'confirm') {
        const done = await saveTab(key)
        if (!done.saved) return
        // an edit made while the write ran is not in the saved copy: the tab stays open with it
        if (live.current.load.fileMenu.current?.snapshot().unsaved) return
        back = done.back
      }
    }
    const keys = live.current.tabs.map((tb) => tb.key)
    const at = keys.indexOf(key)
    const shown = key === live.current.active
    const closed = shown ? snapshot() : live.current.tabs.find((tb) => tb.key === key)
    if (!closed || at < 0) return
    const next = live.current.tabs.find((tb) => tb.key === (back ?? tabAfterClose(keys, key)))
    if (shown && !next) return
    setTabs((ts) => ts.filter((tb) => tb.key !== key))
    if (shown && next) install(next)
    undoRecord.current = closed.recordId
    offerUndo(
      (t) => t('Closed {title}.', { title }),
      () => reopen(closed, at),
      tabsUndo,
    )
  }

  /** A closed tab back at index `at`, shown. A tab that opened its saved load since: without edits it gives way to a closed draft; with edits the draft comes back as new unsaved work beside it; a closed tab without edits shows that tab instead. */
  function reopen(tab: Tab, at: number) {
    // Undo during a save waits for it to end, then for the close that follows it
    if (saving.current) {
      void saving.current.then(afterCommit).then(() => reopen(tab, at))
      return
    }
    const { active, unsaved } = live.current
    const open = tab.recordId ? holding(tab.recordId) : undefined
    if (open && !tab.unsaved) return switchTo(open.key)
    const edited = open !== undefined && (open.key === active ? unsaved : open.unsaved)
    const back: Tab = edited
      ? { ...tab, recordId: undefined, draftId: newId(), file: { initial: '', unsaved: true } }
      : tab
    const current = snapshot()
    setTabs((ts) => {
      const rest = replace(ts, current).filter((tb) => tb.key !== tab.key && (edited || tb.key !== open?.key))
      return [...rest.slice(0, at), back, ...rest.slice(at)]
    })
    install(back)
  }

  /** Moves tab `key` to index `to`; each tab keeps its load and draft. */
  function move(key: string, to: number) {
    setTabs((ts) => {
      const tab = ts.find((tb) => tb.key === key)
      if (!tab) return ts
      const rest = ts.filter((tb) => tb.key !== key)
      const at = Math.max(0, Math.min(to, rest.length))
      return [...rest.slice(0, at), tab, ...rest.slice(at)]
    })
  }

  /** A saved load was deleted from the browser: its tab goes, or the shown load becomes unsaved work. */
  function deleted(id: string) {
    if (undoRecord.current === id) withdrawUndo(tabsUndo)
    setTabs((ts) => ts.filter((tb) => tb.key === live.current.active || tb.recordId !== id))
    const menu = live.current.load.fileMenu.current
    if (menu?.id() === id) menu.restore({ initial: '', unsaved: true })
  }

  /** A saved load was renamed in the list: the tab that holds it takes the name, the name is no change. */
  function renamed(id: string, name: string) {
    // an Undo would bring the closed tab back under its old name
    if (undoRecord.current === id) withdrawUndo(tabsUndo)
    const { load, active } = live.current
    const menu = load.fileMenu.current
    if (menu?.id() === id) {
      load.setCustomName(name)
      menu.rename(name)
    }
    setTabs((ts) =>
      ts.map((tb) => {
        if (tb.key === active || tb.recordId !== id) return tb
        const saved = tb.file?.saved
        return {
          ...tb,
          title: () => name,
          custom: name,
          file: tb.file && {
            ...tb.file,
            saved: saved && { ...saved, json: renamedKey(saved.json, name) },
          },
        }
      }),
    )
  }

  // an Undo of the shown load would write it over the record opened in its place
  useEffect(() => {
    if (fileId) withdrawUndo(loadUndo)
  }, [fileId])

  // a record opened into the shown tab (File menu) leaves no second tab for it
  useEffect(() => {
    if (!fileId) return
    setTabs((ts) =>
      ts.some((tb) => tb.key !== active && tb.recordId === fileId)
        ? ts.filter((tb) => tb.key === active || tb.recordId !== fileId)
        : ts,
    )
  }, [fileId, active])

  // the open set of saved loads, reopened on the next visit
  useEffect(() => {
    if (!restored) return
    const ids = tabs.flatMap((tb) => {
      const id = tb.key === active ? fileId : tb.recordId
      return id ? [id] : []
    })
    try {
      localStorage.setItem(
        openLoadsKey,
        openLoadsText({ ids, active: fileId && ids.includes(fileId) ? fileId : undefined }),
      )
    } catch {}
  }, [restored, tabs, active, fileId])

  // the open loads with unsaved changes, kept as a draft in this browser apart from saved loads and files
  useEffect(() => {
    if (!restored) return
    const now = snapshot()
    const shownName = live.current.load.name
    let unwritten = false
    const kept = tabs.flatMap((tb): (DraftTab & { shown: boolean })[] => {
      const shown = tb.key === active
      const x = shown ? now : tb
      if (x.unsaved && !x.data && restoredTabs.current.has(tb.key)) unwritten = true
      if (!x.unsaved || !x.data) return []
      const { unsaved: _, handle: __, ...file } = x.file ?? { unsaved: false }
      const name = shown ? shownName : (x.title?.(t) ?? '')
      return [{ draftId: x.draftId, name, custom: x.custom, data: x.data, file, changed: x.changed, shown }]
    })
    keepShownLoad(
      live.current.load.fresh ? undefined : shownName,
      live.current.load.fresh ? undefined : now.data?.cartridge ? catalogueIdOf(now.data.cartridge) : undefined,
    )
    const shownAt = kept.findIndex((x) => x.shown)
    // no key: the restore failed before it claimed one, and nothing keeps the changes
    const written =
      draftKey.current !== '' &&
      keepLoadDraft(draftKey.current, {
        tabs: kept.map(({ shown: _, ...x }) => x),
        active: shownAt,
      })
    if (written && !unwritten) {
      dropAdopted(adopted.current)
      adopted.current = []
    }
    setDraftFailed(!written && kept.length > 0)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the snapshot reads the shown load
  }, [restored, tabs, active, unsaved, load.fileData, load.customName, load.name, fileId])

  // reload and close ask while a load behind the shown one has unsaved changes the browser does not keep
  const behind = draftFailed && tabs.some((tb) => tb.key !== active && tb.unsaved)
  useEffect(() => {
    if (!behind) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [behind])

  /** A record page's records into the load just restored, else into a new load; the address forgets them, so a reload puts nothing in again. */
  function putInto(into: LinkedRecords, restoredShown: boolean) {
    const { load } = live.current
    if (restoredShown) void load.putLinked(into)
    else load.newLoadWith(into)
    window.history.replaceState(window.history.state, '', window.location.pathname)
  }

  // the saved loads of the last visit: the stored one shown when the URL asks for nothing
  useEffect(() => {
    let alive = true
    // read now: the share link removes its fragment soon after mounting
    const into = intoOpenLoad()
    const asks = !into && urlAsksForLoad()
    let stored = parseOpenLoads(null)
    try {
      stored = parseOpenLoads(localStorage.getItem(openLoadsKey))
    } catch {}
    const chosen = takeChosenLoad()
    const restore = async () => {
      // the drafts open without the saved loads when the store does not answer
      const [key, { records }] = await Promise.all([
        claimDraftKey(),
        storedRecords().catch(() => ({ records: [] as UserRecord[] })),
      ])
      const closed = await lockClosed(draftEntries().flatMap(([k]) => (k === key ? [] : [k])))
      // read again once locked: a closing tab may have written its last change meanwhile
      const gathered = gatherDrafts(draftEntries(), key, closed)
      return { key: gathered.ownKept ? await renewDraftKey() : key, records, gathered }
    }
    restore()
      .then(({ key, records, gathered }) => {
        if (!alive) return
        draftKey.current = key
        adopted.current = gathered.adopted
        const draft = gathered.draft
        const drafts = (draft?.tabs ?? []).map(draftTab)
        restoredTabs.current = new Set(drafts.map((d) => d.key))
        const draftShown = drafts[draft?.active ?? 0]
        // a saved load with a draft opens as the draft, in the saved load's place
        const reopened = stored.ids.flatMap((id) => {
          const r = records.find((x): x is LoadRecord => x.kind === 'load' && x.id === id)
          return r ? [drafts.find((d) => d.recordId === id) ?? savedTab(r)] : []
        })
        const saved = reopened.concat(drafts.filter((d) => !reopened.includes(d)))
        // an unsaved load has no id: no stored id stands for it
        const savedLoad = (id?: string) => (id ? saved.find((tb) => tb.recordId === id) : undefined)
        const shownNow = savedLoad(chosen) ?? draftShown ?? savedLoad(stored.active)
        const { load, unsaved, tabs } = live.current
        const untouched = load.fresh && !unsaved && tabs.length === 1 && !load.fileMenu.current?.id()
        if (saved.length > 0) {
          if (shownNow && untouched && !asks) {
            setTabs(saved)
            install(shownNow)
          } else setTabs((ts) => [...ts, ...saved])
        }
        if (into) putInto(into, Boolean(shownNow && untouched))
        setRestored(true)
      })
      .catch(() => {
        if (into) putInto(into, false)
        setRestored(true)
      })
    return () => {
      alive = false
    }
  }, [])

  // every unsaved tab gets a stable client-side draft id; resetting a saved load on the same tab rotates it, while tab switches keep each tab's id
  const prev = useRef<{ active: string; fileId: string | undefined }>({ active, fileId })
  useEffect(() => {
    const sameTab = prev.current.active === active
    const resetFromSaved = sameTab && prev.current.fileId !== undefined && fileId === undefined
    prev.current = { active, fileId }
    if (!restored || fileId) return
    const scope = draftKey.current
    setTabs((ts) =>
      ts.some((tb) => tb.key === active && (resetFromSaved || !tb.draftId))
        ? ts.map((tb) => {
            if (tb.key !== active || !(resetFromSaved || !tb.draftId)) return tb
            const nextId = resetFromSaved ? newId() : (readBlankDraftId(scope) ?? newId())
            if (resetFromSaved) writeBlankDraftId(scope, undefined)
            return { ...tb, draftId: nextId }
          })
        : ts,
    )
  }, [restored, active, fileId])

  const activeTab = tabs.find((tb) => tb.key === active)
  // keep the blank tab's draft id across reload while fresh; forget once it holds load data or is saved
  useEffect(() => {
    if (!restored) return
    const scope = draftKey.current
    if (load.fresh && !fileId && activeTab?.draftId) writeBlankDraftId(scope, activeTab.draftId)
    else if (!load.fresh || fileId) writeBlankDraftId(scope, undefined)
  }, [restored, load.fresh, fileId, activeTab?.draftId])

  return {
    items: tabs.map((tb, i) => ({
      key: tb.key,
      title: nth(titles, i),
      full: tb.key === active ? load.fullName : (tb.full ?? tb.title)?.(t),
      active: tb.key === active,
      unsaved: tb.key === active ? unsaved : tb.unsaved,
      outcome: tb.key === active ? load.outcome : tb.outcome,
      records: tb.key === active ? load.ladderRecords : (tb.data?.ladderRecords ?? []),
    })),
    close,
    move,
    deleted,
    renamed,
    rename: load.setCustomName,
    generated: load.generated,
    newTab,
    openRecord,
    setUnsaved,
    switchTo,
    /** Unsaved changes are kept as a draft in this browser. */
    drafted: !draftFailed,
    /** Stable draft id of the active unsaved tab, reused as the saved load id on Save. */
    draftId: activeTab?.draftId,
    /** Load id for target sheets and shot groups: saved id or the active draft's stable id. */
    groupLoadId: fileId ?? activeTab?.draftId,
    openIds: tabs.flatMap((tb) => {
      const id = tb.key === active ? fileId : tb.recordId
      return id ? [id] : []
    }),
  }
}
