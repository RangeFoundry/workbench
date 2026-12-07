/** Synthetic render tests for photo scale from Euro coins, ISO/IEC 7810 ID-1 card, catalogue cartridges/cases and mm rulers up to 30 deg tilt. */
import { readFileSync } from 'node:fs'
import { calibrate, type Point, type Reference, toTarget } from '@rangefoundry/shot-groups'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import type { RgbaImage } from '../src/image.ts'
import { findReferenceObject, referenceObjectOnPhoto } from '../src/reference-objects.ts'
import {
  EURO_COINS,
  type EuroCoinId,
  ID1_CARD,
  type ReferenceCalibration,
  type ReferenceCartridge,
} from '../src/reference-types.ts'
import { paperOutline } from '../src/target-paper.ts'
import { defined } from './defined.ts'
import { type Camera, camera, type Homography, invert, project } from './face-render.ts'

type Rgb = [number, number, number]

const PAPER: Rgb = [232, 229, 221]
const TABLE: Rgb = [72, 62, 54]

const COIN_LOOK: Record<EuroCoinId, { outer: Rgb; inner: Rgb; seam?: number }> = {
  '2eur': { outer: [190, 192, 194], inner: [204, 178, 102], seam: 0.7 },
  '1eur': { outer: [204, 178, 102], inner: [190, 192, 194], seam: 0.7 },
  '50c': { outer: [208, 182, 104], inner: [208, 182, 104] },
  '20c': { outer: [206, 180, 102], inner: [206, 180, 102] },
  '10c': { outer: [204, 178, 100], inner: [204, 178, 100] },
  '5c': { outer: [184, 114, 74], inner: [184, 114, 74] },
}

type RenderOptions = {
  cam: Camera
  /** Optional target sheet rectangle in plane mm `[x0, y0, x1, y1]`; outside is dark table. */
  sheet?: [number, number, number, number]
  /** Brightness falloff across image width. */
  gradient?: number
  /** Gaussian pixel noise, grey levels. */
  noise?: number
  /** Returns RGB at target-plane mm `(X, Y)`, or null to keep paper/background. */
  paint: (x: number, y: number) => Rgb | null
}

const rng = (seed: number) => {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function sampleSupersampled(o: RenderOptions, inv: Homography, x: number, y: number): Rgb {
  let [sr, sg, sb] = [0, 0, 0]
  for (let sy = 0; sy < 2; sy++)
    for (let sx = 0; sx < 2; sx++) {
      const [px, py] = [x + 0.25 + 0.5 * sx, y + 0.25 + 0.5 * sy]
      const w = inv[6] * px + inv[7] * py + inv[8]
      const [X, Y] = [
        (inv[0] * px + inv[1] * py + inv[2]) / w,
        (inv[3] * px + inv[4] * py + inv[5]) / w,
      ]
      const off = o.sheet && (X < o.sheet[0] || X > o.sheet[2] || Y < o.sheet[1] || Y > o.sheet[3])
      const col = o.paint(X, Y) ?? (off ? TABLE : PAPER)
      sr += col[0]
      sg += col[1]
      sb += col[2]
    }
  return [sr / 4, sg / 4, sb / 4]
}

/** Renders a target-plane RGB scene through the pinhole camera homography with 2 x 2 supersampling. */
function renderPlane(o: RenderOptions): { image: RgbaImage; h: Homography } {
  const { width, height } = o.cam
  const h = camera(o.cam)
  const inv = invert(h)
  const data = new Uint8ClampedArray(width * height * 4)
  const rand = rng(width * 17 + height)
  const noise = o.noise ?? 2
  const gradient = o.gradient ?? 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = sampleSupersampled(o, inv, x, y)
      const light = 1 - gradient * (x / width)
      const n = noise
        ? noise * Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand())
        : 0
      const idx = (y * width + x) * 4
      data[idx] = Math.max(0, Math.min(255, r * light + n))
      data[idx + 1] = Math.max(0, Math.min(255, g * light + n))
      data[idx + 2] = Math.max(0, Math.min(255, b * light + n))
      data[idx + 3] = 255
    }
  return { image: { width, height, data }, h }
}

/** Loads a cartridge record from `packages/catalog/records/cartridges` into a `ReferenceCartridge`. */
function catalogueCartridge(id: string): ReferenceCartridge {
  const url = new URL(`../../catalog/records/cartridges/${id}.json`, import.meta.url)
  const raw = JSON.parse(readFileSync(url, 'utf8')) as {
    id: string
    name: string
    values: Array<{ side?: string; symbol: string; value: number }>
  }
  const get = (sym: string) =>
    raw.values.find((v) => v.side === 'cartridge' && v.symbol === sym)?.value
  return {
    id: raw.id,
    name: raw.name,
    caseLengthMm: defined(get('L3')),
    cartridgeLengthMm: get('L6'),
    rimDiameterMm: get('R1'),
    baseDiameterMm: get('P1'),
    bulletDiameterMm: get('G1'),
  }
}

/** Local plane scale (Jacobian root, px per mm) at plane point `at`. */
function localScale(h: Homography, at: Point): number {
  const o = project(h, at)
  const ex = project(h, { x: at.x + 1, y: at.y })
  const ey = project(h, { x: at.x, y: at.y + 1 })
  return Math.sqrt(Math.abs((ex.x - o.x) * (ey.y - o.y) - (ex.y - o.y) * (ey.x - o.x)))
}

/** Directional image scale (px per mm) along unit plane vector `(ux, uy)` at `at`. */
function directionalScale(h: Homography, at: Point, ux: number, uy: number): number {
  const o = project(h, at)
  const e = project(h, { x: at.x + ux, y: at.y + uy })
  return Math.hypot(e.x - o.x, e.y - o.y)
}

/** Converts a `ReferenceCalibration` to a `shot-groups` `Reference` (in mm) to verify rectified target distances. */
function toReference(cal: ReferenceCalibration): Reference {
  return cal.kind === 'rectangle'
    ? { kind: 'rectangle', corners: cal.corners, width: cal.widthMm, height: cal.heightMm }
    : { kind: 'line', a: cal.a, b: cal.b, length: cal.lengthMm }
}

/** Paints a Euro coin centered at `(cx, cy)` in plane mm. */
function coinPainter(id: EuroCoinId, cx: number, cy: number): (x: number, y: number) => Rgb | null {
  const spec = defined(EURO_COINS.find((c) => c.id === id))
  const r = spec.diameterMm / 2
  const look = COIN_LOOK[id]
  return (x, y) => {
    const d = Math.hypot(x - cx, y - cy)
    if (d > r) return null
    // Subtle dark bevel at the rim edge as real milled coins show.
    if (d > 0.94 * r) return [look.outer[0] * 0.78, look.outer[1] * 0.78, look.outer[2] * 0.78]
    if (look.seam && d < look.seam * r) return look.inner
    return look.outer
  }
}

const insideRoundedBox = (ax: number, ay: number, hw: number, hh: number): boolean => {
  const cr = 3.18
  if (ax > hw || ay > hh) return false
  return !(ax > hw - cr && ay > hh - cr && Math.hypot(ax - (hw - cr), ay - (hh - cr)) > cr)
}

/** Paints an ISO/IEC 7810 ID-1 bank card with 3.18 mm rounded corners, chip and stripe centered at `(cx, cy)`. */
function cardPainter(
  cx: number,
  cy: number,
  portrait = false,
): (x: number, y: number) => Rgb | null {
  const hw = (portrait ? ID1_CARD.heightMm : ID1_CARD.widthMm) / 2
  const hh = (portrait ? ID1_CARD.widthMm : ID1_CARD.heightMm) / 2
  return (x, y) => {
    const [dx, dy] = [x - cx, y - cy]
    if (!insideRoundedBox(Math.abs(dx), Math.abs(dy), hw, hh)) return null
    if (dx > -hw + 10 && dx < -hw + 22 && dy > -6 && dy < 6) return [214, 186, 98]
    if (dy > hh - 16 && dy < hh - 7) return [28, 34, 46]
    return [36, 86, 148]
  }
}

type CartridgePaintOptions = {
  cartridge: ReferenceCartridge
  isCase: boolean
  cx: number
  cy: number
  rotDeg?: number
}

const caseRadiusAt = (s: number, l3: number, bodyR: number, bulletR: number) => {
  const neckStart = 0.72 * l3
  if (s < neckStart || bulletR >= 0.9 * bodyR) return bodyR
  const f = clamp01((s - neckStart) / (0.14 * l3))
  return bodyR + f * (bulletR * 1.06 - bodyR)
}

/** Paints a brass case or loaded cartridge lying flat centered at `(cx, cy)` along angle `rotDeg`. */
function cartridgePainter(o: CartridgePaintOptions): (x: number, y: number) => Rgb | null {
  const { cartridge: c, isCase, cx, cy, rotDeg = 0 } = o
  const L = isCase ? c.caseLengthMm : defined(c.cartridgeLengthMm)
  const bodyR = (c.baseDiameterMm ?? defined(c.rimDiameterMm)) / 2
  const rimR = (c.rimDiameterMm ?? defined(c.baseDiameterMm)) / 2
  const bulletR = (c.bulletDiameterMm ?? bodyR * 1.8) / 2
  const [cs, sn] = [Math.cos((rotDeg * Math.PI) / 180), Math.sin((rotDeg * Math.PI) / 180)]
  const brass: Rgb = [198, 168, 92]
  const copper: Rgb = [184, 114, 72]
  return (x, y) => {
    const [dx, dy] = [x - cx, y - cy]
    const [s, t] = [dx * cs + dy * sn + L / 2, Math.abs(-dx * sn + dy * cs)]
    if (s < 0 || s > L) return null
    if (s <= 1.3) return t <= rimR ? brass : null
    if (s <= c.caseLengthMm)
      return t <= caseRadiusAt(s, c.caseLengthMm, bodyR, bulletR) ? brass : null
    const u = (s - c.caseLengthMm) / Math.max(1, L - c.caseLengthMm)
    return t <= bulletR * Math.sqrt(Math.max(0, 1 - u * u)) ? copper : null
  }
}

type RulerPaintOptions = {
  cx: number
  cy: number
  lengthMm: number
  widthMm: number
  rotDeg?: number
  face?: Rgb
  tick?: Rgb
  periodDiv?: number
}

function tickLengthFor(k: number, periodDiv: number): number {
  if (k % (2 * periodDiv) === 0) return 8
  if (k % periodDiv === 0) return 5.8
  return 3.4
}

/** Paints a metric ruler lying flat centered at `(cx, cy)` along `rotDeg` with 1, 5 and 10 mm graduations. */
function rulerPainter(o: RulerPaintOptions): (x: number, y: number) => Rgb | null {
  const {
    cx,
    cy,
    lengthMm,
    widthMm,
    rotDeg = 0,
    face = [212, 214, 218],
    tick = [24, 24, 26],
    periodDiv = 5,
  } = o
  const [cs, sn] = [Math.cos((rotDeg * Math.PI) / 180), Math.sin((rotDeg * Math.PI) / 180)]
  return (x, y) => {
    const [dx, dy] = [x - cx, y - cy]
    const [s, d] = [dx * cs + dy * sn + lengthMm / 2, -dx * sn + dy * cs + widthMm / 2]
    if (s < 0 || s > lengthMm || d < 0 || d > widthMm) return null
    const k = Math.round(s)
    if (s >= 5 && s <= lengthMm - 5 && Math.abs(s - k) <= 0.17 && d <= tickLengthFor(k, periodDiv))
      return tick
    return face
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

describe('findReferenceObject: Euro coins (sure types)', () => {
  const views = [
    { name: 'front', tilt: 0, yaw: 0, roll: 0 },
    { name: 'tilt 20 deg, rolled 15', tilt: 20, yaw: 0, roll: 15 },
    { name: 'tilt 30 deg', tilt: 30, yaw: 0, roll: -10 },
  ]

  for (const id of ['2eur', '1eur', '5c'] as const)
    for (const v of views)
      it(`identifies ${id} coin (${v.name}) with scale error under 2 %`, () => {
        const cam: Camera = {
          width: 1200,
          height: 900,
          pxPerMm: 6.5,
          tilt: v.tilt,
          yaw: v.yaw,
          roll: v.roll,
          depth: 5,
        }
        const { image, h } = renderPlane({
          cam,
          gradient: 0.15,
          noise: 3,
          paint: coinPainter(id, 30, -18),
        })
        const fit = findReferenceObject(image)
        expect(fit).toBeDefined()
        if (!fit) return
        expect([fit.kind, fit.id, fit.sure]).toEqual(['coin', id, true])
        expect(
          Math.abs(fit.pxPerMm / directionalScale(h, { x: 30, y: -18 }, 1, 0) - 1),
        ).toBeLessThan(0.02)
        const cal = calibrate([toReference(fit.calibration)], 0, fit.centre)
        const a = toTarget(cal, project(h, { x: -20, y: 20 }))
        const b = toTarget(cal, project(h, { x: 40, y: -30 }))
        expect(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) / Math.hypot(60, 50) - 1)).toBeLessThan(
          0.02,
        )
      })
})

describe('findReferenceObject: Euro coin orientation under yaw and tilt', () => {
  it('keeps target axes aligned with photo horizontal under yaw and diagonal tilt', () => {
    for (const [tilt, yaw] of [
      [0, 30],
      [20, 20],
      [0, 0],
    ] as const) {
      const cam: Camera = { width: 1200, height: 900, pxPerMm: 6.5, tilt, yaw, roll: 0, depth: 5 }
      const { image } = renderPlane({ cam, noise: 2, paint: coinPainter('1eur', 0, 0) })
      const fit = findReferenceObject(image)
      expect(fit).toBeDefined()
      if (!fit) return
      const cal = calibrate([toReference(fit.calibration)], 0, fit.centre)
      const right = toTarget(cal, { x: fit.centre.x + 80, y: fit.centre.y })
      expect(right.x).toBeGreaterThan(0)
      expect(Math.abs(right.y)).toBeLessThan(0.02 * right.x)
    }
  })
})

describe('findReferenceObject: Euro coin disambiguation and guessed choices', () => {
  it('tells 1 € apart from 50 c by bimetal ring and 20 c apart from 5 c by color', () => {
    const cam: Camera = { width: 1200, height: 900, pxPerMm: 6.5, tilt: 20, roll: 12, depth: 5 }
    const detect = (id: EuroCoinId) => {
      const f = findReferenceObject(renderPlane({ cam, paint: coinPainter(id, 0, 0) }).image)
      return [f?.kind, f?.id, f?.sure]
    }
    expect(detect('1eur')).toEqual(['coin', '1eur', true])
    expect(detect('5c')).toEqual(['coin', '5c', true])
    for (const id of ['50c', '20c'] as const) {
      const [kind, gotId, sure] = detect(id)
      expect([kind, sure]).toEqual(['coin', false])
      expect(['50c', '20c', '10c']).toContain(gotId)
    }
  })

  it('offers one-tap choices for monochrome gold coins (50 c, 20 c, 10 c) with accurate scale per choice at 30 deg tilt', () => {
    const cam: Camera = { width: 1200, height: 900, pxPerMm: 6.5, tilt: 30, roll: 0, depth: 5 }
    for (const id of ['50c', '20c', '10c'] as const) {
      const { image, h } = renderPlane({
        cam,
        sheet: [-105, -148.5, 105, 148.5],
        paint: coinPainter(id, 20, -10),
      })
      const fit = findReferenceObject(image, { paper: paperOutline(image) })
      expect([fit?.kind, fit?.sure]).toEqual(['coin', false])
      const choice = fit?.choices.find((c) => c.id === id)
      expect(choice).toBeDefined()
      if (!choice) return
      const trueMajor = directionalScale(h, { x: 20, y: -10 }, 1, 0)
      expect(Math.abs(choice.pxPerMm / trueMajor - 1)).toBeLessThan(0.02)
    }
  })
})

describe('findReferenceObject: ISO/IEC 7810 ID-1 bank/ID card', () => {
  const views = [
    { name: 'front', tilt: 0, yaw: 0, roll: 0, portrait: false },
    { name: 'tilt 25, yaw 12, roll 15', tilt: 25, yaw: 12, roll: 15, portrait: false },
    { name: 'tilt 30, portrait', tilt: 30, yaw: -10, roll: -8, portrait: true },
  ]

  for (const v of views)
    it(`detects ID-1 card (${v.name}) and corrects perspective with scale error under 2 %`, () => {
      const cam: Camera = {
        width: 1200,
        height: 900,
        pxPerMm: 4.5,
        tilt: v.tilt,
        yaw: v.yaw,
        roll: v.roll,
        depth: 4,
      }
      const { image, h } = renderPlane({
        cam,
        gradient: 0.18,
        noise: 3,
        paint: cardPainter(-25, 15, v.portrait),
      })
      const fit = findReferenceObject(image)
      expect(fit).toBeDefined()
      if (!fit) return
      expect([fit.kind, fit.sure, fit.calibration.kind]).toEqual(['card', true, 'rectangle'])
      expect(Math.abs(fit.pxPerMm / localScale(h, { x: -25, y: 15 }) - 1)).toBeLessThan(0.02)
      const cal = calibrate([toReference(fit.calibration)], 0, fit.centre)
      const p1 = toTarget(cal, project(h, { x: -80, y: -50 }))
      const p2 = toTarget(cal, project(h, { x: 70, y: 60 }))
      expect(
        Math.abs(Math.hypot(p2.x - p1.x, p2.y - p1.y) / Math.hypot(150, 110) - 1),
      ).toBeLessThan(0.02)
    })
})

const CARTRIDGE_CASES = [
  { name: '9 mm Luger case, front', id: '9-mm-luger', isCase: true, tilt: 0, roll: 0, rot: 0 },
  {
    name: '9 mm Luger cartridge, tilt 30 deg',
    id: '9-mm-luger',
    isCase: false,
    tilt: 30,
    roll: 0,
    rot: 0,
  },
  { name: '.308 Win. case, tilt 25 deg', id: '308-win', isCase: true, tilt: 25, roll: 12, rot: 10 },
  {
    name: '.308 Win. cartridge, tilt 30 deg',
    id: '308-win',
    isCase: false,
    tilt: 30,
    roll: 0,
    rot: 90,
  },
  {
    name: '.357 Magnum rimmed case, tilt 25 deg',
    id: '357-magnum',
    isCase: true,
    tilt: 25,
    roll: 8,
    rot: 0,
  },
] as const

describe('findReferenceObject: catalogue cartridge or case lying flat', () => {
  for (const tc of CARTRIDGE_CASES)
    it(`detects ${tc.name} with scale error under 2 %`, () => {
      const c = catalogueCartridge(tc.id)
      const cam: Camera = {
        width: 1200,
        height: 900,
        pxPerMm: 6,
        tilt: tc.tilt,
        yaw: 0,
        roll: tc.roll,
        depth: 5,
      }
      const { image, h } = renderPlane({
        cam,
        gradient: 0.12,
        noise: 2,
        paint: cartridgePainter({
          cartridge: c,
          isCase: tc.isCase,
          cx: 10,
          cy: -5,
          rotDeg: tc.rot,
        }),
      })
      const fit = findReferenceObject(image, { cartridges: [c] })
      expect(fit).toBeDefined()
      if (!fit) return
      expect([fit.kind, fit.id, fit.isCase]).toEqual([
        'cartridge',
        `${c.id}:${tc.isCase ? 'case' : 'cartridge'}`,
        tc.isCase,
      ])
      expect(Math.abs(fit.pxPerMm / localScale(h, { x: 10, y: -5 }) - 1)).toBeLessThan(0.02)
    })
})

const RULER_CASES = [
  {
    name: 'metal ruler, front',
    tilt: 0,
    yaw: 0,
    roll: 0,
    rot: 0,
    face: [212, 214, 218] as Rgb,
    tick: [24, 24, 26] as Rgb,
  },
  {
    name: 'metal ruler, tilt 30 deg',
    tilt: 30,
    yaw: 0,
    roll: 0,
    rot: 0,
    face: [212, 214, 218] as Rgb,
    tick: [24, 24, 26] as Rgb,
  },
  {
    name: 'yellow tape, tilt 25 deg, rolled 12',
    tilt: 25,
    yaw: 8,
    roll: 12,
    rot: 5,
    face: [232, 204, 62] as Rgb,
    tick: [22, 22, 24] as Rgb,
  },
  {
    name: 'white ruler on white paper, tilt 20 deg',
    tilt: 20,
    yaw: 0,
    roll: 0,
    rot: 0,
    face: PAPER,
    tick: [26, 26, 28] as Rgb,
  },
  {
    name: 'dark steel ruler with light graduations',
    tilt: 20,
    yaw: 0,
    roll: -8,
    rot: 0,
    face: [48, 50, 54] as Rgb,
    tick: [228, 228, 224] as Rgb,
  },
] as const

describe('findReferenceObject: metric mm ruler', () => {
  for (const tc of RULER_CASES)
    it(`detects ${tc.name} with scale error under 2 %`, () => {
      const cam: Camera = {
        width: 1400,
        height: 900,
        pxPerMm: 7.5,
        tilt: tc.tilt,
        yaw: tc.yaw,
        roll: tc.roll,
        depth: 5,
      }
      const { image, h } = renderPlane({
        cam,
        gradient: 0.12,
        noise: 2,
        paint: rulerPainter({
          cx: 0,
          cy: -30,
          lengthMm: 120,
          widthMm: 22,
          rotDeg: tc.rot,
          face: tc.face,
          tick: tc.tick,
        }),
      })
      const fit = findReferenceObject(image)
      expect(fit).toBeDefined()
      if (!fit) return
      expect([fit.kind, fit.sure, fit.calibration.kind]).toEqual(['ruler', true, 'line'])
      const rad = (tc.rot * Math.PI) / 180
      const truth = directionalScale(h, { x: 0, y: -30 }, Math.cos(rad), Math.sin(rad))
      expect(Math.abs(fit.pxPerMm / truth - 1)).toBeLessThan(0.02)
    })
})

describe('findReferenceObject: ruler edge cases', () => {
  it('keeps tracking a metric ruler when isolated ticks are obscured', () => {
    const cam: Camera = { width: 1400, height: 900, pxPerMm: 7.5, depth: 5 }
    const base = rulerPainter({ cx: 0, cy: -30, lengthMm: 120, widthMm: 22 })
    const { image, h } = renderPlane({
      cam,
      paint: (x, y) => {
        if (y >= -41 && y <= -19 && (Math.abs(x - -6) <= 0.45 || Math.abs(x - 6) <= 0.45))
          return [212, 214, 218]
        return base(x, y)
      },
    })
    const fit = findReferenceObject(image)
    expect([fit?.kind, fit?.sure]).toEqual(['ruler', true])
    if (!fit) return
    expect(Math.abs(fit.pxPerMm / directionalScale(h, { x: 0, y: -30 }, 1, 0) - 1)).toBeLessThan(
      0.02,
    )
  })

  it('rejects an imperial ruler with mod-4/mod-8 tick hierarchy', () => {
    const cam: Camera = { width: 1400, height: 900, pxPerMm: 7.5, depth: 5 }
    const { image } = renderPlane({
      cam,
      paint: rulerPainter({ cx: 0, cy: -30, lengthMm: 120, widthMm: 22, periodDiv: 4 }),
    })
    expect(findReferenceObject(image)).toBeUndefined()
  })
})

describe('findReferenceObject: non-standard object rejections', () => {
  it('rejects fronto-parallel non-ID-1 rectangles (4:3, A5, 3:2, 16:9)', () => {
    const cam: Camera = { width: 1200, height: 900, pxPerMm: 4.5, depth: 5 }
    for (const [wMm, hMm] of [
      [80, 60],
      [85, 60.1],
      [90, 60],
      [96, 54],
    ] as const) {
      const { image } = renderPlane({
        cam,
        noise: 2,
        paint: (x, y) => (Math.abs(x) <= wMm / 2 && Math.abs(y) <= hMm / 2 ? [42, 76, 134] : null),
      })
      expect(findReferenceObject(image), `${wMm}x${hMm}`).toBeUndefined()
    }
  })

  it('does not detect a pen (no standard size)', () => {
    const cam: Camera = { width: 1200, height: 900, pxPerMm: 5.5, depth: 5 }
    const luger = catalogueCartridge('9-mm-luger')
    const { image } = renderPlane({
      cam,
      paint: (x, y) => {
        if (Math.abs(x) <= 71 && Math.abs(y) <= 4.75) return [32, 66, 152]
        if (x >= 20 && x <= 62 && y > 4.75 && y <= 7.5) return [170, 174, 180]
        return null
      },
    })
    expect(findReferenceObject(image, { cartridges: [luger] })).toBeUndefined()
  })
})

describe('findReferenceObject: target-only rejections', () => {
  it('returns undefined on blank paper and on existing synthetic target photos without reference objects', async () => {
    const blank = renderPlane({
      cam: { width: 800, height: 600, pxPerMm: 5, depth: 5 },
      gradient: 0.2,
      noise: 3,
      paint: () => null,
    }).image
    expect(findReferenceObject(blank)).toBeUndefined()
    for (const file of [
      'phone-light.jpg',
      'scan-light.jpg',
      'phone-dark.jpg',
      'phone-night.jpg',
      'scan-orange.jpg',
    ]) {
      const url = new URL(`./fixtures/target-photos/${file}`, import.meta.url)
      const { data, info } = await sharp(readFileSync(url))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      const img: RgbaImage = {
        width: info.width,
        height: info.height,
        data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
      }
      expect(findReferenceObject(img), file).toBeUndefined()
    }
  })
})

describe('findReferenceObject: bullseye clutter and coordinate mapping', () => {
  it('maps a reference object fit from a resized crop back to full photo pixels', () => {
    const cam: Camera = { width: 1000, height: 800, pxPerMm: 6, depth: 5 }
    const fit = findReferenceObject(renderPlane({ cam, paint: coinPainter('1eur', 0, 0) }).image)
    expect(fit).toBeDefined()
    if (!fit) return
    const mapped = referenceObjectOnPhoto(fit, 0.5, 40, 20)
    expect(mapped.pxPerMm).toBeCloseTo(fit.pxPerMm * 2, 6)
    expect(mapped.centre.x).toBeCloseTo(fit.centre.x * 2 + 40, 6)
    expect(mapped.centre.y).toBeCloseTo(fit.centre.y * 2 + 20, 6)
    expect(mapped.ellipse?.semiMajor).toBeCloseTo((fit.ellipse?.semiMajor ?? 0) * 2, 6)
  })

  it('finds a coin next to a matte black bullseye and bullet holes without mistaking the bullseye for a coin', () => {
    const cam: Camera = { width: 1200, height: 900, pxPerMm: 5.5, tilt: 25, roll: 10, depth: 5 }
    const coin = coinPainter('2eur', 58, -22)
    const holes: Point[] = [
      { x: -12, y: 10 },
      { x: -28, y: 18 },
      { x: -5, y: 24 },
      { x: -20, y: 5 },
      { x: -15, y: -12 },
    ]
    const { image, h } = renderPlane({
      cam,
      noise: 3,
      paint: (x, y) => {
        const c = coin(x, y)
        if (c) return c
        for (const hole of holes) if (Math.hypot(x - hole.x, y - hole.y) <= 3.8) return [42, 40, 38]
        if (Math.hypot(x + 20, y - 10) <= 28) return [28, 28, 30]
        return null
      },
    })
    const fit = findReferenceObject(image)
    expect([fit?.kind, fit?.id, fit?.sure]).toEqual(['coin', '2eur', true])
    if (!fit) return
    const truth = directionalScale(h, { x: 58, y: -22 }, 1, 0)
    expect(Math.abs(fit.pxPerMm / truth - 1)).toBeLessThan(0.02)
  })
})
