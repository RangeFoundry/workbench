import { useLingui } from '@lingui/react'
import { Button } from '@mantine/core'
import { useElementSize, useMediaQuery, useMergedRef } from '@mantine/hooks'
import {
  type CalibrationReference,
  type GroupFace,
  maxUserDataBytes,
  photoFitsFile,
  photoTypes,
  type SessionRecord,
  type SheetNote,
  type ShotGroup,
  type TargetSheet,
  type TargetSheetRecord,
  targetSheet,
  type UserRecord,
} from '@rangefoundry/schema'
import { Image as ImageIcon, Target } from 'lucide-react'
import { useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { z } from 'zod'
import { useAddress } from '@/platform/page-host.tsx'
import {
  deletePhoto,
  deleteRecord,
  putPhoto,
  putRecordIf,
  putRecords,
  requestPersistentStorage,
  storageFailure,
  storedPhoto,
  storedPhotoIds,
  storedRecord,
  storedRecords,
} from '@/platform/user-store.ts'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish, ungrouped } from '../i18n/lingui.ts'
import { translateMessage } from '../lib/core-messages.ts'
import { errorText } from '../lib/error-text.ts'
import { isFaceId } from '../lib/face-records.ts'
import { calibrateSheetOnFace, calibrateSheetOnObject, withoutBulls } from '../lib/face-sheet.ts'
import { clickOptions, freeId } from '../lib/firearm.ts'
import { editHistory, historyOf, pushHistory, redo, undo } from '../lib/history.ts'
import { ladderImpact } from '../lib/ladder-impact.ts'
import { newId } from '../lib/new-id.ts'
import { shortcutMatches } from '../lib/shortcuts.ts'
import { editFailureMessage, storageFailureMessage } from '../lib/storage-failure-text.ts'
import {
  frameOf,
  type KnownSize,
  ladderExtremeSpreads,
  rebase,
  referenceOf,
  turnSheet,
  viewToTarget,
  withGroup,
  withoutRegions,
} from '../lib/target-editor.ts'
import type { Point } from '../lib/target-geometry.ts'
import { formatQuantity, withUnit } from '../lib/units.ts'
import { canonicalJson } from '../lib/user-data.ts'
import { keptCopy, keptNote } from '../lib/waiting-copies.ts'
import englishMessages from '../locales/en/components/target-editor.json' with { type: 'json' }
import { confirmDialog, offered, offerUndo } from './confirm.tsx'
import { focusIfLost } from './focus-back.ts'
import { useHoleDetection } from './hole-detection.tsx'
import { usePopoverReturn } from './popover-return.ts'
import { useFocusedHelp } from './property-grid.tsx'
import { useSheetReport } from './report-host.ts'
import { scoredOnly, scoreLine, shotText, useRingScoring } from './ring-scoring.tsx'
import { useScrollFocus } from './scroll-region.tsx'
import { useShortcuts, useSingleKeys } from './shortcuts.tsx'
import { type Overlay, type Selection, TargetCanvas, type Tool, toolPoints } from './target-canvas.tsx'
import { Body, SheetPageBar } from './target-editor-layout.tsx'
import {
  activeGroupOf,
  blank,
  defaultOverlays,
  discardFile,
  dropCopy,
  dropOrphans,
  dropUnusedPhoto,
  type Ed,
  editorStyle,
  hintOf,
  isBlank,
  isCompact,
  isPhone,
  isUnscaled,
  keepCopies,
  keptOf,
  lastSheet,
  linkedFace,
  type Orphan,
  overlayKey,
  overlaysOf,
  ownShortcuts,
  type Photo,
  panelOf,
  photoOf,
  putBack,
  type RefKind,
  readOverlays,
  refNames,
  rememberSheet,
  restoreWaiting,
  rootAttrs,
  type SayStatus,
  type Status,
  shotWindowOf,
  shownPhoto,
  statsOf,
  toolHintOf,
  trainingOf,
  useSheetPrintEvents,
  type WaitingRecord,
} from './target-editor-state.ts'
import { editModes, Toolbar, toolbarKeys } from './target-editor-toolbar.tsx'
import { ExportMenu, StatsBlock, type StillCanvas, type ViewRef } from './target-export.tsx'
import { NotesLayer, NotesPanel } from './target-notes.tsx'
import { type LoadSummary, printTargetSheet, TargetPrint } from './target-print.tsx'
import { useUnits } from './units-settings.tsx'

loadEnglish(englishMessages)

/** Saved on every change; on `/groups` every sheet, in the workbench tab those of the saved load `load`, each group linked to a ladder step and a chart of size against charge. */
export function TargetEditor({
  load,
  charges,
  stepLabels,
  step,
  sessions,
  slopeAt,
  bulletDiameter,
  optic,
  expand,
  summary,
  heading,
  stored: storedTick,
}: {
  /** Id of the saved load (workbench); the sheets of that load only. */
  load?: string | undefined
  /** Charge of each ladder step of the load, kg. */
  charges?: number[] | undefined
  /** Each ladder step as the workbench names it, relative to the main charge. */
  stepLabels?: string[] | undefined
  /** Index of the ladder step shown in the workbench; new groups take it. */
  step?: number | undefined
  /** The load's chronograph sessions: the strings a ladder group's shots can be linked to. */
  sessions?: SessionRecord[] | undefined
  /** The drop slope at a distance, m per m/s (`useDropSlope`): the point of impact per charge. */
  slopeAt?: ((distance: number) => number | undefined) | undefined
  /** Bullet diameter of the load, m: the marker of a new sheet. */
  bulletDiameter?: number | undefined
  /** The optic of the workbench's firearm, for the clicks to the point of aim. */
  optic?: { label: string; click: number } | undefined
  /** Compact (the target and the key readouts) until expanded over the workbench; `onChange` switches. */
  expand?: { expanded: boolean; onChange: (expanded: boolean) => void }
  /** The workbench's load and its simulated velocities, for the print sheet. */
  summary?: LoadSummary | undefined
  /** Shows the page heading (`/groups`) with the File menu of the open sheet beside it. */
  heading?: true | undefined
  /** Counts the page's File menu writes to the browser store (workbench Import, Replace). */
  stored?: number
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { system } = useUnits()
  const address = useAddress()
  /** The distance of a new sheet: 100 of the display unit (100 yd or 100 m), held in m. */
  const newDistance = useRef(0)
  newDistance.current = system.range.toSi(100)
  const [sheets, setSheets] = useState<TargetSheetRecord[]>([])
  // the id is set on mount (`create` or `open`): no clock or random value during the prerender
  const [meta, setMeta] = useState({
    id: '',
    name: i18n._({
      id: 'targetEditor.targetSheetN',
      message: 'Target sheet {n, decimal}',
      values: { n: 1 },
    }),
  })
  const [h, setH] = useState(() => historyOf(blank(load, bulletDiameter, newDistance.current, i18n)))
  const sheet = h.present
  // the Report issue boxes of /groups, not of the workbench tab
  useSheetReport(heading === undefined ? undefined : sheet)
  /** The File menu compares the sheet as JSON: after the edits of a drag, not during them. */
  const fileData = useDeferredValue(sheet)
  /** The sheet and name as opened, created or last saved: saved again only once they differ. */
  const opened = useRef<{ data: TargetSheet; name: string }>({ data: sheet, name: '' })
  /** The sheet and name shown now, for a store read that finishes later. */
  const showing = useRef({ data: sheet, name: meta.name })
  showing.current = { data: sheet, name: meta.name }
  const [stored, setStored] = useState(false)
  /** The browser store refused the last save; the next save that lands clears it. */
  const [saveFailed, setSaveFailed] = useState(false)
  const [photo, setPhoto] = useState<Photo | 'missing'>()
  const [active, setActive] = useState<string | undefined>(sheet.groups[0]?.id)
  const [selected, setSelected] = useState<Selection[]>([])
  const [tool, setTool] = useState<Tool>('select')
  const [pending, setPending] = useState<Point[]>([])
  const [refKind, setRefKind] = useState<RefKind>('line')
  const [known, setKnown] = useState<KnownSize>({})
  /** The browser's last overlay choice: the switches of a sheet without its own. */
  const [browserOverlays, setBrowserOverlays] = useState(defaultOverlays)
  const [noteSel, setNoteSel] = useState<string>()
  const noteFields = useRef(new Map<string, HTMLTextAreaElement>())
  /** The view the canvas shows, for the exports and the print. */
  const view: ViewRef = useRef(undefined)
  const [printBox, setPrintBox] = useState<{ x: number; y: number; w: number; h: number }>()
  const printPhoto = useRef<HTMLImageElement>(null)
  // undo and redo are this editor's own keys (`onKeyDown`)
  useShortcuts(ownShortcuts(heading !== undefined))
  useSheetPrintEvents(heading, view, setPrintBox)
  const [filter, setFilter] = useState({ contrast: 1, darken: 0 })
  /** The last message; an alert (a failure or a limit) shows over a tool's hint. */
  const [status, setStatus] = useState<Status>({ alert: false })
  const say: SayStatus = useCallback((text, alert = false, lead = false) => setStatus({ text, alert, lead }), [])
  // a routine message goes after a while: it sits over the target; an alert stays until the next
  useEffect(() => {
    if (!status.text || status.alert) return
    const t = setTimeout(() => setStatus((x) => (x === status ? { alert: false } : x)), 8000)
    return () => clearTimeout(t)
  }, [status])
  /** Why the browser store could not be read: nothing is saved then. */
  const [storeError, setStoreError] = useState<{ reason: string }>()
  /** The records whose optics give the click options, worded where they show. */
  const [optics, setOptics] = useState<UserRecord[]>([])
  const options = useMemo(() => clickOptions(optics, t), [optics, t])
  const [opticChoice, setOpticChoice] = useState('')
  const [side, setSide] = useState<string | null>('groups')
  const coarse = useMediaQuery('(pointer: coarse)')
  const { ref: sized, width } = useElementSize<HTMLDivElement>()
  const root = useRef<HTMLDivElement>(null)
  const rootRef = useMergedRef(sized, root)
  const wide = width >= 928
  const uid = useId()
  /** The toolbar popovers: Photo, Calibrate, Overlays; one open at a time. */
  const [pop, setPop] = useState<'photo' | 'calibrate' | 'overlays'>()
  // a toolbar popover closed: the routine message of what was done in it goes too; an alert stays
  const poppedUp = useRef(pop)
  useEffect(() => {
    if (poppedUp.current && !pop) setStatus((x) => (x.alert ? x : { alert: false }))
    poppedUp.current = pop
  }, [pop])
  const [renaming, setRenaming] = useState(false)
  const [shotsOpen, setShotsOpen] = useState(true)
  /** The phone's bottom sheet: open or only its summary strip. */
  const [sheetOpen, setSheetOpen] = useState(false)
  /** The scroll of the shot table, for the rows in view of a long group. */
  const [shotScroll, setShotScroll] = useState({ top: 0, height: 400 })
  const shotScroller = useRef<HTMLDivElement>(null)
  /** The help of the focused field (label and description), shown on the canvas. */
  const { help, onFocus, onBlur } = useFocusedHelp()
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const dragKey = useRef(0)
  /** The translator of this render, for the save callbacks that outlive it. */
  const tNow = useRef(t)
  tNow.current = t
  /** The Lingui instance of this render, read the same way. */
  const i18nNow = useRef(i18n)
  i18nNow.current = i18n
  /** The save of the last edit while it waits for the debounce. */
  const pendingSave = useRef<(() => void) & { record?: () => WaitingRecord }>(undefined)
  /** Saves started and not yet landed, by sheet id: copied too when the page goes. */
  const inFlight = useRef(new Map<string, WaitingRecord>())
  /** The `saved` of each sheet as this editor last read or wrote it: a save writes only over that. */
  const bases = useRef(new Map<string, string | undefined>())
  const flush = () => pendingSave.current?.()
  /** The sheet shown now, for a photo read that finishes after a switch. */
  const shown = useRef(meta.id)
  shown.current = meta.id
  /** The photo of the sheet shown now, for a photo read that finishes after an edit. */
  const photoNow = useRef(sheet.photo)
  photoNow.current = sheet.photo
  /** Replaced or removed photos, deleted once their sheet is saved without them or deleted. */
  const orphans = useRef<Orphan[]>([])
  /** The undo notice of the last group delete, joined by a delete while it shows. */
  const groupUndo = useRef<{ n: number; undo: () => void; names: string[] }>(undefined)

  const frame = useMemo(() => frameOf(sheet), [sheet])
  const group = activeGroupOf(sheet, active)
  const scrollFocus = useScrollFocus(
    i18n._({
      id: 'targetEditor.shotsOf',
      message: 'Shots of {name}',
      values: { name: group?.name ?? '' },
    }),
    shotScroller,
  )

  useEffect(() => setBrowserOverlays(readOverlays()), [])
  const overlays = overlaysOf(sheet, browserOverlays)

  /** An edit as one undo step; `key` joins a run of edits of one field into one step. */
  const apply = (f: (s: TargetSheet) => TargetSheet, key?: string) =>
    setH((x) => {
      const next = f(x.present)
      if (next === x.present) return x
      return key ? editHistory(x, next, key) : pushHistory(x, next)
    })
  /** A calibration edit: shots and points of aim stay on their photo points. */
  const applyCal = (f: (s: TargetSheet) => TargetSheet, key?: string) => apply((s) => rebase(s, f(s)), key)
  const onGroup = (f: (g: ShotGroup) => ShotGroup, key?: string) =>
    group && apply((s) => withGroup(s, group.id, f), key)
  /** A switch kept with the sheet and as the browser's choice for sheets without their own. */
  const toggleOverlay = (o: Overlay, on: boolean) => {
    const next = { ...overlays, [o]: on }
    apply((s) => ({ ...s, overlays: next }), 'overlays')
    setBrowserOverlays(next)
    try {
      localStorage.setItem(overlayKey, JSON.stringify(next))
    } catch {}
  }
  const notes = sheet.notes ?? []
  const onNote = (id: string, f: (n: SheetNote) => SheetNote | undefined, key?: string) =>
    apply((s) => {
      const next = (s.notes ?? []).flatMap((n) => {
        if (n.id !== id) return [n]
        const m = f(n)
        return m ? [m] : []
      })
      const { notes: _, ...rest } = s
      return next.length ? { ...rest, notes: next } : rest
    }, key)
  const addNote = () => {
    if (!frame) return
    // right of the group's shots, level with its top, so it covers none
    const pts = group?.shots.filter((x) => !x.excluded) ?? []
    const at = pts.length
      ? { x: Math.max(...pts.map((p) => p.x)), y: Math.max(...pts.map((p) => p.y)) }
      : (group?.aim ?? { x: 0, y: 0 })
    const id = freeId(
      'n',
      notes.map((n) => n.id),
    )
    const note: SheetNote = {
      id,
      x: at.x + 0.005,
      y: at.y + 0.005,
      text: '{name}: ES {extremeSpread.length}, {extremeSpread.moa}',
      ...(group && { group: group.id }),
    }
    apply((s) => ({ ...s, notes: [...(s.notes ?? []), note] }))
    setNoteSel(id)
    requestAnimationFrame(() => noteFields.current.get(id)?.focus())
  }
  const editNote = (id: string) => {
    setNoteSel(id)
    setSide('notes')
    // on a phone the panels are in the bottom sheet
    setSheetOpen(true)
    requestAnimationFrame(() => noteFields.current.get(id)?.focus())
  }
  const detect = useHoleDetection({
    sheet,
    sheetId: meta.id,
    frame,
    group,
    photo: shownPhoto(photo),
    bullet: bulletDiameter,
    // a run or a tap on an amber mark removes shots: a selection by index would land on another shot
    onGroup: (f, key) => {
      setSelected([])
      onGroup(f, key)
    },
    onTurn: (angle, key) => {
      const size = shownPhoto(photo)
      if (size) apply((s) => turnSheet(s, size, angle), key)
    },
    openCalibrate: () => setPop('calibrate'),
    onFace: (found) => applyCal((s) => calibrateSheetOnFace(s, group?.id, found, score.scope)),
    onObject: (object) => applyCal((s) => calibrateSheetOnObject(s, object)),
    say,
    tool,
    startTool,
  })
  const score = useRingScoring({
    sheet,
    frame,
    group,
    bullet: bulletDiameter ?? sheet.markerDiameter,
    rings: overlays.rings,
    onGroup,
    onReference: pushReference,
    say,
    tool,
    startTool,
  })
  /** The score of group `id` when it has one; undefined while the face loads or without it. */
  const scored = (id: string) => scoredOnly(score.of(id))

  function open(r: TargetSheetRecord) {
    flush()
    setMeta({ id: r.id, name: r.name })
    opened.current = { data: r.data, name: r.name }
    bases.current.set(r.id, r.saved)
    setH(historyOf(r.data))
    setStored(true)
    setSaveFailed(false)
    setActive(r.data.groups[0]?.id)
    setSelected([])
    setNoteSel(undefined)
    setTool('select')
    setPending([])
    // the same photo (a copy, a replaced sheet) stays: its effect does not run again
    if (r.data.photo !== photoNow.current) setPhoto(undefined)
    rememberSheet(r.id)
  }

  /** A new sheet; `face`: the id of the target face its first group is scored on. */
  function create(list = sheets, face?: GroupFace) {
    flush()
    // the units and the language may be read after the mount that calls this, so the refs hold the current ones
    const i18n = i18nNow.current
    const empty = blank(load, bulletDiameter, newDistance.current, i18n, charges ? step : undefined)
    const data = face
      ? {
          ...empty,
          groups: empty.groups.map((g, i) => (i === 0 ? { ...g, face } : g)),
        }
      : empty
    const name = i18n._({
      id: 'targetEditor.targetSheetN',
      message: 'Target sheet {n, decimal}',
      values: { n: list.length + 1 },
    })
    setMeta({ id: newId(), name })
    opened.current = { data, name }
    setH(historyOf(data))
    setStored(false)
    setSaveFailed(false)
    setActive(data.groups[0]?.id)
    setSelected([])
    setNoteSel(undefined)
    setTool('select')
    setPending([])
    setPhoto(undefined)
  }

  // a new sheet named before its language loaded takes the names of the language shown, until it is edited or stored
  useEffect(() => {
    const o = opened.current
    if (stored || !meta.id || sheet !== o.data || meta.name !== o.name) return
    const name = i18n._({
      id: 'targetEditor.targetSheetN',
      message: 'Target sheet {n, decimal}',
      values: { n: sheets.length + 1 },
    })
    const data = {
      ...sheet,
      groups: sheet.groups.map((g, i) => ({
        ...g,
        name: i18n._({ id: 'targetEditor.groupN', message: 'Group {n}', values: { n: i + 1 } }),
      })),
    }
    setMeta((m) => ({ ...m, name }))
    opened.current = { data, name }
    setH(historyOf(data))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on a language change only
  }, [i18n])

  /** The sheets of this browser (of the load in the workbench), the newest first. */
  const sheetsOf = (records: UserRecord[]) =>
    records
      .filter((r): r is TargetSheetRecord => r.kind === 'targetSheet' && (load === undefined || r.data.load === load))
      .sort((a, b) => (a.saved < b.saved ? 1 : -1))

  /** The sheet list again after the File menu wrote records (Open, Import). */
  const reloadSheets = () =>
    storedRecords()
      .then(({ records }) => setSheets(sheetsOf(records)))
      .catch(() => {})
  /** `reloadSheets` of this render, for the save effect. */
  const reloadLatest = useRef(reloadSheets)
  reloadLatest.current = reloadSheets

  /** Reads the list again, and the sheet shown when another writer (Import, Replace) changed it, so the next save does not write the old sheet over it. */
  const reloadStored = () => {
    void reloadSheets()
    const id = shown.current
    storedRecord(id)
      .then(async (r) => {
        if (r?.kind !== 'targetSheet' || shown.current !== id) return
        const now = showing.current
        const same = (x: { data: TargetSheet; name: string }) =>
          r.name === x.name && canonicalJson(r.data) === canonicalJson(x.data)
        // the store holds what this editor opened or last saved (an edit may wait) or shows (File, Save): nothing to open
        if (same(opened.current) || same(now)) return void bases.current.set(id, r.saved)
        // the stored sheet wins: an edit still waiting would write the old one over it
        pendingSave.current = undefined
        open(r)
        // the photo the replaced sheet showed, unless a sheet still points at it
        await dropUnusedPhoto(now.data.photo, r.data.photo)
      })
      .catch(() => {})
  }
  useEffect(() => {
    if (storedTick) reloadStored()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on the page's File menu writes only
  }, [storedTick])

  // the sheets of this browser (of the load in the workbench); the last one used opens
  useEffect(() => {
    let live = true
    let kept: string[] = []
    restoreWaiting(t)
      .then(
        (k) => {
          kept = k
        },
        () => {},
      )
      .then(storedRecords)
      .then(({ records }) => {
        if (!live) return
        const list = sheetsOf(records)
        setSheets(list)
        setOptics(records)
        let last: string | null = null
        try {
          last = localStorage.getItem(lastSheet)
        } catch {}
        const r = list.find((x) => x.id === last) ?? list[0]
        const linked = linkedFace(heading, address)
        // a well-formed id no face record has opens no face
        return (linked ? isFaceId(linked.id) : Promise.resolve(false)).then((known) => {
          if (!live) return
          const face = known ? linked : undefined
          if (r && !face) open(r)
          else create(list, face)
        })
      })
      .then(() => {
        // once: the copies are the last page's
        if (live) for (const name of kept.splice(0)) say((t) => keptNote(name, t), true)
      })
      .catch((e) => setStoreError({ reason: e instanceof Error ? e.message : '' }))
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- again only for another load
  }, [load])

  // the photo of the sheet from the browser store
  useEffect(() => {
    const id = sheet.photo
    if (!id) return setPhoto(undefined)
    let live = true
    let url: string | undefined
    storedPhoto(id)
      .then(async (blob) => {
        if (!blob) return live && setPhoto('missing')
        const p = await photoOf(blob)
        url = p.url
        if (live) setPhoto(p)
        else URL.revokeObjectURL(p.url)
      })
      .catch(() => live && setPhoto('missing'))
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [sheet.photo])

  /** Keeps `record` (an edit of `data`) as a sheet of its own after another tab saved the sheet; that save stays. */
  const keepOwn = useRef(async (record: TargetSheetRecord, data: TargetSheet) => {
    // a later save of the sheet keeps this edit with its own
    if (bases.current.get(record.id) !== record.saved) return
    const t = tNow.current
    const own = keptCopy(record, newId(), t)
    await putRecords([own])
    bases.current.set(own.id, own.saved)
    dropCopy(record.id, record.saved)
    reloadLatest.current()
    say((t) => keptNote(own.name, t), true)
    if (shown.current !== record.id) return
    pendingSave.current = undefined
    opened.current = { data, name: own.name }
    setMeta({ id: own.id, name: own.name })
    setStored(true)
    setSaveFailed(false)
    rememberSheet(own.id)
  })
  /** File, Save: the browser copy written as autosave writes it; false when kept as a copy. */
  const storeFromMenu = async (record: TargetSheetRecord) => {
    const base = bases.current.get(record.id)
    // an autosave since the menu took the sheet holds a newer edit
    if (base !== undefined && base > record.saved) return true
    bases.current.set(record.id, record.saved)
    const put = await putRecordIf(record, base).catch((e: unknown) => {
      if (bases.current.get(record.id) === record.saved) bases.current.set(record.id, base)
      throw e
    })
    if (!put) await keepOwn.current(record, record.data)
    return put
  }

  // saved on every change, once it differs from what was opened
  useEffect(() => {
    if (!meta.id || (sheet === opened.current.data && meta.name === opened.current.name)) {
      // an edit undone before its save is not saved later
      pendingSave.current = undefined
      setSaveFailed(false)
      if (!meta.id && storeError)
        say(
          (_, i18n) =>
            i18n
              ._({
                id: 'targetEditor.notSavedStoreUnread',
                message: 'Not saved: the browser store could not be read. {reason}',
                values: {
                  reason: storeError.reason,
                },
              })
              .trim(),
          true,
        )
      return
    }
    const parsed = targetSheet.safeParse(sheet)
    if (!parsed.success) {
      pendingSave.current = undefined
      setSaveFailed(true)
      say(
        (_, i18n) =>
          i18n._({
            id: 'targetEditor.notSavedReason',
            message: 'Not saved: {reason}',
            values: {
              reason: (z.prettifyError(parsed.error).split('\n')[0] ?? '').replace(
                /^✖ (.+)$/,
                (_, message: string) => `✖ ${translateMessage(message, i18n)}`,
              ),
            },
          }),
        true,
      )
      return
    }
    const recordNow = (): TargetSheetRecord => ({
      kind: 'targetSheet',
      id: meta.id,
      name: meta.name || i18n._({ id: 'targetEditor.targetSheet', message: 'Target sheet' }),
      saved: new Date().toISOString(),
      data: parsed.data,
    })
    const save = () => {
      // only the latest edit saves; a delete drops it
      if (pendingSave.current !== save) return
      pendingSave.current = undefined
      const record = recordNow()
      const base = bases.current.get(record.id)
      // the store runs this editor's writes in order: the next save writes over this one
      bases.current.set(record.id, record.saved)
      const waiting = { ...record, base }
      inFlight.current.set(record.id, waiting)
      const landed = () => {
        if (inFlight.current.get(record.id) === waiting) inFlight.current.delete(record.id)
      }
      putRecordIf(record, base)
        .then(async (put) => {
          landed()
          if (!put) return keepOwn.current(record, sheet)
          dropCopy(record.id, record.saved)
          // replaced photos go once their saved sheet points at another
          await dropOrphans(orphans, record.id, sheet.photo)
          setSheets((list) => [record, ...list.filter((r) => r.id !== record.id)])
          void requestPersistentStorage()
          // a save that ends after another sheet opened leaves that sheet's state alone
          if (shown.current !== record.id) return
          opened.current = { data: sheet, name: meta.name }
          setStored(true)
          setSaveFailed(false)
          // on /groups the page bar's File state says it
          if (heading === undefined)
            say((_, i18n) => i18n._({ id: 'targetEditor.savedBrowser', message: 'Saved in this browser.' }))
          rememberSheet(record.id)
        })
        .catch((error) => {
          landed()
          if (bases.current.get(record.id) === record.saved) bases.current.set(record.id, base)
          if (shown.current === record.id) setSaveFailed(true)
          const kind = storageFailure(error)
          say(
            (t, i18n) =>
              kind
                ? t(editFailureMessage(kind))
                : i18n._({
                    id: 'targetEditor.notSavedStoreRefused',
                    message:
                      'Not saved: the browser store refused the sheet. {reason} Free browser storage or allow site storage for this page, then edit the sheet again.',
                    values: { reason: errorText(error) },
                  }),
            true,
          )
        })
    }
    pendingSave.current = Object.assign(save, {
      record: () => ({ ...recordNow(), base: bases.current.get(meta.id) }),
    })
    const timer = setTimeout(save, 300)
    return () => clearTimeout(timer)
  }, [sheet, meta, storeError, say, heading, i18n])
  // an edit still waiting is saved when the editor goes (a link, a load change) or the page does
  useEffect(() => {
    const flushNow = () => pendingSave.current?.()
    // a write started as the page goes lands only if the page lives until it commits (measured in the e2e Chromium), so the waiting edit and the saves not landed are copied synchronously, each saved on the next open when newer than the stored sheet
    const leave = () => {
      const waiting = new Map(inFlight.current)
      // shortcut: a waiting edit's base is the save in flight; when that save is lost too, the next page keeps the edit as a copy (a duplicate, nothing lost); carry both bases if that shows up
      const record = pendingSave.current?.record?.()
      if (record) waiting.set(record.id, record)
      if (waiting.size) keepCopies([...waiting.values()])
      flushNow()
    }
    const hidden = () => document.visibilityState === 'hidden' && leave()
    const events = ['beforeunload', 'pagehide']
    for (const e of events) window.addEventListener(e, leave)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      for (const e of events) window.removeEventListener(e, leave)
      document.removeEventListener('visibilitychange', hidden)
      flushNow()
    }
  }, [])

  async function takePhoto(file: File | undefined) {
    if (!file) return
    if (!(photoTypes as readonly string[]).includes(file.type))
      return say(
        (_, i18n) =>
          i18n._({
            id: 'targetEditor.fileNotPhoto',
            message: 'The file is not a photo: JPEG, PNG, WebP, GIF, AVIF, HEIC or BMP.',
          }),
        true,
      )
    if (!photoFitsFile(file.size, new TextEncoder().encode(JSON.stringify(sheet)).byteLength))
      return say(
        (_, i18n) =>
          i18n._({
            id: 'targetEditor.photoTooLarge',
            message: 'The photo is too large to save: a sheet file is limited to {limit} MB.',
            values: { limit: maxUserDataBytes / 1e6 },
          }),
        true,
      )
    const target = meta.id
    if (
      sheet.photo &&
      !(await confirmDialog({
        title: i18n._({ id: 'targetEditor.replacePhotoQuestion', message: 'Replace the photo?' }),
        message: i18n._({
          id: 'targetEditor.referencesGoShotsKeep',
          message: 'Its references go; the shots keep their target values.',
        }),
        confirmLabel: i18n._({ id: 'targetEditor.replace', message: 'Replace' }),
        danger: true,
      }))
    )
      return
    try {
      const id = newId()
      const p = await photoOf(file)
      // the size only: the effect below shows the stored file
      URL.revokeObjectURL(p.url)
      await putPhoto(id, file)
      // another sheet opened while the photo was read: it is not this photo's sheet
      if (shown.current !== target) return void deletePhoto(id).catch(() => {})
      const old = photoNow.current
      // a new photo starts a new history: undo cannot bring back a deleted photo
      setH((x) =>
        historyOf({
          ...withoutRegions(x.present),
          photo: id,
          references: [],
          targetOrigin: { x: p.width / 2, y: p.height / 2 },
        }),
      )
      if (old) orphans.current.push({ sheet: target, photo: old })
      // the old photo's size goes, so detection starts on the new one once it has loaded
      setPhoto(undefined)
      detect.photoAdded(id)
      setRefKind('line')
      say((_, i18n) =>
        i18n._({
          id: 'targetEditor.photoKeptBrowserLooking',
          message: 'Photo kept in this browser. Looking for the target and the holes.',
        }),
      )
    } catch (e) {
      const kind = storageFailure(e)
      say(
        (t, i18n) =>
          kind
            ? t(storageFailureMessage(kind))
            : i18n._({ id: 'targetEditor.photoNotRead', message: 'The photo could not be read.' }),
        true,
      )
    }
  }

  async function removePhoto() {
    const old = sheet.photo
    const target = meta.id
    if (
      !old ||
      !(await confirmDialog({
        title: i18n._({ id: 'targetEditor.removePhotoQuestion', message: 'Remove the photo?' }),
        message: i18n._({
          id: 'targetEditor.shotsStayDrawnTarget',
          message: 'The shots stay on a drawn target.',
        }),
        confirmLabel: i18n._({ id: 'targetEditor.remove', message: 'Remove' }),
        danger: true,
      })) ||
      shown.current !== target
    )
      return
    setH((x) => {
      const { photo: _, targetOrigin: __, ...rest } = x.present
      return historyOf({ ...withoutRegions(rest), references: [] })
    })
    orphans.current.push({ sheet: target, photo: old })
  }

  /** No question first: Undo puts the sheet and its photos back. */
  async function deleteSheet() {
    if (!stored) return
    const { id, name } = meta
    // the photo shown and every replaced one not yet deleted
    const photos = [
      ...(sheet.photo ? [sheet.photo] : []),
      ...orphans.current.filter((o) => o.sheet === id).map((o) => o.photo),
    ]
    // what Undo writes back: the sheet as shown, else as last stored
    const parsed = targetSheet.safeParse(sheet)
    const record: TargetSheetRecord | undefined = parsed.success
      ? {
          kind: 'targetSheet',
          id,
          name: name || i18n._({ id: 'targetEditor.targetSheet', message: 'Target sheet' }),
          saved: '',
          data: parsed.data,
        }
      : sheets.find((r) => r.id === id)
    // a save still waiting would write the sheet back while the photos are read
    pendingSave.current = undefined
    const files = await Promise.all(
      photos.map(async (p) => ({ id: p, blob: await storedPhoto(p).catch(() => undefined) })),
    )
    const restore = async (r: TargetSheetRecord) => {
      try {
        const { own, put } = await putBack(r, files, t)
        if (put) setSheets((list) => [own, ...list.filter((x) => x.id !== id)])
        else void reloadSheets()
        open(own)
        if (!put) say((t) => keptNote(own.name, t), true)
      } catch {
        say(
          (_, i18n) =>
            i18n._({
              id: 'targetEditor.notRestoredStoreRefused',
              message: 'Not restored: the browser store refused.',
            }),
          true,
        )
      }
    }
    deleteRecord(id)
      .then(async () => {
        // a copy left by a page that went would bring the sheet back on the next open
        dropCopy(id)
        orphans.current = orphans.current.filter((o) => o.sheet !== id)
        // a copy saved with Save as or opened from a file may share the photo
        const used = await storedPhotoIds()
        for (const p of photos) if (!used.has(p)) discardFile(p)
        const rest = sheets.filter((r) => r.id !== id)
        setSheets(rest)
        if (rest[0]) open(rest[0])
        else create(rest)
        if (record)
          offerUndo(
            (_, i18n) =>
              i18n._({
                id: 'targetEditor.deletedName',
                message: 'Deleted {name}.',
                values: { name },
              }),
            () => restore(record),
          )
      })
      .catch(() =>
        say(
          (_, i18n) =>
            i18n._({
              id: 'targetEditor.notDeletedStoreRefused',
              message: 'Not deleted: the browser store refused.',
            }),
          true,
        ),
      )
  }

  // a pasted image becomes the photo while the editor is shown and no field has the focus
  const takeLatest = useRef(takePhoto)
  takeLatest.current = takePhoto
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!root.current?.offsetParent) return
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea')) return
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (file) {
        e.preventDefault()
        takeLatest.current(file)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  function startTool(t: Tool) {
    setTool(t)
    setPending([])
    // a message from before does not hide the new tool's hint
    setStatus((x) => ({ ...x, alert: false }))
  }

  function addReference(points: Point[]) {
    const r = referenceOf(refKind, known, points)
    if (!r)
      return say(
        (_, i18n) =>
          i18n._({
            id: 'targetEditor.enterKnownSizeFirst',
            message: 'Enter the known size first.',
          }),
        true,
      )
    pushReference(r)
  }

  /** Adds a scale reference (a rectangle replaces the one before); shots stay on the photo. */
  function pushReference(ref: CalibrationReference) {
    const next = {
      ...withoutBulls(sheet),
      references: [...sheet.references.filter((x) => ref.kind !== 'rectangle' || x.kind !== 'rectangle'), ref],
    }
    if (next.references.length > 20)
      return say(
        (_, i18n) =>
          i18n._({
            id: 'targetEditor.sheetHoldsMost20',
            message: 'A sheet holds at most 20 references.',
          }),
        true,
      )
    if (!frameOf(next))
      return say(
        (_, i18n) =>
          i18n._({
            id: 'targetEditor.pointsGiveNoScale',
            message: 'These points give no scale: three lie on one line.',
          }),
        true,
      )
    applyCal(() => next)
    say((_, i18n) =>
      i18n._({
        id: 'targetEditor.referenceAdded',
        message: '{kind} {n, decimal} added.',
        values: {
          kind: i18n._(refNames[ref.kind]).split(',')[0] ?? '',
          n: next.references.length,
        },
      }),
    )
  }

  function onPoint(p: Point) {
    if (detect.onPoint(p) || score.onPoint(p)) return
    if (tool === 'origin') {
      applyCal((s) => ({ ...withoutBulls(s), targetOrigin: p }))
      return startTool('select')
    }
    if (tool === 'aim') {
      if (frame) onGroup((g) => ({ ...g, aim: viewToTarget(frame, p) }))
      return startTool('select')
    }
    const need = toolPoints[tool]
    if (!need) return
    const pts = [...pending, p]
    if (pts.length < need) return setPending(pts)
    setPending([])
    setTool('select')
    addReference(pts)
  }

  const describe = (sel: Selection) => {
    const g = sheet.groups.find((x) => x.id === sel.group)
    const s = g?.shots[sel.index]
    if (!g || !s) return ''
    const value = scored(g.id)?.score.shots[sel.index]
    return [
      i18n._({
        id: 'targetEditor.shotXY',
        message: '{group}, shot {n, decimal}, x {x}, y {y}',
        values: {
          group: g.name,
          n: sel.index + 1,
          x: formatQuantity('length', system, s.x),
          y: withUnit('length', system, s.y),
        },
      }),
      ...(s.excluded ? [i18n._({ id: 'targetEditor.excludedShot', message: 'excluded' })] : []),
      ...(value
        ? [
            i18n._({
              id: 'targetEditor.scoreValue',
              message: 'score {score}',
              values: { score: shotText(value) },
            }),
          ]
        : []),
    ].join(', ')
  }

  const shotAt = (
    sel: Selection,
    f: (s: ShotGroup['shots'][number]) => ShotGroup['shots'][number] | undefined,
    key?: string | undefined,
  ) =>
    apply(
      (s) =>
        withGroup(s, sel.group, (g) => ({
          ...g,
          shots: g.shots.flatMap((x, i) => {
            if (i !== sel.index) return [x]
            const y = f(x)
            return y ? [y] : []
          }),
        })),
      key,
    )

  const addShot = (q: Point) => {
    if (!group) return
    if (group.shots.length >= 1000)
      return say(
        (_, i18n) =>
          i18n._({
            id: 'targetEditor.groupHoldsMost1000',
            message: 'A group holds at most 1000 shots.',
          }),
        true,
      )
    setSelected([{ group: group.id, index: group.shots.length }])
    onGroup((g) => ({ ...g, shots: [...g.shots, { x: q.x, y: q.y, placement: 'placed' }] }))
  }
  const toggle = (sel: Selection) => shotAt(sel, (s) => ({ ...s, excluded: !s.excluded }))
  /** A deleted shot or row button held the focus: the sheet takes it, so the editor's keys still work. */
  const keepFocus = () => focusIfLost(root.current?.querySelector<HTMLElement>('.target-canvas svg'))
  /** Deletes the shots `sels` as one undo step. */
  const remove = (sels: Selection[]) => {
    if (!sels.length) return
    apply((s) => {
      const groups = s.groups.map((g) => {
        const gone = new Set(sels.filter((x) => x.group === g.id).map((x) => x.index))
        const shots = g.shots.filter((_, i) => !gone.has(i))
        return shots.length < g.shots.length ? { ...g, shots } : g
      })
      // a stale selection deletes nothing: no undo step, and redo stays
      return groups.some((g, i) => g !== s.groups[i]) ? { ...s, groups } : s
    })
    setSelected([])
    keepFocus()
  }
  /** Deletes every shot of the active group, once asked. */
  const clearShots = async () => {
    if (!group) return
    const target = meta.id
    const yes = await confirmDialog({
      title: i18n._(
        'targetEditor.clearShotsOf',
        { count: group.shots.length, name: group.name },
        {
          message: '{count, plural, one {Delete the shot of {name}?} other {Delete all # shots of {name}?}}',
          formats: ungrouped,
        },
      ),
      message: i18n._({ id: 'targetEditor.undoBringsBack', message: 'Undo brings them back.' }),
      confirmLabel: i18n._({ id: 'targetEditor.clearAll', message: 'Clear all' }),
      danger: true,
    })
    if (!yes || shown.current !== target) return
    onGroup((g) => ({ ...g, shots: [] }))
    setSelected([])
    keepFocus()
  }
  const singleKeys = useSingleKeys()

  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement
    // Escape closes a toolbar popover, not the expanded editor around it
    if (e.key === 'Escape' && pop) {
      e.preventDefault()
      setPop(undefined)
      return
    }
    // a radio or a checkbox leaves the keys to the editor: the mode switch keeps the focus after a click
    if (t.closest('textarea, select, input:not([type="radio"]):not([type="checkbox"])')) return
    const mode = editModes.find((m) => shortcutMatches(m.key, e.nativeEvent))
    if (shortcutMatches('undo', e.nativeEvent)) {
      e.preventDefault()
      setH(undo)
    } else if (shortcutMatches('redo', e.nativeEvent)) {
      e.preventDefault()
      setH(redo)
    } else if (singleKeys && (meta.id || storeError) && mode) {
      e.preventDefault()
      startTool(mode.tool)
    } else if (
      (e.key === 'Delete' || e.key === 'Backspace') &&
      !(e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) &&
      selected.length
    ) {
      e.preventDefault()
      remove(selected)
    } else if (e.key === 'Escape' && tool !== 'select') {
      // used here: the expanded editor stays open
      e.preventDefault()
      startTool('select')
    }
  }

  const compact = isCompact(expand)
  const click = optic ?? options.find((o) => o.value === opticChoice)
  const { stats, keyValues } = statsOf(group)

  // a Calibrate tool ended (set, cancelled): Calibrate opens again with the focus where it was
  const calReturnFrom = usePopoverReturn(
    tool,
    () => setPop('calibrate'),
    (which) => root.current?.querySelector<HTMLElement>(`[data-cal="${which}"]`),
  )
  /** A Calibrate tool: the popover closes for the clicks on the photo and opens again after. */
  const calTool = (which: string, t: Tool) => {
    calReturnFrom(which)
    setPop(undefined)
    startTool(t)
  }

  const deleteGroup = () => {
    if (!group) return
    // no question first: Undo puts the group back at its place; deletes in a row (a double click) share one notice, whose Undo brings every one back
    const gone = group
    const at = sheet.groups.findIndex((g) => g.id === gone.id)
    const target = meta.id
    apply((s) => ({ ...s, groups: s.groups.filter((g) => g.id !== gone.id) }))
    setActive(undefined)
    const before = groupUndo.current
    const earlier = before && offered(before.n) ? before : undefined
    const names = [...(earlier?.names ?? []), gone.name]
    const undo = () => {
      if (shown.current !== target) return
      apply((s) =>
        s.groups.some((g) => g.id === gone.id)
          ? s
          : { ...s, groups: [...s.groups.slice(0, at), gone, ...s.groups.slice(at)] },
      )
      setActive(gone.id)
      earlier?.undo()
    }
    groupUndo.current = {
      n: offerUndo(
        (_, i18n) =>
          i18n._({
            id: 'targetEditor.deletedName',
            message: 'Deleted {name}.',
            values: { name: names.join(', ') },
          }),
        undo,
      ),
      undo,
      names,
    }
  }

  const groupScore = group && scored(group.id)
  // a long group renders the rows in view only, at a fixed row height
  const shotWindow = shotWindowOf(group?.shots.length ?? 0, coarse, shotScroll)
  const { windowed } = shotWindow
  // scroll events come only while windowed: read the scroll once it starts and on another group
  useLayoutEffect(() => {
    const e = shotScroller.current
    if (windowed && e) setShotScroll({ top: e.scrollTop, height: e.clientHeight })
  }, [windowed, group?.id])
  // groups per ladder step of this load, every sheet, the open one as edited
  const ladderGroups = useMemo(
    () => [sheet, ...sheets.filter((r) => r.id !== meta.id).map((r) => r.data)].flatMap((s) => s.groups),
    [sheet, sheets, meta.id],
  )
  const ladderRows = useMemo(
    () => (charges ? ladderExtremeSpreads(ladderGroups, charges) : []),
    [charges, ladderGroups],
  )
  const impact = useMemo(
    () =>
      charges && slopeAt ? ladderImpact(ladderGroups, charges, sessions ?? [], slopeAt) : ({ status: 'none' } as const),
    [charges, ladderGroups, sessions, slopeAt],
  )

  const toolHint = toolHintOf(tool, frame, pending.length, detect.hint, score.hint, i18n)
  const hint = hintOf(status, toolHint, help, t, i18n)

  /** The sheet without the photo at a fixed view, for the exports (with the statistics box) and the print. */
  const stillOf =
    (withStats: boolean): StillCanvas =>
    (box, k) => (
      <TargetCanvas
        sheet={sheet}
        frame={frame}
        tool="select"
        overlays={overlays}
        filter={filter}
        marker={sheet.markerDiameter}
        describe={describe}
        still={{ box, k }}
        layer={(kk) => (
          <>
            {score.layer(kk, true)}
            {frame && notesOn(frame, kk, true)}
            {withStats && overlays.stats && (
              <StatsBlock
                groups={sheet.groups}
                system={system}
                box={box}
                k={kk}
                score={(g) => scoreLine(score.of(g.id))}
              />
            )}
          </>
        )}
      />
    )
  async function printSheet() {
    const v = view.current
    if (!v) return
    flushSync(() => setPrintBox(v.extent))
    await printPhoto.current?.decode().catch(() => {})
    printTargetSheet(() => setPrintBox(undefined))
  }

  // the page template's panels on /groups only: the workbench's Groups tab keeps its layout
  const panel = panelOf(heading)
  const exportMenu = (
    <ExportMenu
      name={meta.name}
      photoId={sheet.photo}
      photo={shownPhoto(photo)}
      turn={sheet.photoRotation}
      view={view}
      still={stillOf(true)}
      // on /groups the page bar's Print button prints the sheet
      onPrint={heading === undefined ? printSheet : undefined}
      onMessage={say}
      training={trainingOf(group, frame, detect.rawProposals)}
      text={heading !== undefined}
    />
  )

  const notesOn = (f: NonNullable<typeof frame>, k: number, still?: boolean) => (
    <NotesLayer
      still={still}
      notes={notes}
      groups={sheet.groups}
      frame={f}
      k={k}
      system={system}
      selected={still ? undefined : noteSel}
      movable={tool === 'select'}
      onSelect={setNoteSel}
      onMove={(id, q, first) => {
        if (first) dragKey.current++
        onNote(id, (n) => ({ ...n, x: q.x, y: q.y }), `note-move ${id} ${dragKey.current}`)
      }}
      onNudge={(id, q) => onNote(id, (n) => ({ ...n, x: q.x, y: q.y }), `note-nudge ${id}`)}
      onDelete={(id) => {
        onNote(id, () => undefined)
        setNoteSel(undefined)
      }}
      onEdit={editNote}
    />
  )
  const notesPanel = (
    <NotesPanel
      notes={notes}
      groups={sheet.groups}
      system={system}
      canAdd={!!frame}
      selected={noteSel}
      onAdd={addNote}
      onChange={(id, patch, key) => onNote(id, (n) => ({ ...n, ...patch }), key)}
      onDelete={(id) => onNote(id, () => undefined)}
      fieldRef={noteFields}
    />
  )

  /** The start of an empty sheet, as the workbench tab has it: a photo or shots on a drawn target. */
  const startActions = (size: 'xs' | 'sm') => (
    <span className="row-buttons start-actions">
      <Button
        size={size}
        variant="default"
        leftSection={<ImageIcon size={size === 'sm' ? 16 : 12} aria-hidden="true" />}
        onClick={() => fileInput.current?.click()}
      >
        {sheet.photo
          ? i18n._({ id: 'targetEditor.replacePhoto', message: 'Replace photo' })
          : i18n._({ id: 'targetEditor.addPhoto', message: 'Add photo' })}
      </Button>
      <Button
        size={size}
        variant={tool === 'shot' ? 'filled' : 'default'}
        leftSection={<Target size={size === 'sm' ? 16 : 12} aria-hidden="true" />}
        disabled={!frame}
        onClick={() => startTool('shot')}
      >
        {i18n._({ id: 'targetEditor.placeShots', message: 'Place shots' })}
      </Button>
    </span>
  )
  const blankSheet = isBlank(compact, tool, sheet)

  const phone = isPhone(compact, width)
  const [phoneTop, setPhoneTop] = useState<number>()
  const expanded = expand?.expanded
  // the editor fills the window below its top edge; the expanded editor fills its dialog
  useLayoutEffect(() => {
    if (!phone || expanded) return setPhoneTop(undefined)
    const r = root.current?.getBoundingClientRect()
    if (r) setPhoneTop(Math.round(r.top + window.scrollY))
  }, [phone, expanded])
  const unscaled = isUnscaled(sheet, photo, frame)
  /** What the canvas layers over the target: scoring, notes and hole detection. */
  const layer = (k: number) => (
    <>
      {score.layer(k)}
      {frame && notesOn(frame, k)}
      {detect.layer(k)}
    </>
  )
  const ed: Ed = {
    sheet,
    group,
    frame,
    system,
    compact,
    tool,
    startTool,
    apply,
    applyCal,
    onGroup,
    root,
    score,
    groupScore,
    stats,
    keyValues,
    charges,
    stepLabels,
    step,
    uid,
    filter,
    setFilter,
    refKind,
    setRefKind,
    known,
    setKnown,
    calTool,
    newDistance,
    setActive,
    setSelected,
    deleteGroup,
    scrollFocus,
    shotWindow,
    setShotScroll,
    selected,
    shotAt,
    toggle,
    remove,
    clearShots,
    optic,
    options,
    opticChoice,
    setOpticChoice,
    click,
    ladderRows,
    sessions: sessions ?? [],
    impact,
    meta,
    setMeta,
    stored,
    sheets,
    setSheets,
    open,
    create: () => create(),
    deleteSheet,
    renaming,
    setRenaming,
    fileInput,
    cameraInput,
    takePhoto,
    removePhoto,
    coarse: !!coarse,
    pop,
    setPop,
    storeError,
    h,
    setH,
    overlays,
    toggleOverlay,
    heading,
    exportMenu,
    expand,
    toolbarKeys,
    unscaled,
    photo,
    pending,
    describe,
    addShot,
    dragKey,
    onPoint,
    view,
    detect,
    layer,
    hint,
    help,
    blankSheet,
    startActions,
    shotsOpen,
    setShotsOpen,
    notesPanel,
    side,
    setSide,
    panel,
    wide,
    phone,
    sheetOpen,
    setSheetOpen,
    fileData,
    kept: keptOf(saveFailed, sheet !== opened.current.data || meta.name !== opened.current.name, stored),
    storeFromMenu,
    reloadStored,
    printSheet,
  }

  return (
    <>
      <SheetPageBar ed={ed} />
      <div
        ref={rootRef}
        role="presentation"
        className="target-editor"
        {...rootAttrs(wide && !compact, phone, phone && sheetOpen && !expanded)}
        style={editorStyle(phoneTop, sheetOpen)}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <Toolbar ed={ed} />
        {printBox && (
          <TargetPrint
            name={meta.name}
            sheet={sheet}
            frame={frame}
            box={printBox}
            photo={shownPhoto(photo)}
            still={stillOf(false)}
            system={system}
            score={(g) => scoreLine(score.of(g.id))}
            summary={summary}
            photoRef={printPhoto}
          />
        )}
        <div className="target-body">
          <Body ed={ed} />
        </div>
      </div>
    </>
  )
}
