import type { ShotGroup, TargetSheet } from '@rangefoundry/schema'
import { afterEach, expect, it, vi } from 'vitest'
import { useHoleDetection } from '../src/components/hole-detection.tsx'
import { linguiOf, loadLingui } from '../src/i18n/lingui.ts'
import { english, type LinguiSay } from '../src/i18n/translate.ts'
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
vi.mock('../src/lib/model-root.ts', () => ({ modelRoot: () => '/models/' }))

class StubWorker {
  static made: StubWorker[] = []
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  constructor() {
    StubWorker.made.push(this)
  }
  postMessage() {}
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
