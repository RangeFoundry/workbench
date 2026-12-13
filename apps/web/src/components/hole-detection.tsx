import type { I18n, MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { ActionIcon, Anchor, Button, NativeSelect, Popover } from '@mantine/core'
import { fromSi, type ShotGroup, type TargetFace, type TargetSheet, toSi } from '@rangefoundry/schema'
import {
  bestTarget,
  type FaceFit,
  type FacePlane,
  type FaceSearch,
  type FlaggedRegion,
  faceLabel,
  fallbackHole,
  fitDiameter,
  fitPicked,
  type HoleProposal,
  type ReferenceCalibration,
  type ReferenceObjectChoice,
  type ReferenceObjectFit,
  sheetLong,
  sizeByHoles,
  type TargetSource,
} from '@rangefoundry/target-recognition'
import { ChevronDown, RotateCcw, RotateCw, X } from 'lucide-react'
import { type Dispatch, type ReactNode, type Ref, type SetStateAction, useEffect, useRef, useState } from 'react'
import { storedPhoto } from '@/platform/user-store.ts'
import { linguiOf, loadEnglish, ungrouped } from '../i18n/lingui.ts'
import type { LinguiSay } from '../i18n/translate.ts'
import { commonCaliber } from '../lib/caliber.ts'
import { type CandidateClass, caliberCandidates, caliberClassesOf, ownCartridges } from '../lib/caliber-candidates.ts'
import { photoGuide } from '../lib/docs-url.ts'
import { errorText } from '../lib/error-text.ts'
import { fetchAllFaces, fetchFace } from '../lib/face-records.ts'
import { type FoundFace, faceGeometry, placedWhole } from '../lib/face-sheet.ts'
import type { Rgb, WorkerReply, WorkerRequest } from '../lib/hole-detection-protocol.ts'
import {
  acceptProposals,
  confirmedHoleDiameters,
  type EditorProposal,
  expectedHoleSize,
  isMaybe,
  localPxPerM,
  proposalsClearOfShots,
  rectangleFromDiagonal,
} from '../lib/hole-proposals.ts'
import { modelRoot } from '../lib/model-root.ts'
import { guideRule, layoutOf, type QualityIssue } from '../lib/photo-quality.ts'
import { referenceCartridgesFor } from '../lib/reference-cartridges.ts'
import { type Frame, targetToView } from '../lib/target-editor.ts'
import { type Point, turnedBox } from '../lib/target-geometry.ts'
import { controlSize } from '../lib/theme.ts'
import { formatQuantity, type UnitSystem, withUnit } from '../lib/units.ts'
import englishMessages from '../locales/en/components/hole-detection.json' with { type: 'json' }
import photoQualityEnglish from '../locales/en/lib/photo-quality.json' with { type: 'json' }
import { popoverWidth } from './app-popover.tsx'
import { SiField } from './si-field.tsx'
import { Message } from './states.tsx'
import type { Tool } from './target-canvas.tsx'
import { useUnits } from './units-settings.tsx'

// its own English and photo-quality.ts's: that module runs in a worker too, so it leaves its English to the modules that show it
loadEnglish(englishMessages, photoQualityEnglish)

type Choices = NonNullable<ShotGroup['detection']>
const defaultContrast = 0.15
const hex = (c: Rgb) => `#${[c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
const rgbOf = (h: string): Rgb => ({
  r: Number.parseInt(h.slice(1, 3), 16),
  g: Number.parseInt(h.slice(3, 5), 16),
  b: Number.parseInt(h.slice(5, 7), 16),
})

type Menu = 'target' | 'caliber' | 'distance' | 'shots'

const lastCaliberKey = 'last-caliber'

/** The hole size the user chose last in this browser, m. */
function lastCaliber() {
  try {
    const d = Number(localStorage.getItem(lastCaliberKey))
    return d > 0 ? d : undefined
  } catch {
    return
  }
}

function keepLastCaliber(d: number) {
  try {
    localStorage.setItem(lastCaliberKey, String(d))
  } catch {
    // storage refused: the size holds for this group only
  }
}

/** What the worker throws that a person can reach, as the lib writes it: shown translated, any other text as it is. */
const workerErrors = [
  /*i18n*/ {
    id: 'holeDetection.regionTooLargeHoles',
    message: 'The region is too large for holes this small; mark a smaller region',
  },
  /*i18n*/ { id: 'holeDetection.holeMustLeast4', message: 'The hole must be at least 4 px across' },
  /*i18n*/ { id: 'holeDetection.regionNeedsLeast3', message: 'A region needs at least 3 points' },
  /*i18n*/ {
    id: 'holeDetection.photoDecodesAnotherSize',
    message: 'The photo decodes at another size than it is shown; detection is off for it.',
  },
  /*i18n*/ { id: 'holeDetection.noCanvas', message: 'No canvas to read the photo.' },
]

type HoleSize = { diameter: number; source: keyof typeof sourceNames }

/** Everything a run takes from the sheet and the group. The hole size is the typed one, else the discipline's, else learned, the bullet's or the marker's, else the last one chosen in this browser, else `fallbackHole`. */
function detectionInputs(o: {
  sheet: TargetSheet
  group: ShotGroup | undefined
  record: TargetFace | undefined
  frame: Frame | undefined
  bullet: number | undefined
  photo: { width: number; height: number } | undefined
  /** The one hole size of the target's caliber classes, m. */
  classSize: number | undefined
}) {
  const { sheet, group, record, frame, bullet, photo, classSize } = o
  const turn = sheet.photoRotation ?? 0
  const choices: Choices = group?.detection ?? {}
  const last = lastCaliber()
  const guess: HoleSize = last ? { diameter: last, source: 'last' } : { diameter: fallbackHole, source: 'guess' }
  const sizeOf = (confirmedDiameters: readonly number[]): HoleSize | undefined => {
    if (!group) return undefined
    const known = expectedHoleSize({
      typedDiameter: choices.expectedHoleDiameter,
      confirmedDiameters,
      bulletDiameter: bullet,
      markerDiameter: sheet.markerDiameter,
    })
    return classSize && known?.source !== 'typed' ? { diameter: classSize, source: 'discipline' } : (known ?? guess)
  }
  const size = group && sizeOf(confirmedHoleDiameters(group))
  /** The size without the one learned from the shots: only a change of it repeats a run, not an edit of the shots a run made. */
  const requested = sizeOf([])
  /** The face of the group on the photo as the sheet knows it (`faceGeometry`), for the detection. */
  const geometry = faceGeometry({
    sheet,
    group,
    record,
    toTarget: frame?.calibration && frame.toTarget,
  })
  /** The marked region, else the face, else the whole turned photo (for the local scale; the run finds the target). */
  const region = searchRegion(choices.region, geometry, size, photo, turn)
  /** One face of several on the sheet: the run keeps to its outline, so the other faces' holes stay out. */
  const faceOnly = !!geometry && (sheet.groups.length > 1 || (record?.bulls?.length ?? 0) > 1)
  return { turn, choices, size, requested, geometry, region, faceOnly, fliers: placedWhole(group, record) }
}

/** Every hole a run finds becomes a shot at once; the unsure ones stay marked amber on the photo, in photo px, as editor state that is not stored (`apps/docs/docs/models/hole-detection.md`). */
export function useHoleDetection({
  sheet,
  sheetId,
  frame,
  group,
  photo,
  bullet,
  onGroup,
  onTurn,
  openCalibrate,
  onFace,
  onObject,
  say,
  tool,
  startTool,
}: {
  sheet: TargetSheet
  /** The sheet's record id: a copy (Save as) shares the photo and the group ids. */
  sheetId: string
  frame: Frame | undefined
  group: ShotGroup | undefined
  /** The photo's size as shown; undefined while it loads or is missing. */
  photo: { width: number; height: number } | undefined
  /** Bullet diameter of the load, m (workbench). */
  bullet: number | undefined
  onGroup: (f: (g: ShotGroup) => ShotGroup, key?: string) => void
  /** Turns the photo to an angle, rad counter-clockwise (one undo step; `key` joins typed edits). */
  onTurn: (angle: number, key?: string) => void
  /** Opens Calibrate (the scale references). */
  openCalibrate: () => void
  /** Calibrates the sheet on a face found on the photo (one undo step). */
  onFace: (found: FoundFace) => void
  /** Calibrates the sheet on a reference object found on the photo (one undo step). */
  onObject: (object: Pick<ReferenceObjectFit, 'centre' | 'calibration'>) => void
  say: (text?: LinguiSay, alert?: boolean, lead?: boolean) => void
  tool: Tool
  startTool: (t: Tool) => void
}) {
  const { i18n } = useLingui()
  const [proposals, setProposals] = useState<EditorProposal[]>([])
  const [rawProposals, setRawProposals] = useState<readonly HoleProposal[]>([])
  /** Regions too large to count: the user places their shots by hand; no statistic sees them. */
  const [flagged, setFlagged] = useState<FlaggedRegion[]>([])
  const [progress, setProgress] = useState<number>()
  const [fellBack, setFellBack] = useState(false)
  const [shape, setShape] = useState<'rectangle' | 'polygon'>('rectangle')
  const [pending, setPending] = useState<Point[]>([])
  /** Where the target came from: found for sure, guessed, a reference object, or the paper's scale; undefined once the user chooses. */
  const [targetSource, setTargetSource] = useState<TargetSource>()
  /** The reference object (coin, card, cartridge or ruler) that gave the scale when no target fit. */
  const [scaleObject, setScaleObject] = useState<ReferenceObjectFit>()
  /** The face whose sheet size gave the paper's scale; undefined: A4. */
  const [paperSheet, setPaperSheet] = useState<TargetFace>()
  /** The paper's longer side as the holes found gave it, mm. */
  const [holesLong, setHolesLong] = useState<number>()
  /** The sheet's scale is still the paper's or the holes' guess. */
  const paperActive = guessActive(targetSource, sheet.references, sheetLong(paperSheet), holesLong)
  /** The face search of a photo without a paper edge: the holes of the next run at the paper's guess give the scale. */
  const holesNext = useRef<{ search: FaceSearch<TargetFace>; paper: Point[] }>(undefined)
  /** The chip whose change menu is open. */
  const [menu, setMenu] = useState<Menu>()
  const targetChip = useRef<HTMLButtonElement>(null)
  /** What the face search found on this photo (photo px), for the choice and the fallback. */
  const [found, setFound] = useState<FaceSearch<TargetFace>>()
  /** The record of the active group's face, for the label the detection takes. */
  const [record, setRecord] = useState<TargetFace>()
  /** The black diameter typed when no face fits, m. */
  const [diameter0, setDiameter] = useState<number>()
  /** The photo's quality problems from the last face search; undefined before one. */
  const [quality, setQuality] = useState<QualityIssue[]>()
  /** A face was applied and the auto run waits for the sheet to follow. */
  const awaiting = useRef(false)
  /** A run gave its result: the chips show it. */
  const [result, setResult] = useState(false)
  /** The id of a photo just added: the auto run starts once it has loaded. */
  const addedPhoto = useRef<string | undefined>(undefined)
  const worker = useRef<Worker | undefined>(undefined)
  /** View units per screen px, from the last drawing of the layer. */
  const unit = useRef(1)
  /** Photo px per m of the run whose amber marks show, for the measured hole of an accepted proposal. */
  const runScale = useRef(1)
  /** Whether that run measured its hole size: else an accepted proposal keeps no hole diameter. */
  const runMeasured = useRef(false)
  /** The group as last rendered: a run's reply sees the shots placed while it ran. */
  const shownGroup = useRef(group)
  /** The tool as last rendered: a run's reply keeps a tool the user picked while it ran. */
  const shownTool = useRef(tool)
  /** The sheet's references as last rendered: a calibration made while the holes are sized wins over their guess. */
  const shownReferences = useRef(sheet.references)
  useEffect(() => {
    shownGroup.current = group
    shownTool.current = tool
    shownReferences.current = sheet.references
  })
  /** The requested hole size of the last run (source and m) and the size it used, m: another request that changes the size used detects again. */
  const ranAt = useRef<{ request: string | undefined; hole: number } | undefined>(undefined)
  const { system } = useUnits()
  const { classes, picked, setCaliber } = useCaliberClasses(group)
  const { turn, choices, size, requested, geometry, region, faceOnly, fliers } = detectionInputs({
    sheet,
    group,
    record,
    frame,
    bullet,
    photo,
    classSize: sameSize(classes?.list),
  })
  const request = requested && `${requested.source} ${requested.diameter}`

  /** Counts stops, so pending photo and face reads cannot resume a cancelled operation. */
  const stops = useRef(0)
  const stop = () => {
    stops.current++
    worker.current?.terminate()
    worker.current = undefined
    setProgress(undefined)
  }
  // another photo, sheet or group: its proposals and a run on the old one go
  useEffect(() => {
    stop()
    setProposals([])
    setRawProposals([])
    setFlagged([])
    setFound(undefined)
    setQuality(undefined)
    setTargetSource(undefined)
    setScaleObject(undefined)
    setMenu(undefined)
    setResult(false)
    setFellBack(false)
    awaiting.current = false
    ranAt.current = undefined
    holesNext.current = undefined
    return stop
  }, [sheet.photo, sheetId, group?.id])
  // a photo just added: the face search and the auto run start without a click
  useEffect(() => {
    if (!addedPhoto.current || addedPhoto.current !== sheet.photo || !photo || !group) return
    addedPhoto.current = undefined
    start()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once the added photo has loaded
  }, [sheet.photo, photo, group?.id])
  // a turn moves the photo under the proposals
  useEffect(() => {
    stop()
    setProposals([])
    setRawProposals([])
    setFlagged([])
    setFound(undefined)
    setTargetSource(undefined)
    setScaleObject(undefined)
    setResult(false)
    holesNext.current = undefined
  }, [turn])
  const faceId = group?.face?.id
  useEffect(() => {
    setRecord(undefined)
    if (!faceId) return
    // a read for an earlier target that ends late does not replace the current one
    let live = true
    fetchFace(faceId).then(
      (f) => live && setRecord(f),
      () => {},
    )
    return () => {
      live = false
    }
  }, [faceId])
  /** A guessed size is no measurement: its shots keep no hole diameter. */
  const measured = size?.source !== 'guess' && size?.source !== 'last'
  useEffect(() => {
    if (tool !== 'region') setPending([])
  }, [tool])
  const setChoice = (patch: Partial<Choices>, key: string) =>
    onGroup((g) => {
      const next: Record<string, unknown> = { ...g.detection, ...patch }
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]
      return { ...g, detection: next as Choices }
    }, `detection ${key} ${group?.id}`)

  /** One request to a worker of its own; its replies until the last. */
  function ask(request: WorkerRequest, onReply: (m: WorkerReply) => void) {
    worker.current?.terminate()
    const w = new Worker(new URL('../lib/hole-detection.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.current = w
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      if (worker.current !== w) return
      const m = e.data
      if (m.kind === 'progress') return setProgress(m.done)
      if (m.kind === 'fallback') return setFellBack(true)
      stop()
      if (m.kind === 'error') {
        const known = workerErrors.find((e) => linguiOf('en')._(e) === m.message)
        return say((_, i18n) => (known ? i18n._(known) : m.message), true)
      }
      onReply(m)
    }
    w.onerror = (e) => {
      if (worker.current !== w) return
      failed(e.message)
    }
    if (request.kind !== 'face') setFellBack(false)
    w.postMessage(request.kind === 'face' ? request : { ...request, model: modelRoot() })
  }

  const failed = (error?: unknown) => {
    stop()
    say(
      (_, i18n) =>
        [
          i18n._({
            id: 'holeDetection.holeDetectionFailedBrowser',
            message: 'Hole detection failed in this browser.',
          }),
          error ? errorText(error) : '',
          i18n._({
            id: 'holeDetection.trySmallerPhotoAnother',
            message: 'Try a smaller photo or another browser.',
          }),
        ]
          .filter(Boolean)
          .join(' '),
      true,
    )
  }

  async function photoBlob() {
    if (!sheet.photo || !photo) return
    const stopped = stops.current
    const blob = await storedPhoto(sheet.photo).catch(() => undefined)
    if (stops.current !== stopped) return
    if (!blob)
      say(
        (_, i18n) =>
          i18n._({
            id: 'holeDetection.photoNotInBrowser',
            message: 'The photo is not in this browser.',
          }),
        true,
      )
    return blob
  }

  /** On the marked region, else the paper; every hole found becomes a shot (`show`). */
  async function run() {
    if (!frame?.calibration || !size || !region || !photo || !group) return
    const hole0 = size.diameter
    // running from the click on: a second click cannot start another run
    setProgress(0)
    const stopped = stops.current
    const blob = await photoBlob()
    if (stops.current !== stopped) return
    if (!blob) return setProgress(undefined)
    const pxPerM = localPxPerM(frame, region)
    ranAt.current = { request, hole: hole0 }
    const detect = {
      kind: 'detect' as const,
      photo: blob,
      width: photo.width,
      height: photo.height,
      photoRotation: turn,
      ...(choices.region && { region: choices.region }),
      ...(geometry && { face: geometry }),
      ...(faceOnly && { faceOnly }),
      ...(fliers && { fliers }),
      pxPerM,
      holeDiameter: hole0,
      minContrast: defaultContrast,
      // an example hole's color and polarity, else the color axis of the region's strongest blobs
      ...(choices.backing || choices.polarity
        ? {
            ...(choices.backing && { backing: rgbOf(choices.backing) }),
            ...(choices.polarity && { polarity: choices.polarity }),
          }
        : { auto: true }),
    }
    const fromHoles = paperActive ? holesNext.current : undefined
    if (fromHoles && (await sizedByHoles(fromHoles, detect))) return
    ask(detect, (m) => {
      if (m.kind === 'proposals') show(m, m.holeDiameter ?? hole0, pxPerM)
    })
  }

  /** On a photo without a paper edge the holes of sizing runs give the scale (`sizeByHoles`) and the run repeats at it; false when they give none. A calibration made meanwhile cancels the run and keeps its scale. A cancelled sizing run never ends, as a cancelled run. */
  async function sizedByHoles(
    { search, paper }: { search: FaceSearch<TargetFace>; paper: Point[] },
    detect: Extract<WorkerRequest, { kind: 'detect' }>,
  ) {
    const propose = (pxPerMm: number) =>
      new Promise<HoleProposal[]>((resolve) => {
        // a reply ends its worker's progress, not the sizing's: the controls stay blocked until the next worker starts
        setProgress(0)
        ask({ ...detect, pxPerM: pxPerMm / toSi('length', 1), measure: true }, (m) => {
          if (m.kind === 'proposals') resolve(m.proposals)
        })
      })
    const scale = { pxPerMm: detect.pxPerM * toSi('length', 1), bulletMm: fromSi('length', detect.holeDiameter) }
    const references = shownReferences.current
    const best = await sizeByHoles(search, paper, scale, propose)
    holesNext.current = undefined
    if (shownReferences.current !== references) {
      cancel()
      return true
    }
    if (!best) {
      setProgress(0)
      return false
    }
    setTargetSource('holes')
    setHolesLong(best.longMm)
    applySquare(best.centre, best.long, best.longMm)
    awaiting.current = true
    say((_, i18n) =>
      i18n._({
        id: 'holeDetection.noTargetHolesScale',
        message:
          'No target and no paper edge found: the scale is a guess from the holes, taken as {diameter} across. Choose a target or calibrate for a true scale.',
        values: { diameter: withUnit('length', system, detect.holeDiameter) },
      }),
    )
    return true
  }

  /** A run's holes become shots at once, in place of the shots of an earlier run; the unsure ones stay marked on the photo. Returns their count. */
  function show(
    m: { proposals: HoleProposal[]; flagged: FlaggedRegion[] },
    hole: number,
    pxPerM: number,
    measuredHole = measured,
  ) {
    const now = shownGroup.current
    if (!now || !frame) return 0
    const byHand = (g: ShotGroup) => ({
      ...g,
      shots: g.shots.filter((s) => s.placement !== 'detected'),
    })
    const clear = proposalsClearOfShots(
      m.proposals.map((p, i) => ({ ...p, id: i })),
      byHand(now),
      frame,
      hole * pxPerM,
    )
    const list = clear.slice(0, Math.max(0, 1000 - byHand(now).shots.length))
    const unsure = list.filter(isMaybe)
    onGroup((g) => acceptProposals(byHand(g), list, frame, pxPerM, measuredHole).group)
    runScale.current = pxPerM
    runMeasured.current = measuredHole
    setProposals(unsure)
    setRawProposals(m.proposals)
    setFlagged(m.flagged)
    setResult(true)
    // a tap on the photo adds a missed hole
    if (shownTool.current === 'select' || shownTool.current === 'delete') startTool('shot')
    say(
      (_, i18n) =>
        `${i18n._('holeDetection.shotsFoundUnsure', { count: list.length, unsure: unsure.length }, { message: '{count, plural, one {# shot found} other {# shots found}}, {unsure, decimal} unsure (amber). Tap an amber hole to remove it, tap the photo to add a missed hole.', formats: ungrouped })}${list.length < clear.length ? ` ${i18n._({ id: 'targetEditor.groupHoldsMost1000', message: 'A group holds at most 1000 shots.' })}` : ''}${flaggedNote(m.flagged, i18n)}`,
      false,
      // the result shows first, then the Shot tool's hint
      true,
    )
    return list.length
  }

  /** One sure target sets the scale, the center and the ring scoring; else the best of the faces that fit does as a guess, else a known-size reference object gives the scale, else the paper as a face's sheet or A4 (`thenDetect`: the run follows). */
  async function recognise(thenDetect: boolean, replacePaper = false) {
    if (!photo) return
    setProgress(0)
    const stopped = stops.current
    const blob = await photoBlob()
    if (stops.current !== stopped) return
    if (!blob) return setProgress(undefined)
    // without the network no target or catalogue cartridge is known: coins, cards, rulers and paper still work locally
    const [faces, cartridges] = await Promise.all([
      fetchAllFaces().catch((): TargetFace[] => []),
      referenceCartridgesFor({
        diameterM: size?.diameter,
        isGuess: size?.source === 'guess',
        classCartridges: picked?.cartridges ?? classes?.list.flatMap((c) => c.cartridges),
        loadId: sheet.load,
      }).catch(() => []),
    ])
    if (stops.current !== stopped) return
    ask(
      {
        kind: 'face',
        photo: blob,
        width: photo.width,
        height: photo.height,
        photoRotation: turn,
        faces,
        ...(cartridges.length > 0 && { cartridges }),
        // a calibrated sheet gives the size, so faces of another size drop out of the search
        ...(frame?.calibration &&
          !replacePaper &&
          region && { pxPerMm: localPxPerM(frame, region) * toSi('length', 1) }),
        ...(size && { holeDiameter: size.diameter }),
        layout: layoutOf(record),
      },
      (m) => {
        if (m.kind !== 'face') return
        setFound(m.search)
        setQuality(m.quality)
        try {
          // the group's record from the faces just read: the record state may not have loaded yet
          const groupRecord = faces.find((f) => f.id === group?.face?.id) ?? record
          applyBest(
            m.search,
            { outline: m.paper, edge: m.paperEdge },
            m.referenceObject,
            { faces, record: groupRecord },
            { thenDetect, replacePaper },
          )
        } catch (e) {
          failed(e)
        }
      },
    )
  }

  function applyObject(object: ReferenceObjectFit, source: 'object' | 'object-guessed', thenDetect: boolean) {
    setScaleObject(object)
    setTargetSource(source)
    onObject(object)
    awaiting.current = thenDetect
    say((_, i18n) =>
      object.sure
        ? i18n._({
            id: 'holeDetection.scaleFromObject',
            message: 'No target found: scale from {object}.',
            values: { object: referenceObjectLabel(object, i18n) },
          })
        : i18n._({
            id: 'holeDetection.scaleFromObjectGuessed',
            message: 'No target found: scale guessed from {object}. Open Scale to pick another.',
            values: { object: referenceObjectLabel(object, i18n) },
          }),
    )
  }

  function pickObjectChoice(choice: ReferenceObjectChoice) {
    if (!scaleObject) return
    const next: ReferenceObjectFit = {
      ...scaleObject,
      id: choice.id,
      name: choice.name,
      isCase: choice.isCase,
      sure: true,
      pxPerMm: choice.pxPerMm,
      calibration: choice.calibration,
    }
    setScaleObject(next)
    setTargetSource('object')
    onObject(next)
    say((_, i18n) =>
      i18n._({
        id: 'holeDetection.scaleSetObject',
        message: 'Scale set to {object}.',
        values: { object: referenceObjectLabel(next, i18n) },
      }),
    )
  }

  function applyBest(
    search: FaceSearch<TargetFace>,
    { outline: paper, edge }: { outline: Point[]; edge: boolean },
    referenceObject: ReferenceObjectFit | undefined,
    { faces, record: groupRecord }: { faces: readonly TargetFace[]; record: TargetFace | undefined },
    { thenDetect, replacePaper }: { thenDetect: boolean; replacePaper: boolean },
  ) {
    const best = bestTarget(search, paper, referenceObject, {
      calibrated: !!frame?.calibration,
      replacePaper,
      record: groupRecord,
      faces,
      paperEdge: edge,
    })
    // without a paper edge the paper's guess only sizes the holes of the next run, which then give the scale
    holesNext.current = !edge && (best?.source === 'paper' || (!best && replacePaper)) ? { search, paper } : undefined
    // a sheet calibrated already keeps its scale, rotation and origin
    if (!best) {
      say((_, i18n) =>
        i18n._({
          id: 'holeDetection.noTargetKeepScale',
          message: 'No target found: the scale stays as calibrated.',
        }),
      )
      if (thenDetect) run().catch(failed)
      return
    }
    if ('object' in best) return applyObject(best.object, best.source, thenDetect)
    setScaleObject(undefined)
    setTargetSource(best.source)
    if ('fit' in best) return applyFit(best.fit, thenDetect)
    // bestTarget gives the holes only with the holes of a run, which `sizeByHoles` passes
    if (best.source === 'holes') return
    const { centre, long, longMm, sheet: sheetFace } = best
    setPaperSheet(sheetFace)
    applySquare(centre, long, longMm)
    awaiting.current = thenDetect
    say((_, i18n) =>
      sheetFace
        ? i18n._({
            id: 'holeDetection.noTargetSheetScale',
            message:
              'No target found: the scale is a guess from the paper, taken as the sheet of {face}. Choose a target or calibrate for a true scale.',
            values: { face: sheetFace.name },
          })
        : i18n._({
            id: 'holeDetection.noTargetPaperScale',
            message:
              'No target found: the scale is a guess from the paper, taken as A4. Choose a target or calibrate for a true scale.',
          }),
    )
  }

  /** The square about the paper's longer side (`long` photo px, `longMm` mm), as a face plane: the scale without a target. */
  function applySquare(c: Point, long: number, longMm: number) {
    const half = long / 2
    onFace({
      centre: c,
      corners: [
        { x: c.x - half, y: c.y - half },
        { x: c.x + half, y: c.y - half },
        { x: c.x + half, y: c.y + half },
        { x: c.x - half, y: c.y + half },
      ],
      outer: longMm / 2,
    })
  }

  /** The sheet calibrated on a face or on a black area of a typed diameter. */
  function applyFit(fit: FaceFit<TargetFace> | FacePlane, thenDetect: boolean, event?: string) {
    const face = 'face' in fit ? fit.face : undefined
    onFace({
      ...(face && {
        id: face.id,
        ...(event && { event }),
        federation: face.federation,
        events: face.events.map((e) => ({
          id: e.id,
          distance: toSi('length', e.distance.value),
          ...(e.federation && { federation: e.federation }),
        })),
      }),
      ...('bull' in fit && { bull: fit.bull }),
      centre: fit.centre,
      corners: fit.corners,
      outer: fit.outer,
    })
    awaiting.current = thenDetect
    say((_, i18n) =>
      face
        ? fit.approximate
          ? i18n._({
              id: 'holeDetection.scaleCenterEllipsesOne',
              message:
                '{face}: scale and center from {count, decimal} ellipses (one ellipse, the center is approximate under tilt).',
              values: { face: face.name, count: fit.ellipses },
            })
          : i18n._({
              id: 'holeDetection.scaleCenterEllipses',
              message: '{face}: scale and center from {count, decimal} ellipses.',
              values: {
                face: face.name,
                count: fit.ellipses,
              },
            })
        : i18n._({
            id: 'holeDetection.scaleCenterBlackArea',
            message: 'Scale and center from the black area (approximate under tilt).',
          }),
    )
  }

  // once a target or the paper calibrated the sheet and the target's record and caliber classes loaded: the run goes on; later another hole size repeats it, while a new target, caliber of the same size or distance only rescores
  useEffect(() => {
    const face = group?.face
    if (!frame?.calibration || !photo || (face && (record?.id !== face.id || !classes))) return
    if (awaiting.current) {
      awaiting.current = false
      return void run().catch(failed)
    }
    const last = ranAt.current
    if (result && request && last && request !== last.request) {
      if (size?.diameter !== last.hole) {
        if (shouldRetryReference(sheet.references, paperActive, scaleObject, group?.face))
          recognise(true, true).catch(failed)
        else run().catch(failed)
      } else {
        // the run used this size already, as a learned one
        last.request = request
      }
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- when the sheet, the record, the classes or the requested hole size change
  }, [frame, record, photo, classes, request])

  /** The user picked a face (and its event) of the choice: its fit from the rings found. */
  async function pickFace(value: string) {
    if (!found || !value) return
    const stopped = stops.current
    const [id = '', event] = value.split('|')
    const fit =
      [...found.fits, ...found.alike].find((f) => f.face.id === id) ??
      (await fetchFace(id).then(
        (f) => fitPicked(found, f),
        () => undefined,
      ))
    if (stops.current !== stopped) return
    if (!fit)
      return say(
        (_, i18n) =>
          i18n._({
            id: 'holeDetection.targetNotFitEllipses',
            message: 'This target does not fit the ellipses found.',
          }),
        true,
      )
    setScaleObject(undefined)
    setTargetSource(undefined)
    applyFit(fit, false, event)
  }

  /** The target search and the detection, without a question: what is not found is guessed and shown as a chip to change. */
  function start() {
    if (!frame?.calibration) return void recognise(true).catch(failed)
    run().catch(failed)
  }

  function cancel() {
    stop()
    say((_, i18n) => i18n._({ id: 'holeDetection.detectionCancelled', message: 'Detection cancelled.' }))
  }

  /** The example's hole size, contrast, polarity and color become the choices (`detectFromExample`), and its proposals show. */
  async function pickExample(at: Point) {
    const blob = await photoBlob()
    if (!blob || !photo || !frame?.calibration || !group) return
    const pxPerM = localPxPerM(frame, [at])
    setProgress(0)
    ask(
      {
        kind: 'example',
        photo: blob,
        width: photo.width,
        height: photo.height,
        photoRotation: turn,
        at,
        ...(choices.region && { region: choices.region }),
        ...(geometry && { face: geometry }),
        ...(faceOnly && { faceOnly }),
        ...(fliers && { fliers }),
        pxPerM,
        holeDiameter: size?.diameter ?? 0.006,
        minContrast: defaultContrast,
      },
      (m) => {
        if (m.kind !== 'proposals') return
        const ex = m.example
        if (!ex || m.holeDiameter === undefined)
          return say(
            (_, i18n) =>
              i18n._({
                id: 'holeDetection.noHolesFromThere',
                message: 'No holes found from there: click the middle of a hole clear of print.',
              }),
            true,
          )
        // one undo step: the example's color, size and polarity, and the default threshold
        setChoice(
          {
            backing: ex.backing && hex(ex.backing),
            expectedHoleDiameter: m.holeDiameter,
            minContrast: undefined,
            polarity: ex.polarity,
          },
          'example',
        )
        // the example measured its hole: a guessed size before it no longer applies
        show(m, m.holeDiameter, pxPerM, true)
      },
    )
  }

  /** A click of the region or example tool; true when it was one. */
  function onPoint(p: Point): boolean {
    if (tool === 'example') {
      startTool('select')
      pickExample(p).catch(failed)
      return true
    }
    if (tool !== 'region') return false
    const click = regionClick(shape, pending, p, 6 * unit.current)
    if ('pending' in click) {
      setPending(click.pending)
      return true
    }
    setChoice({ region: click.region }, 'region')
    startTool('select')
    return true
  }

  /** The index of the shot on an unsure hole; -1 once it is removed or moved away. */
  const shotOn = (p: Point) =>
    frame && group
      ? group.shots.findIndex((s) => {
          const v = targetToView(frame, s)
          return Math.hypot(v.x - p.x, v.y - p.y) < 0.5
        })
      : -1
  /** A tap on an unsure hole: its shot goes, or comes back. */
  const toggle = (p: EditorProposal) => {
    if (!frame || !group) return
    const at = shotOn(p)
    if (at < 0 && group.shots.length >= 1000)
      return say((_, i18n) =>
        i18n._({
          id: 'targetEditor.groupHoldsMost1000',
          message: 'A group holds at most 1000 shots.',
        }),
      )
    if (at < 0) onGroup((g) => acceptProposals(g, [p], frame, runScale.current, runMeasured.current).group)
    else onGroup((g) => ({ ...g, shots: g.shots.filter((_, i) => i !== at) }))
    say((_, i18n) =>
      at < 0
        ? i18n._({
            id: 'holeDetection.unsureCountedAgain',
            message: 'Unsure hole counted as a shot again.',
          })
        : i18n._({
            id: 'holeDetection.unsureRemoved',
            message: 'Unsure hole removed. Tap it again to count it.',
          }),
    )
  }
  const keepAll = () => {
    setProposals([])
    say((_, i18n) =>
      i18n._({
        id: 'holeDetection.amberMarksCleared',
        message: 'Amber marks cleared: the shots stay as they are.',
      }),
    )
  }

  const hint = toolHint(tool, shape, pending.length, i18n)

  const layer = (k: number) => {
    unit.current = k
    return (
      <ProposalLayer
        k={k}
        region={choices.region}
        pending={tool === 'region' ? pending : []}
        unsure={proposals.map((p) => ({ ...p, counted: shotOn(p) >= 0 }))}
        flagged={flagged}
        holePx={size && frame && region ? size.diameter * localPxPerM(frame, region) : 12 * k}
        onToggle={toggle}
      />
    )
  }

  const progressBar = progress !== undefined && (
    <div
      className="detect-progress"
      role="progressbar"
      aria-label={i18n._({ id: 'holeDetection.title', message: 'Hole detection' })}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
    >
      <span style={{ width: `${progress * 100}%` }} />
    </div>
  )

  const running = progress !== undefined
  const fellBackNote = fellBack && (
    <Message severity="info" compact>
      {i18n._({
        id: 'holeDetection.modelFellBack',
        message: 'The hole model did not load; the classical detector ran instead.',
      })}
    </Message>
  )
  const runButton = (
    <RunButton progress={progress} photo={photo !== undefined} again={result} onCancel={cancel} onStart={start} />
  )

  const regionRow = (
    <RegionRow
      region={choices.region}
      tool={tool}
      shape={shape}
      enabled={Boolean(photo && frame)}
      onShape={(sh) => {
        setShape(sh)
        setPending([])
        toolFromMenu('region')
      }}
      onRegionOff={() => setChoice({ region: undefined }, 'region')}
    />
  )

  const choicesOfFaces = faceChoices(found, system, i18n)
  const turnBy = (d: number) => onTurn(turn + d)
  const commitDiameter = (si: number | undefined) => {
    setDiameter(si)
    const plane = found && si ? fitDiameter(found, fromSi('length', si)) : undefined
    if (plane) {
      setScaleObject(undefined)
      setTargetSource(undefined)
      applyFit(plane, false)
    } else if (si)
      say(
        (_, i18n) =>
          i18n._({
            id: 'holeDetection.findTargetFirstBlack',
            message: 'Find the target first: no black area is known.',
          }),
        true,
      )
  }
  const calibrated = Boolean(frame?.calibration)
  /** The number of scale references; undefined while the sheet has no scale. */
  const references = calibrated ? sheet.references.length : undefined
  /** A tool on the photo starts with the menus closed. */
  const toolFromMenu = (t: Tool) => {
    setMenu(undefined)
    startTool(t)
  }
  /** A size the user chose: remembered for the next photo in this browser. */
  const commitHoleSize = (si: number | undefined) => {
    if (si) keepLastCaliber(si)
    setChoice({ expectedHoleDiameter: si }, 'expectedHoleDiameter')
  }
  /** The result above the photo: a chip for each value, with its change menu. */
  function chipRow() {
    if (!group || !sheet.photo) return
    const { candidates, caliber } = caliberChoice(classes, picked, size)
    const words = chipWords({ size, caliber, targetSource, paperSheet, system, i18n })
    const toCheck = proposals.filter((p) => shotOn(p) >= 0).length + flagged.length + (quality?.length ?? 0)
    const chip = { menu, setMenu }
    const first = targetChipSummary({
      calibrated,
      references: sheet.references,
      group,
      record,
      scaleObject,
      targetSource,
      paperActive,
      targetNote: words.targetNote,
      i18n,
    })
    return (
      <div className="detect-chips" data-detect-result={result ? '' : undefined}>
        <Chip
          {...chip}
          ref={targetChip}
          id="target"
          label={first.label}
          value={first.value}
          note={first.note}
          warn={first.warn}
        >
          {first.object && first.object.choices.length > 1 && (
            <ReferenceObjectChoices object={first.object} onPick={pickObjectChoice} />
          )}
          <ScaleStep
            references={references}
            scaleLabel={first.scaleLabel}
            choices={choicesOfFaces}
            chosen={chosenFace(group, choicesOfFaces)}
            running={running}
            canFind={Boolean(photo)}
            diameter={diameter0}
            onPickFace={pickFace}
            onDiameter={commitDiameter}
            onFind={() => recognise(false, paperActive)}
            onCalibrate={() => {
              setMenu(undefined)
              openCalibrate()
            }}
          />
          <RotateStep turn={turn} running={running} onTurnBy={turnBy} onTurn={onTurn} />
        </Chip>
        <Chip
          {...chip}
          id="caliber"
          label={i18n._({ id: 'holeDetection.caliber', message: 'Caliber' })}
          value={words.caliber}
          note={words.caliberNote}
          warn={size?.source === 'guess'}
        >
          {candidates.length > 0 && (
            <div className="prop-grid">
              <div className="prop-row detect-wide">
                <span className="prop-label">
                  {i18n._({ id: 'holeDetection.caliberClass', message: 'Caliber class' })}
                </span>
                <span className="prop-value row-buttons caliber-chips">
                  {candidates.map((c) => (
                    <Button
                      key={c.id}
                      size={controlSize.row.button}
                      variant={c.id === caliber?.id ? 'filled' : 'default'}
                      aria-pressed={c.id === caliber?.id}
                      onClick={() => {
                        setCaliber(c)
                        commitHoleSize(c.diameter)
                      }}
                    >
                      {c.name}
                    </Button>
                  ))}
                </span>
              </div>
            </div>
          )}
          <ExampleStep
            holeDiameter={choices.expectedHoleDiameter}
            size={size}
            tool={tool}
            canPick={Boolean(photo) && calibrated && !running}
            calibrated={calibrated}
            regionRow={regionRow}
            onHoleSize={commitHoleSize}
            onPick={() => toolFromMenu('example')}
          />
        </Chip>
        <Chip
          {...chip}
          id="distance"
          label={i18n._({ id: 'holeDetection.distance', message: 'Distance' })}
          value={withUnit('range', system, group.distance)}
        >
          <div className="prop-grid">
            <SiField
              spec={{
                key: 'distance',
                label: /*i18n*/ { id: 'holeDetection.distance', message: 'Distance' },
                help: /*i18n*/ {
                  id: 'holeDetection.distanceHelp',
                  message: 'Muzzle to target. The angles (MOA, mrad) use it; the shots stay where they are.',
                },
                quantity: 'range',
                min: 0,
                positive: true,
                required: true,
              }}
              si={group.distance}
              onCommit={(si) => si && onGroup((g) => ({ ...g, distance: si }), `distance ${group.id}`)}
            />
          </div>
        </Chip>
        <Chip
          {...chip}
          id="shots"
          label={i18n._({ id: 'holeDetection.shots', message: 'Shots' })}
          value={String(group.shots.length)}
          note={
            toCheck
              ? i18n._({
                  id: 'holeDetection.toCheck',
                  message: '{count, decimal} to check',
                  values: { count: toCheck },
                })
              : undefined
          }
          warn={toCheck > 0}
        >
          <div className="prop-grid">
            <p className="detect-note wide">
              {i18n._({
                id: 'holeDetection.holesCountAsShots',
                message:
                  'Every hole found counts as a shot. Tap the photo to add a missed hole; select a shot and press Delete to remove it.',
              })}
            </p>
            {proposals.length > 0 && (
              <>
                <p className="detect-note wide" data-unsure-note>
                  {i18n._(
                    'holeDetection.unsureHolesAmber',
                    { count: proposals.length },
                    {
                      message:
                        '{count, plural, one {# unsure hole is amber on the photo.} other {# unsure holes are amber on the photo.}} Tap one to remove it, tap it again to count it.',
                      formats: ungrouped,
                    },
                  )}
                </p>
                <Button size={controlSize.row.button} variant="default" className="wide" onClick={keepAll}>
                  {i18n._({
                    id: 'holeDetection.clearAmberMarks',
                    message: 'Checked: clear the amber marks',
                  })}
                </Button>
              </>
            )}
            {flagged.length > 0 && <p className="detect-note wide">{flaggedNote(flagged, i18n).trim()}</p>}
            {runButton}
            {fellBackNote}
          </div>
          {quality && <QualityNotes issues={quality} />}
        </Chip>
      </div>
    )
  }

  /** A photo just added to the sheet: detection starts once it has loaded. */
  const photoAdded = (id: string) => {
    addedPhoto.current = id
  }

  /** Opens the target chip's change menu; undefined while no chips show. */
  const openTarget =
    group && sheet.photo
      ? () => {
          // the focus scrolls the chip into view (a phone scrolls it away) and is where the menu returns it
          targetChip.current?.focus()
          setMenu('target')
        }
      : undefined

  return { onPoint, hint, layer, chips: chipRow(), progressBar, photoAdded, openTarget, rawProposals }
}

/** The caliber classes of the group's target with the user's own cartridges, and the class picked; `classes` is undefined while they load. */
function useCaliberClasses(group: ShotGroup | undefined) {
  const [loaded, setLoaded] = useState<{
    face: string
    list: CandidateClass[]
    mine: ReadonlySet<string>
  }>()
  const [picked, setCaliber] = useState<CandidateClass>()
  const face = group?.face
  const key = face ? `${face.id}|${face.event ?? ''}` : undefined
  useEffect(() => {
    setCaliber(undefined)
    if (!face || !key) return
    let live = true
    Promise.all([caliberClassesOf(face), ownCartridges()]).then(
      ([list, mine]) => live && setLoaded({ face: key, list, mine }),
      () => live && setLoaded({ face: key, list: [], mine: new Set() }),
    )
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on another group, face or event only
  }, [group?.id, key])
  return { classes: loaded?.face === key ? loaded : undefined, picked, setCaliber }
}

/** The discipline's classes, the likeliest first, and the one the hole size stands for: the one picked, else the first of that size. */
function caliberChoice(
  classes: { list: CandidateClass[]; mine: ReadonlySet<string> } | undefined,
  picked: CandidateClass | undefined,
  size: HoleSize | undefined,
) {
  const { candidates } = caliberCandidates(classes?.list ?? [], size, classes?.mine ?? new Set())
  const caliber =
    picked && picked.diameter === size?.diameter ? picked : candidates.find((c) => c.diameter === size?.diameter)
  return { candidates, caliber }
}

/** True when a caliber change should re-search for a catalogue cartridge on the sheet. */
function shouldRetryReference(
  refs: TargetSheet['references'],
  paperActive: boolean,
  scaleObject: ReferenceObjectFit | undefined,
  face: ShotGroup['face'],
): boolean {
  if (face) return false
  if (paperActive) return true
  return scaleObject?.kind === 'cartridge' && matchesObjectCalibration(refs, scaleObject.calibration)
}

/** True when `refs` is the single reference created from `cal` (false after manual edits or undo). */
function matchesObjectCalibration(refs: TargetSheet['references'], cal: ReferenceCalibration): boolean {
  if (refs.length !== 1) return false
  const [ref] = refs
  if (!ref) return false
  if (cal.kind === 'rectangle') {
    if (ref.kind !== 'rectangle') return false
    if (
      Math.abs(ref.width - toSi('length', cal.widthMm)) > 1e-9 ||
      Math.abs(ref.height - toSi('length', cal.heightMm)) > 1e-9
    )
      return false
    return ref.corners.every(
      (p, i) =>
        Math.abs(p.x - (cal.corners[i]?.x ?? Number.NaN)) < 1e-6 &&
        Math.abs(p.y - (cal.corners[i]?.y ?? Number.NaN)) < 1e-6,
    )
  }
  if (ref.kind !== 'line') return false
  return (
    Math.abs(ref.length - toSi('length', cal.lengthMm)) <= 1e-9 &&
    Math.abs(ref.a.x - cal.a.x) < 1e-6 &&
    Math.abs(ref.a.y - cal.a.y) < 1e-6 &&
    Math.abs(ref.b.x - cal.b.x) < 1e-6 &&
    Math.abs(ref.b.y - cal.b.y) < 1e-6
  )
}

/** True while the sheet keeps the scale `source` guessed from the paper (`paperLong` mm) or the holes (`holesLong` mm). */
function guessActive(
  source: TargetSource | undefined,
  refs: TargetSheet['references'],
  paperLong: number,
  holesLong: number | undefined,
): boolean {
  if (source === 'paper') return isPaperCalibration(refs, paperLong)
  return source === 'holes' && holesLong !== undefined && isPaperCalibration(refs, holesLong)
}

/** The sources whose scale the photo's paper or holes guess, and the sources whose chip warns. */
const scaleGuesses: ReadonlySet<TargetSource | undefined> = new Set(['paper', 'holes'])
const warned: ReadonlySet<TargetSource | undefined> = new Set(['guessed', 'paper', 'holes'])

/** True when `refs` is the single square of side `longMm` created by the paper-edge fallback. */
function isPaperCalibration(refs: TargetSheet['references'], longMm: number): boolean {
  if (refs.length !== 1) return false
  const [ref] = refs
  const side = toSi('length', longMm)
  return ref?.kind === 'rectangle' && Math.abs(ref.width - side) <= 1e-9 && Math.abs(ref.height - side) <= 1e-9
}

/** Display fields for the first chip: either a target face or a detected reference-object scale. */
function targetChipSummary(o: {
  calibrated: boolean
  references: TargetSheet['references']
  group: ShotGroup
  record: TargetFace | undefined
  scaleObject: ReferenceObjectFit | undefined
  targetSource: TargetSource | undefined
  paperActive: boolean
  targetNote: string | undefined
  i18n: I18n
}) {
  const { calibrated, references, group, record, scaleObject, targetSource, paperActive, targetNote, i18n } = o
  const isObject = targetSource === 'object' || targetSource === 'object-guessed'
  const objectActive =
    calibrated &&
    !group.face &&
    isObject &&
    scaleObject !== undefined &&
    matchesObjectCalibration(references, scaleObject.calibration)
  if (objectActive && scaleObject) {
    const name = referenceObjectLabel(scaleObject, i18n)
    return {
      label: i18n._({ id: 'holeDetection.scale', message: 'Scale' }),
      value: name,
      note: targetNote,
      warn: targetSource === 'object-guessed',
      object: scaleObject,
      scaleLabel: name,
    }
  }
  const effectiveSource = isObject || (scaleGuesses.has(targetSource) && !paperActive) ? undefined : targetSource
  const faceName = record?.id === group.face?.id ? record?.name : '…'
  return {
    label: i18n._({ id: 'holeDetection.target', message: 'Target' }),
    value: group.face ? (faceName ?? '…') : i18n._({ id: 'holeDetection.none', message: 'none' }),
    note: effectiveSource ? targetNote : undefined,
    warn: warned.has(effectiveSource),
    object: undefined,
    scaleLabel: undefined,
  }
}

/** Short user-facing label for a detected reference object or one of its choices. */
function referenceObjectLabel(object: Pick<ReferenceObjectChoice, 'kind' | 'name' | 'isCase'>, i18n: I18n): string {
  if (object.kind === 'coin')
    return i18n._({
      id: 'holeDetection.scaleCoin',
      message: '{coin} coin',
      values: { coin: object.name },
    })
  if (object.kind === 'card') return i18n._({ id: 'holeDetection.scaleCard', message: 'bank card' })
  if (object.kind === 'ruler') return i18n._({ id: 'holeDetection.scaleRuler', message: 'mm ruler' })
  return object.isCase
    ? i18n._({
        id: 'holeDetection.scaleCase',
        message: '{name} case',
        values: { name: object.name },
      })
    : i18n._({
        id: 'holeDetection.scaleCartridge',
        message: '{name} cartridge',
        values: { name: object.name },
      })
}

/** One-tap choice row to switch between candidate coins or cartridges when a reference object is guessed. */
function ReferenceObjectChoices({
  object,
  onPick,
}: {
  object: ReferenceObjectFit
  onPick: (choice: ReferenceObjectChoice) => void
}) {
  const { i18n } = useLingui()
  return (
    <div className="prop-grid">
      <div className="prop-row detect-wide">
        <span className="prop-label">
          {i18n._({ id: 'holeDetection.referenceObject', message: 'Reference object' })}
        </span>
        <span className="prop-value row-buttons caliber-chips">
          {object.choices.map((c) => (
            <Button
              key={c.id}
              size={controlSize.row.button}
              variant={c.id === object.id ? 'filled' : 'default'}
              aria-pressed={c.id === object.id}
              onClick={() => onPick(c)}
            >
              {c.kind === 'coin' ? c.name : referenceObjectLabel(c, i18n)}
            </Button>
          ))}
        </span>
      </div>
    </div>
  )
}

/** What the target and caliber chips say: the caliber by its class or bullet, else the hole size, and where each came from unless the user set it. */
function chipWords(o: {
  size: HoleSize | undefined
  caliber: CandidateClass | undefined
  targetSource: TargetSource | undefined
  paperSheet: TargetFace | undefined
  system: UnitSystem
  i18n: I18n
}) {
  const { size, caliber, targetSource, paperSheet, system, i18n } = o
  const diameter = size ? withUnit('length', system, size.diameter) : ''
  const targetNotes: Record<TargetSource, string | undefined> = {
    detected: i18n._({ id: 'holeDetection.detected', message: 'detected' }),
    guessed: i18n._(sourceNames.guess),
    object: undefined,
    'object-guessed': i18n._(sourceNames.guess),
    paper: paperSheet
      ? i18n._({
          id: 'holeDetection.scaleFromSheet',
          message: 'scale from the sheet of {face}',
          values: { face: paperSheet.name },
        })
      : i18n._({ id: 'holeDetection.scaleFromPaper', message: 'scale from the paper (A4)' }),
    holes: i18n._({ id: 'holeDetection.scaleFromHoles', message: 'scale from the holes' }),
  }
  return {
    // only a class or a bullet names a caliber: a hole in paper measures smaller than its bullet
    caliber: caliber
      ? caliber.name
      : size?.source === 'bullet'
        ? `${commonCaliber(fromSi('length', size.diameter))} (${diameter})`
        : i18n._({
            id: 'holeDetection.holeOfSize',
            message: '{diameter} hole',
            values: { diameter },
          }),
    // the words of the hole size field's placeholder
    caliberNote: size && size.source !== 'typed' ? i18n._(sourceNames[size.source]) : undefined,
    targetNote: targetSource && targetNotes[targetSource],
  }
}

/** The one hole size of a discipline's caliber classes, m; none when they differ or none is known. */
function sameSize(list: readonly CandidateClass[] | undefined) {
  const [first] = list ?? []
  return first && list?.every((c) => Math.abs(c.diameter - first.diameter) < toSi('length', 0.5))
    ? first.diameter
    : undefined
}

/** The marked region, else the face, else the whole turned photo. */
function searchRegion(
  marked: Point[] | undefined,
  geometry: ReturnType<typeof faceGeometry>,
  size: { diameter: number } | undefined,
  photo: { width: number; height: number } | undefined,
  turn: number,
) {
  if (marked) return marked
  const outline = geometry && size ? faceLabel(geometry, fromSi('length', size.diameter)).outline : undefined
  if (outline) return outline
  if (!photo) return
  const b = turnedBox(photo.width, photo.height, turn)
  return rectangleFromDiagonal({ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h })
}

const flaggedNote = (f: FlaggedRegion[], i18n: I18n) =>
  f.length
    ? ` ${i18n._('holeDetection.areasByHand', { count: f.length }, { message: '{count, plural, one {# area to place by hand (dashed box).} other {# areas to place by hand (dashed box).}}', formats: ungrouped })}`
    : ''

/** A rectangle ends with its two corners, a polygon on a click of its first point, a second click on its last, Enter twice or 64 points. */
function regionClick(
  shape: 'rectangle' | 'polygon',
  pending: Point[],
  p: Point,
  reach: number,
): { pending: Point[] } | { region: Point[] } {
  const pts = [...pending, p]
  if (shape === 'rectangle') {
    const [a, b] = pts
    return a && b ? { region: rectangleFromDiagonal(a, b) } : { pending: pts }
  }
  const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) <= reach
  const [head] = pending
  const tail = pending[pending.length - 1]
  const closes = pending.length >= 3 && head !== undefined && tail !== undefined && (near(p, head) || near(p, tail))
  if (!closes && pts.length < 64) return { pending: pts }
  return { region: closes ? pending : pts }
}

const toolHints: Partial<Record<Tool, MessageDescriptor>> = {
  example: /*i18n*/ {
    id: 'holeDetection.clickMiddleOneHole',
    message: 'Click the middle of one hole clear of print. Or arrow keys and Enter. Esc cancels.',
  },
}

/** The line under the canvas for a point tool. */
function toolHint(tool: Tool, shape: 'rectangle' | 'polygon', placed: number, i18n: I18n) {
  if (tool !== 'region') {
    const hint = toolHints[tool]
    return hint && i18n._(hint)
  }
  return shape === 'rectangle'
    ? i18n._({
        id: 'holeDetection.clickTwoOppositeCorners',
        message:
          'Click two opposite corners of the region. Point {n, decimal} of 2. Or arrow keys and Enter. Esc cancels.',
        values: { n: placed + 1 },
      })
    : i18n._({
        id: 'holeDetection.clickCornersRegionClick',
        message:
          'Click the corners of the region; click the last one again (Enter twice) to close it. {count, decimal} points. Esc cancels.',
        values: { count: placed },
      })
}

/** The expected hole size's source, as the field's placeholder says it. */
const sourceNames = {
  typed: /*i18n*/ { id: 'holeDetection.typed', message: 'typed' },
  learned: /*i18n*/ { id: 'holeDetection.learned', message: 'learned' },
  bullet: /*i18n*/ { id: 'holeDetection.bullet', message: 'bullet' },
  discipline: /*i18n*/ { id: 'holeDetection.discipline', message: 'discipline' },
  last: /*i18n*/ { id: 'holeDetection.lastUsed', message: 'last used' },
  guess: /*i18n*/ { id: 'holeDetection.guessed', message: 'guessed' },
  marker: /*i18n*/ { id: 'holeDetection.marker', message: 'marker' },
}

type FaceChoice = { value: string; label: string }

/** Fitting faces (several are ratio twins) each with its outer diameter, events and distance, so size, event or distance tells them apart; same-ring matches first, smallest first; without a fit the faces' ranking. */
function faceChoices(found: FaceSearch<TargetFace> | undefined, system: UnitSystem, i18n: I18n): FaceChoice[] {
  if (!found) return []
  if (!found.fits.length) return found.ranked.slice(0, 4).map((r) => ({ value: r.id, label: r.name }))
  const alike = found.alike.length > 1 ? found.alike : []
  const fits = [...alike, ...found.fits.filter((f) => !alike.some((a) => a.face.id === f.face.id))]
  return fits.flatMap((f) =>
    f.face.events.map((e) => ({
      value: `${f.face.id}|${e.id}`,
      label: i18n._({
        id: 'holeDetection.faceChoice',
        message: '{face} ({outer}): {event}, {distance}',
        values: {
          face: f.face.name,
          outer: formatQuantity('length', system, toSi('length', 2 * f.outer)),
          event: e.name,
          distance: formatQuantity('range', system, toSi('length', e.distance.value)),
        },
      }),
    })),
  )
}

/** The choice the group's face stands for, else the first with its face's id, else none. */
function chosenFace(group: ShotGroup | undefined, choices: FaceChoice[]) {
  const chosen = group?.face && `${group.face.id}|${group.face.event ?? ''}`
  if (chosen && choices.some((c) => c.value === chosen)) return chosen
  return choices.find((c) => c.value.split('|')[0] === group?.face?.id)?.value ?? ''
}

/** The photo's quality problems, each with what to change when retaking it. */
function QualityNotes({ issues }: { issues: readonly QualityIssue[] }) {
  const { i18n } = useLingui()
  if (!issues.length) return null
  return (
    <div className="quality-notes">
      {issues.map((i) => (
        <Message key={i.problem} severity={i.level === 'bad' ? 'warning' : 'info'}>
          {i18n._(i.text)} {i18n._(i.fix)}
          {photoGuide && (
            <>
              {' '}
              <Anchor href={`${photoGuide}#${guideRule[i.problem].anchor}`} target="_blank" rel="noopener">
                {i18n._({
                  id: 'holeDetection.photoGuide',
                  message: 'Photo guide: {rule}',
                  values: { rule: i18n._(guideRule[i.problem].name) },
                })}
              </Anchor>
            </>
          )}
        </Message>
      ))}
    </div>
  )
}

function RunButton({
  progress,
  photo,
  again,
  onCancel,
  onStart,
}: {
  progress: number | undefined
  photo: boolean
  /** A run gave its result: the next one replaces the holes it found. */
  again: boolean
  onCancel: () => void
  onStart: () => void
}) {
  const { i18n } = useLingui()
  if (progress !== undefined)
    return (
      <Button size={controlSize.row.button} variant="default" className="wide" data-detect-run onClick={onCancel}>
        {i18n._({
          id: 'holeDetection.cancelPercent',
          message: 'Cancel ({pct, decimal} %)',
          values: { pct: Math.round(progress * 100) },
        })}
      </Button>
    )
  return (
    <Button
      size={controlSize.row.button}
      variant={again ? 'default' : 'filled'}
      className="wide"
      data-detect-run
      disabled={!photo}
      title={
        again
          ? i18n._({
              id: 'holeDetection.detectAgainReplaces',
              message: 'Find the holes again: the shots found before are replaced, the ones placed by hand stay.',
            })
          : i18n._({
              id: 'holeDetection.findHolesTargetRegion',
              message: 'Find the holes on the target or in the region; the photo stays in this browser.',
            })
      }
      onClick={onStart}
    >
      {again
        ? i18n._({ id: 'holeDetection.detectAgain', message: 'Detect again' })
        : i18n._({ id: 'holeDetection.detectHoles', message: 'Detect holes' })}
    </Button>
  )
}

function RotateStep({
  turn,
  running,
  onTurnBy,
  onTurn,
}: {
  turn: number
  running: boolean
  onTurnBy: (d: number) => void
  onTurn: (angle: number, key?: string) => void
}) {
  const { i18n } = useLingui()
  return (
    <div className="prop-grid">
      <div className="prop-row">
        <span className="prop-label">{i18n._({ id: 'holeDetection.quarterTurn', message: 'Quarter turn' })}</span>
        <span className="prop-value row-buttons">
          <ActionIcon
            variant="default"
            size={controlSize.row.icon}
            aria-label={i18n._({
              id: 'holeDetection.turnLeft90Degrees',
              message: 'Turn left 90 degrees',
            })}
            title={i18n._({
              id: 'holeDetection.turnLeft90Degrees',
              message: 'Turn left 90 degrees',
            })}
            disabled={running}
            onClick={() => onTurnBy(Math.PI / 2)}
          >
            <RotateCcw size={14} aria-hidden="true" />
          </ActionIcon>
          <ActionIcon
            variant="default"
            size={controlSize.row.icon}
            aria-label={i18n._({
              id: 'holeDetection.turnRight90Degrees',
              message: 'Turn right 90 degrees',
            })}
            title={i18n._({
              id: 'holeDetection.turnRight90Degrees',
              message: 'Turn right 90 degrees',
            })}
            disabled={running}
            onClick={() => onTurnBy(-Math.PI / 2)}
          >
            <RotateCw size={14} aria-hidden="true" />
          </ActionIcon>
        </span>
      </div>
      <SiField
        spec={{
          key: 'photoRotation',
          label: /*i18n*/ { id: 'holeDetection.photoAngle', message: 'Photo angle' },
          help: /*i18n*/ {
            id: 'holeDetection.photoAngleHelp',
            message:
              'Counter-clockwise turn of the photo on screen; type a small angle to straighten it. Holes, scale and aim point turn with the photo, the target axes do not.',
          },
          quantity: 'angle',
        }}
        si={turn || undefined}
        placeholder="0"
        onCommit={(si) => onTurn(si ?? 0, 'photoRotation')}
      />
    </div>
  )
}

function ScaleStep({
  references,
  scaleLabel,
  choices,
  chosen,
  running,
  canFind,
  diameter,
  onPickFace,
  onDiameter,
  onFind,
  onCalibrate,
}: {
  /** The number of scale references; undefined while the sheet has no scale. */
  references: number | undefined
  /** Label of a detected reference object when it provides the scale. */
  scaleLabel?: string | undefined
  choices: FaceChoice[]
  chosen: string
  running: boolean
  canFind: boolean
  diameter: number | undefined
  onPickFace: (value: string) => void
  onDiameter: (si: number | undefined) => void
  onFind: () => void
  onCalibrate: () => void
}) {
  const { i18n } = useLingui()
  const scale =
    scaleLabel ??
    (references === undefined
      ? i18n._({ id: 'holeDetection.none', message: 'none' })
      : i18n._(
          'holeDetection.referenceCount',
          { count: references },
          {
            message: '{count, plural, one {# reference} other {# references}}',
            formats: ungrouped,
          },
        ))
  return (
    <div className="prop-grid">
      <div className="prop-row">
        <span
          className="prop-label"
          title={i18n._({
            id: 'holeDetection.knownDistanceTargetSize',
            message: 'A known distance on the target or the size of a target ring, marked on the photo in Calibrate.',
          })}
        >
          {i18n._({ id: 'holeDetection.scale', message: 'Scale' })}
        </span>
        <span className="prop-value">{scale}</span>
      </div>
      <div className="prop-row">
        <span
          className="prop-label"
          title={i18n._({
            id: 'holeDetection.ruleBookTargetFound',
            message:
              'The rule-book target, found from the black area and the ring lines. It sets the scale and center and scores the group. If several fit, choose one; without a fit, targets are ranked by how well their rings match.',
          })}
        >
          {i18n._({ id: 'holeDetection.target', message: 'Target' })}
        </span>
        <span className="prop-value">
          <NativeSelect
            size={controlSize.row.input}
            aria-label={i18n._({ id: 'holeDetection.targetPhoto', message: 'Target on the photo' })}
            disabled={!choices.length || running}
            data={[
              {
                value: '',
                label: choices.length
                  ? i18n._({ id: 'holeDetection.choose', message: 'Choose' })
                  : i18n._({ id: 'holeDetection.none', message: 'none' }),
              },
              ...choices,
            ]}
            value={chosen}
            onChange={(e) => onPickFace(e.currentTarget.value)}
          />
        </span>
      </div>
      <SiField
        spec={{
          key: 'blackDiameter',
          label: /*i18n*/ { id: 'holeDetection.blackDiameter', message: 'Black diameter' },
          help: /*i18n*/ {
            id: 'holeDetection.blackDiameterHelp',
            message:
              'Diameter of the black area, used when no target fits: it sets scale and center from the black area alone (center approximate on a tilted photo).',
          },
          quantity: 'length',
          min: 0,
          positive: true,
        }}
        si={diameter}
        placeholder={i18n._({ id: 'holeDetection.size', message: 'size' })}
        deferred
        onCommit={onDiameter}
      />
      <span className="row-buttons wide">
        <Button size={controlSize.row.button} variant="default" disabled={!canFind || running} onClick={onFind}>
          {i18n._({ id: 'holeDetection.findTarget', message: 'Find target' })}
        </Button>
        <Button size={controlSize.row.button} variant="default" onClick={onCalibrate}>
          {i18n._({ id: 'holeDetection.calibrate', message: 'Calibrate' })}
        </Button>
      </span>
    </div>
  )
}

function ExampleStep({
  holeDiameter,
  size,
  tool,
  canPick,
  calibrated,
  regionRow,
  onHoleSize,
  onPick,
}: {
  holeDiameter: number | undefined
  size: { diameter: number; source: keyof typeof sourceNames } | undefined
  tool: Tool
  canPick: boolean
  calibrated: boolean
  /** Where to look: the Region row. */
  regionRow: ReactNode
  onHoleSize: (si: number | undefined) => void
  onPick: () => void
}) {
  const { i18n } = useLingui()
  const derived = size && size.source !== 'typed' ? size : undefined
  return (
    <div className="prop-grid">
      <SiField
        spec={{
          key: 'expectedHoleDiameter',
          label: /*i18n*/ { id: 'holeDetection.holeSize', message: 'Hole size' },
          // the 3 is MIN_HOLES_TO_LEARN_SIZE: a spec's help takes no placeholder
          help: /*i18n*/ {
            id: 'holeDetection.holeSizeHelp',
            message:
              "Expected hole diameter; an example hole sets it to its measured size. Empty: the one size of the target's caliber classes, else the median of 3 or more measured single holes, else the bullet diameter, else the marker, else the size last chosen in this browser, else a guess.",
          },
          quantity: 'length',
          min: 0,
          positive: true,
        }}
        si={holeDiameter}
        placeholder={
          derived ? i18n._(sourceNames[derived.source]) : i18n._({ id: 'holeDetection.size', message: 'size' })
        }
        shown={derived?.diameter}
        onCommit={onHoleSize}
      />
      <Button
        size={controlSize.row.button}
        className="wide"
        variant={tool === 'example' ? 'filled' : 'default'}
        disabled={!canPick}
        title={
          calibrated
            ? undefined
            : i18n._({
                id: 'holeDetection.setScaleFirstStep',
                message: 'Set the scale first: choose a target or calibrate.',
              })
        }
        onClick={onPick}
      >
        {i18n._({ id: 'holeDetection.pickOneHole', message: 'Pick one hole' })}
      </Button>
      {regionRow}
    </div>
  )
}

function RegionRow({
  region,
  tool,
  shape,
  enabled,
  onShape,
  onRegionOff,
}: {
  region: Point[] | undefined
  tool: Tool
  shape: 'rectangle' | 'polygon'
  /** A photo and its frame exist: the region tool can start. */
  enabled: boolean
  onShape: (shape: 'rectangle' | 'polygon') => void
  onRegionOff: () => void
}) {
  const { i18n } = useLingui()
  return (
    <div className="prop-row detect-wide">
      <span
        className="prop-label"
        title={`${i18n._({ id: 'holeDetection.whereLookRectangleTwo', message: 'Where to look: a rectangle (two opposite corners) or a polygon; none: the target found in the photo. Saved with the group.' })} ${region ? i18n._({ id: 'holeDetection.nowCorners', message: 'Now {count, decimal} corners.', values: { count: region.length } }) : i18n._({ id: 'holeDetection.noneMarked', message: 'None marked.' })}`}
      >
        {i18n._({ id: 'holeDetection.region', message: 'Region' })}
      </span>
      <span className="prop-value row-buttons">
        {(['rectangle', 'polygon'] as const).map((s) => (
          <Button
            key={s}
            size={controlSize.row.button}
            variant={tool === 'region' && shape === s ? 'filled' : 'default'}
            disabled={!enabled}
            title={
              s === 'rectangle'
                ? i18n._({
                    id: 'holeDetection.markRectanglePhoto',
                    message: 'Mark a rectangle on the photo',
                  })
                : i18n._({
                    id: 'holeDetection.markPolygonPhoto',
                    message: 'Mark a polygon on the photo',
                  })
            }
            onClick={() => onShape(s)}
          >
            {s === 'rectangle'
              ? i18n._({ id: 'holeDetection.rect', message: 'Rect.' })
              : i18n._({ id: 'holeDetection.polygon', message: 'Polygon' })}
          </Button>
        ))}
        <ActionIcon
          variant="subtle"
          size={controlSize.row.icon}
          aria-label={i18n._({ id: 'holeDetection.regionOff', message: 'Region off' })}
          title={i18n._({
            id: 'holeDetection.regionOffTargetFound',
            message: 'Region off: the target found in the photo',
          })}
          style={{ visibility: region ? 'visible' : 'hidden' }}
          onClick={onRegionOff}
        >
          <X size={12} aria-hidden="true" />
        </ActionIcon>
      </span>
    </div>
  )
}

/** A value of the result above the photo; its menu changes it. */
function Chip({
  ref,
  id,
  menu,
  setMenu,
  label,
  value,
  note,
  warn,
  children,
}: {
  ref?: Ref<HTMLButtonElement>
  id: Menu
  menu: Menu | undefined
  setMenu: Dispatch<SetStateAction<Menu | undefined>>
  label: string
  value: string
  /** What the user should know about the value: a guess, a count to check. */
  note?: string | undefined
  warn?: boolean
  children: ReactNode
}) {
  const open = menu === id
  return (
    <Popover
      position="bottom-start"
      shadow="sm"
      width={popoverWidth.chip}
      returnFocus
      trapFocus
      transitionProps={{ duration: 0 }}
      opened={open}
      onChange={(on) => setMenu((x) => (on ? id : x === id ? undefined : x))}
    >
      <Popover.Target>
        <Button
          ref={ref}
          size={controlSize.row.button}
          variant="default"
          fullWidth
          justify="space-between"
          className="detect-chip"
          data-chip={id}
          data-warn={warn ? '' : undefined}
          rightSection={<ChevronDown aria-hidden="true" />}
          onClick={() => setMenu(open ? undefined : id)}
        >
          <span className="detect-chip-label">{label}</span> {value}
          {note && <span className="detect-chip-note"> · {note}</span>}
        </Button>
      </Popover.Target>
      <Popover.Dropdown className="toolbar-pop detect-menu">{children}</Popover.Dropdown>
    </Popover>
  )
}

/** The region and the unsure holes on the photo, view units (photo px). */
function ProposalLayer({
  k,
  region,
  pending,
  unsure,
  flagged,
  holePx,
  onToggle,
}: {
  k: number
  region: Point[] | undefined
  pending: Point[]
  /** The holes below the sure tier; `counted` while the shot on one is in the group. */
  unsure: (EditorProposal & { counted: boolean })[]
  flagged: FlaggedRegion[]
  holePx: number
  onToggle: (p: EditorProposal) => void
}) {
  const { i18n } = useLingui()
  const pts = (list: Point[]) => list.map((p) => `${p.x},${p.y}`).join(' ')
  return (
    <g>
      {region && <polygon className="detect-region" points={pts(region)} />}
      {pending.length > 0 && (
        <>
          <polyline className="detect-region" points={pts(pending)} />
          {pending.map((p, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- clicks keep their order
            <circle key={i} className="detect-corner" cx={p.x} cy={p.y} r={4 * k} />
          ))}
        </>
      )}
      {flagged.map((f, i) => {
        const label = i18n._({
          id: 'holeDetection.areaPlaceHandAbout',
          message:
            'Area {n, decimal} to place by hand: about {count, decimal} holes of area joined (touching holes or dark print); detection does not count it.',
          values: { n: i + 1, count: Math.round(f.holeAreas) },
        })
        return (
          // oxlint-disable-next-line react/no-array-index-key -- a run's areas keep their order
          <g key={i} className="detect-flag" data-flag>
            <title>{label}</title>
            <rect x={f.x} y={f.y} width={f.width} height={f.height} />
            <text className="detect-flag-label" x={f.x} y={f.y - 3 * k} fontSize={11 * k}>
              {i18n._({ id: 'holeDetection.placeHand', message: 'place by hand' })}
            </text>
          </g>
        )
      })}
      {unsure.map((p, i) => {
        // at least 24 px across on the screen (WCAG 2.2, target size)
        const r = Math.max(holePx / 2 + 3 * k, 12 * k)
        const d = r * Math.SQRT1_2
        const name = i18n._({
          id: 'holeDetection.unsureHole',
          message: 'Unsure hole {n, decimal} of {count, decimal}, confidence {pct, decimal} %',
          values: { n: i + 1, count: unsure.length, pct: Math.round(p.confidence * 100) },
        })
        return (
          <g key={p.id} className="unsure-hole" data-off={p.counted ? undefined : ''}>
            <circle
              role="button"
              tabIndex={0}
              aria-pressed={p.counted}
              aria-label={name}
              data-unsure={p.id}
              cx={p.x}
              cy={p.y}
              r={r}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onToggle(p)
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                onToggle(p)
              }}
            >
              <title>
                {p.counted
                  ? i18n._({
                      id: 'holeDetection.unsureCountsTap',
                      message: '{name}. It counts as a shot: tap it or press Enter to remove it.',
                      values: { name },
                    })
                  : i18n._({
                      id: 'holeDetection.unsureRemovedTap',
                      message: '{name}. Removed: tap it or press Enter to count it again.',
                      values: { name },
                    })}
              </title>
            </circle>
            {!p.counted && <line className="unsure-strike" x1={p.x - d} y1={p.y + d} x2={p.x + d} y2={p.y - d} />}
          </g>
        )
      })}
    </g>
  )
}
