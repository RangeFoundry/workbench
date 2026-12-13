import type { ShotGroup, TargetSheet } from '@rangefoundry/schema'
import type { ReferenceObjectChoice, ReferenceObjectFit } from '@rangefoundry/target-recognition'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { useHoleDetection } from '../src/components/hole-detection.tsx'
import { linguiOf, loadLingui } from '../src/i18n/lingui.ts'
import { english, type LinguiSay } from '../src/i18n/translate.ts'
import { calibrateSheetOnFace, calibrateSheetOnObject } from '../src/lib/face-sheet.ts'
import type { WorkerReply } from '../src/lib/hole-detection-protocol.ts'
import { frameOf } from '../src/lib/target-editor.ts'
import { presetUnits } from '../src/lib/units.ts'
import { defined } from './defined.ts'
import { renderHook } from './fake-hooks.ts'

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  ...(await import('./fake-hooks.ts')).fakeHooks,
}))
vi.mock('@lingui/react', async (original) => {
  const english = (await import('../src/i18n/lingui.ts')).linguiOf('en')
  return {
    ...(await original<typeof import('@lingui/react')>()),
    useLingui: () => ({ i18n: english }),
  }
})
vi.mock('../src/components/units-settings.tsx', () => ({
  useUnits: () => ({ system: presetUnits('metric-grams') }),
}))
vi.mock('@/platform/user-store.ts', () => ({ storedPhoto: async () => new Blob() }))
vi.mock('../src/lib/face-records.ts', () => ({
  fetchAllFaces: async () => [],
  fetchFace: async () => undefined,
}))
vi.mock('../src/lib/reference-cartridges.ts', () => ({
  referenceCartridgesFor: async () => [],
}))
vi.mock('../src/lib/model-root.ts', () => ({ modelRoot: () => '/models/' }))

class StubWorker {
  static made: StubWorker[] = []
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  posted: unknown
  constructor() {
    StubWorker.made.push(this)
  }
  postMessage(m: unknown) {
    this.posted = m
  }
  terminate() {}
}

afterEach(() => {
  StubWorker.made = []
  vi.unstubAllGlobals()
})

const group: ShotGroup = {
  id: 'g1',
  name: 'Group 1',
  colour: '#d9480f',
  distance: 100,
  aim: { x: 0, y: 0 },
  shots: [],
}
const sheet: TargetSheet = {
  photo: 'p1',
  references: [{ kind: 'line', a: { x: 100, y: 500 }, b: { x: 1100, y: 500 }, length: 0.1 }],
  targetRotation: 0,
  targetOrigin: { x: 600, y: 500 },
  groups: [group],
}

it('the shots a run measures do not start another run, though they set a learned hole size', async () => {
  vi.stubGlobal('Worker', StubWorker)
  let g = group
  const shown: { photo?: { width: number; height: number } } = {}
  const frame = frameOf(sheet)
  const none = () => {}
  const useDetection = () =>
    useHoleDetection({
      sheet,
      sheetId: 's1',
      frame,
      group: g,
      photo: shown.photo,
      // the bullet's size is a measurement, so the shots keep their hole diameters
      bullet: 0.00762,
      onGroup: (f) => {
        g = f(g)
      },
      onTurn: none,
      openCalibrate: none,
      onFace: none,
      onObject: none,
      say: none,
      tool: 'select',
      startTool: none,
    })
  const { result, rerender } = renderHook(useDetection)
  // the photo of the calibrated sheet loads: the run starts without a face search
  result.photoAdded('p1')
  shown.photo = { width: 1200, height: 1000 }
  rerender()
  await vi.waitFor(() => expect(StubWorker.made).toHaveLength(1))
  // three sure single holes of 60 px at 10,000 px/m: 6 mm, against the bullet's 7.62 mm
  const hole = (x: number, y: number) => ({
    x,
    y,
    confidence: 1,
    clusterSize: 1,
    clusterId: x,
    diameter: 60,
  })
  defined(StubWorker.made[0]).onmessage?.(
    new MessageEvent<WorkerReply>('message', {
      data: {
        kind: 'proposals',
        proposals: [hole(500, 400), hole(700, 400), hole(600, 600)],
        flagged: [],
      },
    }),
  )
  expect(g.shots).toHaveLength(3)
  for (const s of g.shots) expect(s.holeDiameter).toBeCloseTo(0.006, 6)
  // a run starts with its progress bar, so a bar after the shots changed means another run began
  rerender()
  expect(rerender().progressBar).toBe(false)
  expect(StubWorker.made).toHaveLength(1)
})

it('a typed hole size that differs from the learned size the run used detects again', async () => {
  vi.stubGlobal('Worker', StubWorker)
  // shots of an earlier run, placed by hand here: their 6 mm is the learned size, ahead of the bullet's 7.62 mm
  const at = (x: number) => ({ x, y: 0, placement: 'placed' as const, holeDiameter: 0.006 })
  let g: ShotGroup = { ...group, shots: [at(-0.02), at(0), at(0.02)] }
  const shown: { photo?: { width: number; height: number } } = {}
  const frame = frameOf(sheet)
  const none = () => {}
  const useDetection = () =>
    useHoleDetection({
      sheet,
      sheetId: 's1',
      frame,
      group: g,
      photo: shown.photo,
      bullet: 0.00762,
      onGroup: (f) => {
        g = f(g)
      },
      onTurn: none,
      openCalibrate: none,
      onFace: none,
      onObject: none,
      say: none,
      tool: 'select',
      startTool: none,
    })
  const { result, rerender } = renderHook(useDetection)
  result.photoAdded('p1')
  shown.photo = { width: 1200, height: 1000 }
  rerender()
  await vi.waitFor(() => expect(StubWorker.made).toHaveLength(1))
  defined(StubWorker.made[0]).onmessage?.(
    new MessageEvent<WorkerReply>('message', {
      data: { kind: 'proposals', proposals: [], flagged: [] },
    }),
  )
  rerender()
  // the bullet's size typed: the run used 6 mm, so 7.62 mm detects again
  g = { ...g, detection: { expectedHoleDiameter: 0.00762 } }
  rerender()
  await vi.waitFor(() => expect(StubWorker.made).toHaveLength(2))
})

it('an example run with an area to place by hand words its whole status in the language shown', async () => {
  vi.stubGlobal('Worker', StubWorker)
  const said: LinguiSay[] = []
  const none = () => {}
  const { result } = renderHook(() =>
    useHoleDetection({
      sheet,
      sheetId: 's1',
      frame: frameOf(sheet),
      group,
      photo: { width: 1200, height: 1000 },
      bullet: 0.00762,
      onGroup: none,
      onTurn: none,
      openCalibrate: none,
      onFace: none,
      onObject: none,
      say: (text) => text && said.push(text),
      tool: 'example',
      startTool: none,
    }),
  )
  result.onPoint({ x: 600, y: 500 })
  await vi.waitFor(() => expect(StubWorker.made).toHaveLength(1))
  defined(StubWorker.made[0]).onmessage?.(
    new MessageEvent<WorkerReply>('message', {
      data: {
        kind: 'proposals',
        proposals: [],
        flagged: [{ x: 10, y: 10, width: 200, height: 200, holeAreas: 3 }],
        holeDiameter: 0.006,
        example: { diameter: 40, backing: { r: 20, g: 20, b: 20 }, polarity: 'dark' },
      },
    }),
  )
  const status = defined(said.at(-1))
  expect(status(english.t, linguiOf('en'))).toBe(
    '0 shots found, 0 unsure (amber). Tap an amber hole to remove it, tap the photo to add a missed hole. 1 area to place by hand (dashed box).',
  )
  expect(status(english.t, await loadLingui('de'))).toBe(
    '0 Schüsse gefunden, 0 unsicher (gelb). Tippen Sie ein gelbes Schussloch an, um es zu entfernen, oder tippen Sie auf das Foto, um ein übersehenes Schussloch hinzuzufügen. 1 Bereich von Hand zu platzieren (gestrichelter Rahmen).',
  )
})

/** Walks a React element tree to find the first element matching `test`. */
function findElement(
  node: ReactNode,
  test: (el: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findElement(child, test)
      if (hit) return hit
    }
    return undefined
  }
  if (!isValidElement<Record<string, unknown>>(node)) return undefined
  if (test(node)) return node
  return findElement(node.props.children as ReactNode, test)
}

it('uses a detected reference object before the paper fallback, marks guessed coins, and lets one tap switch', async () => {
  vi.stubGlobal('Worker', StubWorker)
  let current: TargetSheet = { photo: 'p1', references: [], targetRotation: 0, groups: [group] }
  const said: LinguiSay[] = []
  const onFace = vi.fn()
  const onObject = vi.fn((obj: Pick<ReferenceObjectFit, 'centre' | 'calibration'>) => {
    current = calibrateSheetOnObject(current, obj)
  })
  const shown: { photo?: { width: number; height: number } } = {}
  const none = () => {}
  const { result, rerender } = renderHook(() =>
    useHoleDetection({
      sheet: current,
      sheetId: 's1',
      frame: frameOf(current),
      group,
      photo: shown.photo,
      bullet: 0.00762,
      onGroup: none,
      onTurn: none,
      openCalibrate: none,
      onFace,
      onObject,
      say: (text) => text && said.push(text),
      tool: 'select',
      startTool: none,
    }),
  )
  result.photoAdded('p1')
  shown.photo = { width: 1200, height: 1000 }
  rerender()
  await vi.waitFor(() => expect(StubWorker.made).toHaveLength(1))

  const box = (sizeMm: number) => ({
    kind: 'rectangle' as const,
    corners: [
      { x: 500, y: 400 },
      { x: 600, y: 400 },
      { x: 600, y: 500 },
      { x: 500, y: 500 },
    ] as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
    widthMm: sizeMm,
    heightMm: sizeMm,
  })
  const choices: ReferenceObjectChoice[] = [
    {
      id: '50c',
      kind: 'coin',
      name: '50 c',
      sizeMm: 24.25,
      pxPerMm: 100 / 24.25,
      calibration: box(24.25),
    },
    {
      id: '20c',
      kind: 'coin',
      name: '20 c',
      sizeMm: 22.25,
      pxPerMm: 100 / 22.25,
      calibration: box(22.25),
    },
  ]
  const refObj: ReferenceObjectFit = {
    kind: 'coin',
    id: '50c',
    name: '50 c',
    sure: false,
    score: 0.85,
    pxPerMm: 100 / 24.25,
    centre: { x: 550, y: 450 },
    calibration: box(24.25),
    choices,
  }
  defined(StubWorker.made[0]).onmessage?.(
    new MessageEvent<WorkerReply>('message', {
      data: {
        kind: 'face',
        search: { fits: [], alike: [], ranked: [], sure: false, ellipses: [], rings: [], blacks: [] },
        referenceObject: refObj,
        quality: [],
        paper: [
          { x: 0, y: 0 },
          { x: 1200, y: 0 },
          { x: 1200, y: 1000 },
          { x: 0, y: 1000 },
        ],
        paperEdge: false,
      },
    }),
  )
  expect(onFace).not.toHaveBeenCalled()
  expect(onObject).toHaveBeenCalledTimes(1)
  expect(defined(said.at(-1))(english.t, linguiOf('en'))).toBe(
    'No target found: scale guessed from 50 c coin. Open Scale to pick another.',
  )
  const afterGuess = rerender()
  const scaleChip = findElement(afterGuess.chips, (el) => el.props.id === 'target')
  expect(scaleChip?.props.label).toBe('Scale')
  expect(scaleChip?.props.value).toBe('50 c coin')
  expect(scaleChip?.props.note).toBe('guessed')
  expect(scaleChip?.props.warn).toBe(true)

  // One tap picks the 20 c coin and updates the calibration and chip state.
  const choicesEl = findElement(scaleChip?.props.children as ReactNode, (el) => typeof el.props.onPick === 'function')
  const onPick = defined(choicesEl).props.onPick as (c: ReferenceObjectChoice) => void
  onPick(defined(choices[1]))
  expect(onObject).toHaveBeenCalledTimes(2)
  const ref = defined(current.references[0])
  expect(ref.kind).toBe('rectangle')
  if (ref.kind === 'rectangle') expect(ref.width).toBeCloseTo(0.02225, 6)
  const afterPick = rerender()
  const updatedChip = findElement(afterPick.chips, (el) => el.props.id === 'target')
  expect(updatedChip?.props.value).toBe('20 c coin')
  expect(updatedChip?.props.note).toBeUndefined()
  expect(updatedChip?.props.warn).toBe(false)

  // Manual calibration replacing references clears the reference-object chip label.
  current = {
    ...current,
    references: [{ kind: 'line', a: { x: 100, y: 500 }, b: { x: 600, y: 500 }, length: 0.05 }],
  }
  const afterManual = rerender()
  const manualChip = findElement(afterManual.chips, (el) => el.props.id === 'target')
  expect(manualChip?.props.label).toBe('Target')
  expect(manualChip?.props.value).toBe('none')
  expect(manualChip?.props.warn).toBe(false)
})

it('a photo without a paper edge takes its scale from the holes found and names it on the holes chip', async () => {
  vi.stubGlobal('Worker', StubWorker)
  let current: TargetSheet = { photo: 'p1', references: [], targetRotation: 0, groups: [group] }
  const onFace = vi.fn((found: Parameters<typeof calibrateSheetOnFace>[2]) => {
    current = calibrateSheetOnFace(current, group.id, found)
  })
  const shown: { photo?: { width: number; height: number } } = {}
  const none = () => {}
  const { result, rerender } = renderHook(() =>
    useHoleDetection({
      sheet: current,
      sheetId: 's1',
      frame: frameOf(current),
      group,
      photo: shown.photo,
      bullet: 0.009,
      onGroup: none,
      onTurn: none,
      openCalibrate: none,
      onFace,
      onObject: none,
      say: none,
      tool: 'select',
      startTool: none,
    }),
  )
  result.photoAdded('p1')
  shown.photo = { width: 1200, height: 1000 }
  rerender()
  await vi.waitFor(() => expect(StubWorker.made).toHaveLength(1))
  defined(StubWorker.made[0]).onmessage?.(
    new MessageEvent<WorkerReply>('message', {
      data: {
        kind: 'face',
        search: { fits: [], alike: [], ranked: [], sure: false, ellipses: [], rings: [], blacks: [] },
        quality: [],
        paper: [
          { x: 0, y: 0 },
          { x: 1200, y: 0 },
          { x: 1200, y: 1000 },
          { x: 0, y: 1000 },
        ],
        paperEdge: false,
      },
    }),
  )
  // sizing runs of the measuring detector from the paper's guess (A4 over 1200 px) on: sure 9 mm holes of 45 px give 5 px/mm, then again
  const hole = (x: number) => ({ x, y: 500, confidence: 1, clusterSize: 1, clusterId: x, diameter: 45 })
  for (const run of [1, 2]) {
    if (run === 1) rerender()
    await vi.waitFor(() => expect(StubWorker.made).toHaveLength(run + 1))
    const worker = defined(StubWorker.made[run])
    expect(worker.posted).toMatchObject({ kind: 'detect', measure: true })
    worker.onmessage?.(
      new MessageEvent<WorkerReply>('message', {
        data: { kind: 'proposals', proposals: [hole(500), hole(600), hole(700)], flagged: [] },
      }),
    )
  }
  // the photo's 1200 px are 240 mm
  await vi.waitFor(() => {
    const ref = defined(current.references[0])
    expect(ref.kind === 'rectangle' && ref.width).toBeCloseTo(0.24, 9)
  })
  const chip = findElement(rerender().chips, (el) => el.props.id === 'target')
  expect(chip?.props.note).toBe('scale from the holes')
  expect(chip?.props.warn).toBe(true)
  // the run repeats at the scale from the holes, on the served detector
  await vi.waitFor(() => expect(StubWorker.made).toHaveLength(4))
  expect(defined(StubWorker.made[3]).posted).not.toHaveProperty('measure')
})
