import type { I18n, MessageDescriptor } from '@lingui/core'
import { overlay } from '@rangefoundry/ballistics'
import {
  type CalibrationReference,
  recordIdRegex,
  type SessionRecord,
  type ShotGroup,
  type TargetSheet,
  type TargetSheetRecord,
} from '@rangefoundry/schema'
import {
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useRef,
} from 'react'
import { flushSync } from 'react-dom'
import type { Address } from '@/platform/page-host.tsx'
import { deletePhoto, putPhoto, putRecordIf, putRecords, storedPhotoIds, storedRecord } from '@/platform/user-store.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import type { LinguiSay, Translator } from '../i18n/translate.ts'
import type { clickOptions } from '../lib/firearm.ts'
import { readouts } from '../lib/group-readouts.ts'
import type { History } from '../lib/history.ts'
import type { LadderImpact } from '../lib/ladder-impact.ts'
import { newId } from '../lib/new-id.ts'
import { type frameOf, type ladderExtremeSpreads, newGroup } from '../lib/target-editor.ts'
import type { Point } from '../lib/target-geometry.ts'
import { groupStatisticsOf } from '../lib/target-groups.ts'
import { canonicalJson, validRecords } from '../lib/user-data.ts'
import { keptCopy, mergeWaitingCopies, withoutWaitingCopy } from '../lib/waiting-copies.ts'
import englishMessages from '../locales/en/components/target-editor-state.json' with { type: 'json' }
import type { useHoleDetection } from './hole-detection.tsx'
import { usePrintEvents } from './print.ts'
import type { scoredOnly, useRingScoring } from './ring-scoring.tsx'
import type { useScrollFocus } from './scroll-region.tsx'
import { type Overlay, type Selection, type Tool, toolPoints } from './target-canvas.tsx'
import type { TrainingData, ViewRef } from './target-export.tsx'
import type { useUnits } from './units-settings.tsx'

loadEnglish(englishMessages)

export type Photo = { url: string; width: number; height: number }
export type RefKind = CalibrationReference['kind']

export const lastSheet = 'target-sheet-last'
/** Copies of the sheets whose save had not landed when the page went. */
const waitingCopy = 'target-sheet-waiting'
/** A sheet to save, with the `saved` of the stored version it was edited from (none: a new sheet). */
export type WaitingRecord = TargetSheetRecord & { base?: string | undefined }

/** The copies kept now, of every tab of this browser. */
function storedCopies(): WaitingRecord[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(waitingCopy) ?? '[]')
    // validated when restored; here only what the merge reads
    return Array.isArray(list) ? list.filter((r) => typeof r?.id === 'string' && typeof r?.saved === 'string') : []
  } catch {
    return []
  }
}

/** Keeps `records` with the copies of other tabs, the newer of each sheet. */
export function keepCopies(records: WaitingRecord[]) {
  try {
    localStorage.setItem(waitingCopy, JSON.stringify(mergeWaitingCopies(storedCopies(), records)))
  } catch {}
}

/** Deletes a stored file; a refusal leaves it. */
export const discardFile = (id: string) => {
  void deletePhoto(id).catch(() => {})
}

/** The copies without sheet `id` up to its save `saved` that landed; without `saved` (a delete), all. */
export function dropCopy(id: string, saved?: string) {
  try {
    const left = withoutWaitingCopy(storedCopies(), id, saved)
    if (left.length) localStorage.setItem(waitingCopy, JSON.stringify(left))
    else localStorage.removeItem(waitingCopy)
  } catch {}
}
export const overlayKey = 'target-overlays'
export const defaultOverlays: Record<Overlay, boolean> = {
  spread: true,
  box: false,
  aim: true,
  ellipses: false,
  dispersion: false,
  axis: false,
  excluded: false,
  numbers: true,
  stats: false,
  rings: true,
}

export const refNames: Record<RefKind, MessageDescriptor> = {
  line: /*i18n*/ { id: 'targetEditor.line', message: 'Line' },
  ringCentre: /*i18n*/ { id: 'targetEditor.ringCenterEdge', message: 'Ring, center and edge' },
  ringEdge: /*i18n*/ { id: 'targetEditor.ringThreePoints', message: 'Ring, three points' },
  rectangle: /*i18n*/ {
    id: 'targetEditor.rectangleFourCorners',
    message: 'Rectangle, four corners',
  },
}
/** Why placing on the target waits: no scale yet. */
export const noReference = /*i18n*/ {
  id: 'targetEditor.markReferenceFirstCalibrate',
  message: 'Mark a reference first (Calibrate).',
}

export const refHints: Record<RefKind, MessageDescriptor> = {
  line: /*i18n*/ {
    id: 'targetEditor.clickBothEndsKnown',
    message: 'Click both ends of a known length.',
  },
  ringCentre: /*i18n*/ {
    id: 'targetEditor.clickRingCenterThen',
    message: 'Click the ring center, then a point on the ring.',
  },
  ringEdge: /*i18n*/ {
    id: 'targetEditor.clickThreePointsRing',
    message: 'Click three points on the ring.',
  },
  rectangle: /*i18n*/ {
    id: 'targetEditor.clickCornersTopLeft',
    message: 'Click the corners: top left, top right, bottom right, bottom left.',
  },
}

/** A new sheet: one group at `distance` m, of ladder step `step` when the load has a ladder. */
export const blank = (
  load: string | undefined,
  marker: number | undefined,
  distance: number,
  i18n: I18n,
  step?: number | undefined,
): TargetSheet => {
  const g = newGroup({ references: [], targetRotation: 0, groups: [] }, 'g1', distance, i18n)
  return {
    references: [],
    targetRotation: 0,
    groups: [step === undefined ? g : { ...g, ladderStep: step }],
    ...(load !== undefined && { load }),
    ...(marker !== undefined && { markerDiameter: marker }),
  }
}

/** A new sheet opens on the face and event of `/groups?face=<id>&event=<event id>`; none in the workbench tab (no `heading`) or for a malformed id, and an event name longer than any record's or with control characters is left out. */
export function linkedFace(heading: true | undefined, address: Address) {
  const query = new URLSearchParams(address.search())
  const id = heading ? query.get('face') : null
  if (!id) return
  const event = query.get('event')
  // used once: a reload opens the sheet saved since, not another new one
  query.delete('face')
  query.delete('event')
  const rest = query.toString()
  address.replaceSearch(rest ? `?${rest}` : '')
  if (!recordIdRegex.test(id)) return
  // oxlint-disable-next-line no-control-regex -- control characters are what it rejects
  return event && event.length <= 200 && !/[\u0000-\u001f]/.test(event) ? { id, event } : { id }
}

/** The stored switches; a stored value that is not a known switch's true or false is left out. */
export function readOverlays(): Record<Overlay, boolean> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(overlayKey) ?? '{}')
    const flags = stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {}
    return Object.fromEntries(
      Object.entries(defaultOverlays).map(([k, v]) => [k, typeof flags[k] === 'boolean' ? flags[k] : v]),
    ) as Record<Overlay, boolean>
  } catch {
    return defaultOverlays
  }
}

export async function photoOf(blob: Blob): Promise<Photo> {
  const url = URL.createObjectURL(blob)
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
  return { url, width: img.naturalWidth, height: img.naturalHeight }
}

let restoring: Promise<string[]> | undefined
/** Once per page load, also when an effect runs twice: the copy is the last page's. */
export const restoreWaiting = (t: Translator['t']) => (restoring ??= restoreCopy(t))

/** Each stored over the version it was edited from; one another tab saved since stays and the copy becomes a sheet of its own (names returned); a copy is dropped once stored, so a failed write keeps it for the next page. */
async function restoreCopy(t: Translator['t']) {
  const kept: string[] = []
  let raw: string | null = null
  try {
    raw = localStorage.getItem(waitingCopy)
  } catch {}
  if (!raw) return kept
  let copies: { copy: TargetSheetRecord; base?: string | undefined }[] = []
  try {
    const list: unknown = JSON.parse(raw)
    copies = (Array.isArray(list) ? list : []).flatMap((item) => {
      // the schema drops `base`: read next to the record
      const [copy] = validRecords([item]).records
      const base = (item as { base?: unknown | undefined } | null)?.base
      return copy?.kind === 'targetSheet' ? [{ copy, ...(typeof base === 'string' && { base }) }] : []
    })
  } catch {}
  for (const { copy, base } of copies) {
    const stored = await storedRecord(copy.id).catch(() => undefined)
    // its save landed while the page went
    const landed = stored?.name === copy.name && canonicalJson(stored.data) === canonicalJson(copy.data)
    if (!landed && !(await putRecordIf(copy, base))) {
      const own = keptCopy(copy, newId(), t)
      await putRecords([own])
      kept.push(own.name)
    }
    dropCopy(copy.id, copy.saved)
  }
  return kept
}

/** Above this many shots the shot table renders only the rows in view. */
const windowFrom = 100

/** The rows of a long shot table in view, at a fixed row height. */
export function shotWindowOf(
  shotCount: number,
  coarse: boolean | undefined,
  shotScroll: { top: number; height: number },
) {
  const rowHeight = coarse ? 44 : 24
  const windowed = shotCount > windowFrom
  const inView = Math.ceil(shotScroll.height / rowHeight)
  const firstRow = windowed ? Math.max(0, Math.min(Math.floor(shotScroll.top / rowHeight), shotCount - inView) - 10) : 0
  const lastRow = windowed ? Math.min(shotCount, firstRow + inView + 20) : shotCount
  return { rowHeight, windowed, firstRow, lastRow, shotCount }
}

type Meta = { id: string; name: string }
export type Pop = 'photo' | 'calibrate' | 'overlays'
type Kept = 'failed' | 'saving' | 'saved' | 'blank'
export type System = ReturnType<typeof useUnits>['system']
type Apply = (f: (s: TargetSheet) => TargetSheet, key?: string) => void
type Frame = ReturnType<typeof frameOf>
type Stats = NonNullable<ReturnType<typeof groupStatisticsOf>>
type GroupScore = ReturnType<typeof scoredOnly>
type Score = ReturnType<typeof useRingScoring>
type ShotAt = (
  sel: Selection,
  f: (s: ShotGroup['shots'][number]) => ShotGroup['shots'][number] | undefined,
  key?: string | undefined,
) => void

/** What the editor's panels read and call; one object per render. */
export type Ed = {
  sheet: TargetSheet
  group: ShotGroup | undefined
  frame: Frame
  system: System
  compact: boolean
  tool: Tool
  startTool: (t: Tool) => void
  apply: Apply
  applyCal: Apply
  onGroup: (f: (g: ShotGroup) => ShotGroup, key?: string) => void
  root: RefObject<HTMLDivElement | null>
  score: Score
  groupScore: GroupScore | undefined
  stats: Stats | undefined
  keyValues: ReturnType<typeof readouts>
  charges: number[] | undefined
  stepLabels: string[] | undefined
  step: number | undefined
  uid: string
  filter: { contrast: number; darken: number }
  setFilter: (f: { contrast: number; darken: number }) => void
  refKind: RefKind
  setRefKind: (k: RefKind) => void
  known: { length?: number | undefined; width?: number | undefined; height?: number | undefined }
  setKnown: (k: { length?: number | undefined; width?: number | undefined; height?: number | undefined }) => void
  calTool: (which: string, t: Tool) => void
  newDistance: { current: number }
  setActive: (id: string | undefined) => void
  setSelected: (s: Selection[]) => void
  deleteGroup: () => void
  scrollFocus: ReturnType<typeof useScrollFocus<HTMLDivElement>>
  shotWindow: ReturnType<typeof shotWindowOf>
  setShotScroll: (s: { top: number; height: number }) => void
  selected: Selection[]
  shotAt: ShotAt
  toggle: (sel: Selection) => void
  remove: (sels: Selection[]) => void
  clearShots: () => Promise<void>
  optic: { label: string; click: number } | undefined
  options: ReturnType<typeof clickOptions>
  opticChoice: string
  setOpticChoice: (v: string) => void
  click: { label: string; click: number } | undefined
  ladderRows: ReturnType<typeof ladderExtremeSpreads>
  sessions: SessionRecord[]
  impact: LadderImpact
  meta: Meta
  setMeta: Dispatch<SetStateAction<Meta>>
  stored: boolean
  sheets: TargetSheetRecord[]
  setSheets: Dispatch<SetStateAction<TargetSheetRecord[]>>
  open: (r: TargetSheetRecord) => void
  create: () => void
  deleteSheet: () => Promise<void>
  renaming: boolean
  setRenaming: (on: boolean) => void
  fileInput: RefObject<HTMLInputElement | null>
  cameraInput: RefObject<HTMLInputElement | null>
  takePhoto: (file: File | undefined) => Promise<void>
  removePhoto: () => Promise<void>
  coarse: boolean
  pop: Pop | undefined
  setPop: Dispatch<SetStateAction<Pop | undefined>>
  storeError: { reason: string } | undefined
  h: History<TargetSheet>
  setH: Dispatch<SetStateAction<History<TargetSheet>>>
  overlays: Record<Overlay, boolean>
  toggleOverlay: (o: Overlay, on: boolean) => void
  heading: true | undefined
  exportMenu: ReactNode
  expand: { expanded: boolean; onChange: (expanded: boolean) => void } | undefined
  toolbarKeys: (e: KeyboardEvent<HTMLDivElement>) => void
  unscaled: boolean
  photo: Photo | 'missing' | undefined
  pending: Point[]
  describe: (sel: Selection) => string
  addShot: (q: Point) => void
  dragKey: { current: number }
  onPoint: (p: Point) => void
  view: ViewRef
  detect: ReturnType<typeof useHoleDetection>
  layer: (k: number) => ReactNode
  hint: string
  help: string | undefined
  blankSheet: boolean
  startActions: (size: 'xs' | 'sm') => ReactNode
  shotsOpen: boolean
  setShotsOpen: Dispatch<SetStateAction<boolean>>
  notesPanel: ReactNode
  side: string | null
  setSide: (side: string | null) => void
  panel: string
  wide: boolean
  phone: boolean
  sheetOpen: boolean
  setSheetOpen: Dispatch<SetStateAction<boolean>>
  fileData: TargetSheet
  kept: Kept
  storeFromMenu: (record: TargetSheetRecord) => Promise<boolean>
  reloadStored: () => void
  printSheet: () => Promise<void>
}

/** The keys the editor handles itself: undo, redo, the edit modes, and Print on /groups. */
export function ownShortcuts(onPage: boolean) {
  return {
    undo: null,
    redo: null,
    addShots: null,
    moveShots: null,
    deleteShots: null,
    ...(onPage && { print: null }),
  }
}

/** The photo to draw: none while the sheet's photo is missing from the store. */
export function shownPhoto(photo: Photo | 'missing' | undefined) {
  return photo === 'missing' ? undefined : photo
}

/** The statistics of the group and its readouts, for its table, its key values and the statistics box. */
export function statsOf(group: ShotGroup | undefined) {
  const stats = group && groupStatisticsOf(group)
  const keyValues = group && stats ? readouts(stats, group.distance) : []
  return { stats, keyValues }
}

/** A failure, a limit or a leading message shows over the hint, a routine message does not; the focused field's help shows over a routine message. */
export function hintOf(
  status: Status,
  toolHint: string | undefined,
  help: string | undefined,
  t: Translator['t'],
  i18n: I18n,
) {
  const text = status.text?.(t, i18n) ?? ''
  return (status.alert || status.lead ? text : '') || toolHint || (help ? '' : text)
}

/** The last message, worded where it shows, so it follows a language switch; `lead`: a routine message that shows over the tool's hint while it lasts. */
export type Status = { text?: LinguiSay | undefined; alert: boolean; lead?: boolean }

/** Sets the status line; no text clears it. */
export type SayStatus = (text?: LinguiSay, alert?: boolean, lead?: boolean) => void

/** The workbench tab before Expand: the target and the key readouts only. */
export const isCompact = (expand: { expanded: boolean } | undefined) => expand !== undefined && !expand.expanded

/** Phones: the target fills the screen; a bottom sheet holds the panels. */
export const isPhone = (compact: boolean, width: number) => !compact && width > 0 && width < 600

/** Whether the sheet is a drawn target without a shot yet, with the select tool. */
export function isBlank(compact: boolean, tool: Tool, sheet: TargetSheet) {
  return !compact && tool === 'select' && !sheet.photo && sheet.groups.every((g) => !g.shots.length)
}

/** Whether the photo is there and no reference gives it a scale yet. */
export function isUnscaled(sheet: TargetSheet, photo: Photo | 'missing' | undefined, frame: Frame) {
  return !!sheet.photo && photo !== 'missing' && !frame
}

/** The layout switches of the editor's root element. */
export function rootAttrs(wide: boolean, phone: boolean, sheet: boolean) {
  return {
    'data-wide': wide || undefined,
    'data-phone': phone || undefined,
    'data-sheet': sheet || undefined,
  }
}

/** Replaced or removed photos of a sheet, deleted once the saved sheet points at another. */
export type Orphan = { sheet: string; photo: string }

/** The sheet the editor opens next time. */
export function rememberSheet(id: string) {
  try {
    localStorage.setItem(lastSheet, id)
  } catch {}
}

/** Deletes the photo file `old` unless a stored sheet still points at it (`now` is the new photo). */
export async function dropUnusedPhoto(old: string | undefined, now: string | undefined) {
  if (!old || old === now) return
  const used = await storedPhotoIds()
  if (!used.has(old)) discardFile(old)
}

/** Deletes the replaced photos of sheet `sheetId` that its saved sheet no longer shows. */
export async function dropOrphans(orphans: { current: Orphan[] }, sheetId: string, shown: string | undefined) {
  const gone = orphans.current.filter((o) => o.sheet === sheetId && o.photo !== shown)
  orphans.current = orphans.current.filter((o) => !gone.includes(o))
  // a copy made with Save as may point at the photo too
  const used = gone.length ? await storedPhotoIds() : new Set<string>()
  for (const o of gone) if (!used.has(o.photo)) discardFile(o.photo)
}

/** A sheet another tab saved since the delete stays, and this one comes back as a copy (`put` false). */
export async function putBack(
  r: TargetSheetRecord,
  files: { id: string; blob: Blob | undefined }[],
  t: Translator['t'],
) {
  for (const f of files) if (f.blob) await putPhoto(f.id, f.blob)
  const back = { ...r, saved: new Date().toISOString() }
  const put = await putRecordIf(back, undefined)
  const own = put ? back : keptCopy(back, newId(), t)
  if (!put) await putRecords([own])
  return { own, put }
}

/** The group edited: the chosen one, else the first. */
export function activeGroupOf(sheet: TargetSheet, active: string | undefined) {
  return sheet.groups.find((g) => g.id === active) ?? sheet.groups[0]
}

/** The overlay switches of the sheet, else the browser's last choice. */
export function overlaysOf(sheet: TargetSheet, browser: Record<Overlay, boolean>) {
  return sheet.overlays ? overlay<Record<Overlay, boolean>>(defaultOverlays, sheet.overlays) : browser
}

/** The class of the side panels: the page template's panels on /groups only. */
export function panelOf(heading: true | undefined) {
  return heading === undefined ? '' : ' page-panel'
}

/** The editor's height on a phone: from its top edge to the bottom bar, not a flex share of the page. */
export function editorStyle(phoneTop: number | undefined, sheetOpen: boolean): CSSProperties | undefined {
  if (phoneTop === undefined) return undefined
  // with the panels open the photo and the panels below it set the height and the page scrolls
  return sheetOpen
    ? { flex: 'none' }
    : { height: `calc(100dvh - ${phoneTop}px - var(--app-shell-footer-offset, 0px))`, flex: 'none' }
}

/** The hint of the active tool, or what the tool needs next. */
export function toolHintOf(
  tool: Tool,
  frame: Frame,
  pointsDone: number,
  detectHint: string | undefined,
  scoreHint: string | undefined,
  i18n: I18n,
) {
  const first = detectHint ?? scoreHint
  if (first !== undefined) return first
  const keys = i18n._({
    id: 'targetEditor.arrowKeysEnterEsc',
    message: 'Or arrow keys and Enter. Esc cancels.',
  })
  if (toolPoints[tool])
    return i18n._({
      id: 'targetEditor.pointOfTotal',
      message: '{hint} Point {n, decimal} of {total, decimal}. {keys}',
      values: {
        hint: i18n._(refHints[tool as RefKind]),
        n: pointsDone + 1,
        total: toolPoints[tool],
        keys,
      },
    })
  if (tool === 'origin')
    return i18n._({
      id: 'targetEditor.clickPhotoPointTarget',
      message: 'Click the photo point of target (0, 0). {keys}',
      values: { keys },
    })
  if (tool === 'aim')
    return i18n._({
      id: 'targetEditor.clickPointAimActive',
      message: 'Click the point of aim of the active group. {keys}',
      values: { keys },
    })
  if (tool === 'delete')
    return i18n._({
      id: 'targetEditor.clickShotDelete',
      message: 'Click or tap a shot to delete it, or drag a box around shots of the active group.',
    })
  if (tool !== 'shot') return
  return frame
    ? i18n._({
        id: 'targetEditor.clickHoleAddShot',
        message: 'Click a hole to add a shot to the active group.',
      })
    : i18n._(noReference)
}

/** The state the File menu shows for the sheet. */
export function keptOf(failed: boolean, saving: boolean, stored: boolean): Kept {
  if (failed) return 'failed'
  if (saving) return 'saving'
  return stored ? 'saved' : 'blank'
}

/** Packages the active group, frame and raw model proposals for the training-photo export action. */
export function trainingOf(
  group: TrainingData['group'],
  frame: TrainingData['frame'],
  proposals: TrainingData['proposals'],
): TrainingData {
  return { group, frame, proposals, targetName: group?.face?.id }
}

/** Prints the sheet with the browser's print command on /groups (`heading`). */
export function useSheetPrintEvents(
  heading: true | undefined,
  view: ViewRef,
  setPrintBox: Dispatch<SetStateAction<{ x: number; y: number; w: number; h: number } | undefined>>,
) {
  // on /groups the browser's print command (Ctrl+P) prints the sheet, as Export > Print sheet does; the workbench tab leaves it to the workbench report
  const ours = useRef(false)
  usePrintEvents(
    () => {
      const html = document.documentElement
      // Print sheet has set it already
      if (html.dataset.print || !view.current) return
      const box = view.current.extent
      ours.current = true
      html.dataset.print = 'target-sheet'
      flushSync(() => setPrintBox(box))
    },
    () => {
      if (!ours.current) return
      ours.current = false
      delete document.documentElement.dataset.print
      setPrintBox(undefined)
    },
    heading !== undefined,
  )
}
