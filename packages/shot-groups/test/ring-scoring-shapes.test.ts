import { describe, expect, it } from 'vitest'
import { faceAlignment, type ScoringFace, scoreGroupOnFace, scoreShot } from '../src/ring-scoring.ts'
import { defined } from './defined.ts'

const mmq = (value: number) => ({ value })
const mm = 1e-3
/** Well above the scoring tolerance of 1e-9 mm. */
const off = 1e-6

/** A face of the given rings (value, width, height or shape) and the extras of one test. */
function faceOf(
  rings: { value: number; w: number; h?: number; shape?: 'circle' | 'square' | 'stadium' }[],
  extra: Partial<ScoringFace> = {},
): ScoringFace {
  return {
    rings: rings.map((r) => ({
      value: r.value,
      diameter: mmq(r.w),
      ...(r.h && { height: mmq(r.h) }),
      ...(r.shape && { shape: r.shape }),
    })),
    events: [{ id: 'test-event' }],
    ...extra,
  }
}

/** A shot at x, y mm from the face center, in target m. */
const shot = (x: number, y: number) => ({ x: x * mm, y: y * mm })

// 9: 100 wide, 60 high; 10: 40 wide, 20 high
const ovalFace = faceOf([
  { value: 9, w: 100, h: 60 },
  { value: 10, w: 40, h: 20 },
])

describe('scoreShot on an oval face', () => {
  it('counts a hole center on the ring line as inside along both axes', () => {
    expect(scoreShot(ovalFace, shot(50, 0), 0).value).toBe(9)
    expect(scoreShot(ovalFace, shot(-50, 0), 0).value).toBe(9)
    expect(scoreShot(ovalFace, shot(0, 30), 0).value).toBe(9)
    expect(scoreShot(ovalFace, shot(0, -30), 0).value).toBe(9)
    expect(scoreShot(ovalFace, shot(20, 0), 0).value).toBe(10)
    expect(scoreShot(ovalFace, shot(0, 10), 0).value).toBe(10)
  })

  it('counts a hole center just inside and just outside along both axes', () => {
    expect(scoreShot(ovalFace, shot(50 - off, 0), 0).value).toBe(9)
    expect(scoreShot(ovalFace, shot(50 + off, 0), 0).value).toBe(0)
    expect(scoreShot(ovalFace, shot(0, 30 - off), 0).value).toBe(9)
    expect(scoreShot(ovalFace, shot(0, 30 + off), 0).value).toBe(0)
    expect(scoreShot(ovalFace, shot(20 - off, 0), 0).value).toBe(10)
    expect(scoreShot(ovalFace, shot(20 + off, 0), 0).value).toBe(9)
    expect(scoreShot(ovalFace, shot(0, 10 - off), 0).value).toBe(10)
    expect(scoreShot(ovalFace, shot(0, 10 + off), 0).value).toBe(9)
  })

  it('scores by height on the vertical axis, not by the width', () => {
    // 40 mm above the center is inside a circle of the width and outside the oval
    expect(scoreShot(ovalFace, shot(0, 40), 0).value).toBe(0)
    expect(scoreShot(ovalFace, shot(40, 0), 0).value).toBe(9)
  })

  it('adds the hole radius along both axes', () => {
    const hole = 4 * mm
    expect(scoreShot(ovalFace, shot(52, 0), hole).value).toBe(9)
    expect(scoreShot(ovalFace, shot(52 + off, 0), hole).value).toBe(0)
    expect(scoreShot(ovalFace, shot(0, 32), hole).value).toBe(9)
    expect(scoreShot(ovalFace, shot(0, 32 + off), hole).value).toBe(0)
  })
})

describe('scoreShot on an oval face, off the axes', () => {
  it('touches off the axes when the hole reaches the ellipse, as a brute-force search finds', () => {
    const [a, b] = [50, 30]
    const nearest = (x: number, y: number) => {
      let best = Number.POSITIVE_INFINITY
      for (let i = 0; i <= 200000; i++) {
        const t = (i / 200000) * 2 * Math.PI
        best = Math.min(best, Math.hypot(a * Math.cos(t) - x, b * Math.sin(t) - y))
      }
      return best
    }
    for (const [x, y] of [
      [40, 25],
      [55, 12],
      [20, 38],
      [-45, 30],
      [3, -33],
    ] satisfies [number, number][]) {
      const gap = nearest(x, y)
      expect(scoreShot(ovalFace, shot(x, y), 2 * (gap + 1e-3) * mm).value).toBe(9)
      expect(scoreShot(ovalFace, shot(x, y), 2 * (gap - 1e-3) * mm).value).toBe(0)
    }
  })

  it('finds the gap to a wide and a tall oval off the axes to well below a micrometer', () => {
    // `gap` mm out along the normal of the ellipse point at parameter `t`: the gap is exactly that
    for (const [w, h, gap] of [
      [100, 60, 5],
      [60, 100, 5],
      [100, 60, 80],
      [60, 100, 80],
    ] satisfies [number, number, number][]) {
      const one = faceOf([{ value: 9, w, h }])
      const [a, b] = [w / 2, h / 2]
      for (const t of [0.05, 0.3, 0.7, 1.2, 1.52, 2.5, 4]) {
        const n = Math.hypot(Math.cos(t) / a, Math.sin(t) / b)
        const x = a * Math.cos(t) + (gap * Math.cos(t)) / a / n
        const y = b * Math.sin(t) + (gap * Math.sin(t)) / b / n
        expect(scoreShot(one, shot(x, y), 2 * (gap + off) * mm).value, `${w} ${t}`).toBe(9)
        expect(scoreShot(one, shot(x, y), 2 * (gap - off) * mm).value, `${w} ${t}`).toBe(0)
      }
    }
  })
})

// 9: 100 wide, 160 high (half circle ends of radius 50 about y = +-30); 10: 40 wide, 100 high, its inner ten 20 wide and 60 high
const stadium = faceOf(
  [
    { value: 9, w: 100, h: 160, shape: 'stadium' },
    { value: 10, w: 40, h: 100, shape: 'stadium' },
  ],
  { innerTen: { diameter: mmq(20), height: mmq(60), rule: 'touch' } },
)

describe('scoreShot on a stadium face', () => {
  it('counts a hole center on the straight sides and the ends as inside', () => {
    // the straight side holds for every height up to the end of the straight part
    for (const y of [0, 15, 30, -30]) expect(scoreShot(stadium, shot(50, y), 0).value).toBe(9)
    expect(scoreShot(stadium, shot(0, 80), 0).value).toBe(9)
    expect(scoreShot(stadium, shot(0, -80), 0).value).toBe(9)
    // 45 degrees on the end half circle: 50 cos 45 = 35.355 across, 30 + 35.355 up
    const k = 50 * Math.SQRT1_2
    expect(scoreShot(stadium, shot(k, 30 + k), 0).value).toBe(9)
    expect(scoreShot(stadium, shot(-k, -30 - k), 0).value).toBe(9)
  })

  it('misses just outside the straight sides and the ends', () => {
    for (const y of [0, 30, -30]) expect(scoreShot(stadium, shot(50 + off, y), 0).value).toBe(0)
    expect(scoreShot(stadium, shot(0, 80 + off), 0).value).toBe(0)
    const k = 50 * Math.SQRT1_2
    expect(scoreShot(stadium, shot(k + off, 30 + k + off), 0).value).toBe(0)
  })

  it('is not the ellipse of the same width and height', () => {
    // the ellipse of 100 by 160 leaves this point out; the stadium holds it
    expect(scoreShot(stadium, shot(48, 25), 0).value).toBe(9)
  })

  it('takes the nearest inner ring on the straight part and on the end', () => {
    expect(scoreShot(stadium, shot(20, 10), 0).value).toBe(10)
    expect(scoreShot(stadium, shot(20 + off, 10), 0).value).toBe(9)
    expect(scoreShot(stadium, shot(0, 50), 0).value).toBe(10)
    expect(scoreShot(stadium, shot(0, 50 + off), 0).value).toBe(9)
  })
})

describe('scoreShot on a stadium face, with the hole', () => {
  it('adds the hole radius to the straight sides and round the ends', () => {
    const hole = 4 * mm
    expect(scoreShot(stadium, shot(52, 0), hole).value).toBe(9)
    expect(scoreShot(stadium, shot(52 + off, 0), hole).value).toBe(0)
    expect(scoreShot(stadium, shot(0, 82), hole).value).toBe(9)
    expect(scoreShot(stadium, shot(0, 82 + off), hole).value).toBe(0)
    // a hole beside the end reaches the half circle at its radius from the circle's center (0, 30)
    const k = 52 * Math.SQRT1_2
    expect(scoreShot(stadium, shot(k, 30 + k), hole).value).toBe(9)
    expect(scoreShot(stadium, shot(k + off, 30 + k + off), hole).value).toBe(0)
  })

  it('scores the inner ten as a stadium by touch', () => {
    expect(scoreShot(stadium, shot(10, 0), 0).innerTen).toBe(true)
    expect(scoreShot(stadium, shot(10, 20), 0).innerTen).toBe(true)
    expect(scoreShot(stadium, shot(10 + off, 20), 0).innerTen).toBe(false)
    expect(scoreShot(stadium, shot(0, 30), 0).innerTen).toBe(true)
    expect(scoreShot(stadium, shot(0, 30 + off), 0).innerTen).toBe(false)
    // inside the ring 10 but outside the inner ten
    expect(scoreShot(stadium, shot(15, 20), 0)).toEqual({ value: 10, innerTen: false })
  })

  it('refuses ring marks like any non-circular face', () => {
    expect(faceAlignment(stadium, [{ ring: 9, x: 0.05, y: 0 }], undefined)).toEqual({
      issue: { code: 'circular-rings', params: {} },
    })
  })
})

describe('scoreShot on a face with several bulls', () => {
  const rings = [
    { value: 9, w: 20 },
    { value: 10, w: 10 },
  ]
  const bulls = [
    { x: mmq(-8), y: mmq(0), zone: 'left' },
    { x: mmq(8), y: mmq(0), zone: 'right' },
  ]
  const two = faceOf(rings, { bulls })

  it('scores a shot against the nearest bull', () => {
    // 5 mm from the right bull and 11 mm from the left one
    expect(scoreShot(two, shot(3, 0), 0)).toMatchObject({ value: 10, zone: 'right' })
    expect(scoreShot(two, shot(-13, 0), 0)).toMatchObject({ value: 10, zone: 'left' })
  })

  it('scores a shot near each bull by that bull', () => {
    expect(scoreShot(two, shot(-8, 10), 0)).toMatchObject({ value: 9, zone: 'left' })
    expect(scoreShot(two, shot(8, -10 - off), 0)).toMatchObject({ value: 0, zone: 'right' })
    expect(scoreShot(two, shot(8 + 9, 0), 0)).toMatchObject({ value: 9, zone: 'right' })
  })

  it('gives an equidistant shot to the first bull of the record', () => {
    // 9.43 mm from both bulls: ring 9 for either
    expect(scoreShot(two, shot(0, 5), 0)).toMatchObject({ value: 9, zone: 'left' })
    const swapped = faceOf(rings, { bulls: [defined(bulls[1]), defined(bulls[0])] })
    expect(scoreShot(swapped, shot(0, 5), 0)).toMatchObject({ value: 9, zone: 'right' })
  })

  it('scores a shot far from every bull as a miss', () => {
    expect(scoreShot(two, shot(0, 100), 0).value).toBe(0)
  })

  it('leaves out the zone for a bull without a label and for a face without bulls', () => {
    const plain = faceOf(rings, { bulls: [{ x: mmq(5), y: mmq(0) }] })
    expect(scoreShot(plain, shot(5, 0), 0)).toEqual({ value: 10, innerTen: false, bull: 0 })
    expect(scoreShot(faceOf(rings), shot(0, 0), 0)).toEqual({ value: 10, innerTen: false })
  })
})

describe('scoreShot on a two-zone card', () => {
  const card = faceOf(
    [
      { value: 8, w: 60 },
      { value: 9, w: 30 },
      { value: 10, w: 10 },
    ],
    {
      bulls: [
        { x: mmq(0), y: mmq(50), zone: 'upper' },
        { x: mmq(0), y: mmq(-50), zone: 'lower' },
      ],
      innerTen: { diameter: mmq(4) },
    },
  )

  it('scores each zone by its own bull and names the zone', () => {
    expect(scoreShot(card, shot(0, 52), 0)).toEqual({
      value: 10,
      innerTen: true,
      zone: 'upper',
      bull: 0,
    })
    expect(scoreShot(card, shot(10, -50), 0)).toEqual({
      value: 9,
      innerTen: false,
      zone: 'lower',
      bull: 1,
    })
    expect(scoreShot(card, shot(0, 50 - 30), 0)).toMatchObject({ value: 8, zone: 'upper' })
    expect(scoreShot(card, shot(0, 50 - 30 - off), 0)).toMatchObject({ value: 0, zone: 'upper' })
  })

  it('does not score the band between the zones', () => {
    expect(scoreShot(card, shot(0, 0), 0).value).toBe(0)
  })
})

describe('scoreShot with a square area', () => {
  // outer square of 100 mm edge, then a circle of 60 mm
  const square = faceOf([
    { value: 4, w: 100, shape: 'square' },
    { value: 5, w: 60 },
  ])

  it('counts a hole center on the edge as inside and just outside as outside', () => {
    for (const [x, y] of [
      [50, 0],
      [-50, 10],
      [0, 50],
      [20, -50],
      [50, 50],
    ] satisfies [number, number][]) {
      expect(scoreShot(square, shot(x, y), 0).value).toBe(4)
    }
    expect(scoreShot(square, shot(50 + off, 0), 0).value).toBe(0)
    expect(scoreShot(square, shot(0, -50 - off), 0).value).toBe(0)
    expect(scoreShot(square, shot(50 + off, 50), 0).value).toBe(0)
  })

  it('counts the corner of the square, not a circle through it', () => {
    // 70 mm from the center: outside the circle of the edge, inside the square
    expect(scoreShot(square, shot(49, 49), 0).value).toBe(4)
  })

  it('adds the hole radius to the edge and rounds it at the corner', () => {
    const hole = 4 * mm
    expect(scoreShot(square, shot(52, 0), hole).value).toBe(4)
    expect(scoreShot(square, shot(52 + off, 0), hole).value).toBe(0)
    // 2.83 mm from the corner against a 2 mm hole radius, then 1.98 mm
    expect(scoreShot(square, shot(52, 52), hole).value).toBe(0)
    expect(scoreShot(square, shot(51.4, 51.4), hole).value).toBe(4)
  })

  it('scores the rings inside the square as before', () => {
    expect(scoreShot(square, shot(30, 0), 0).value).toBe(5)
    expect(scoreShot(square, shot(30 + off, 0), 0).value).toBe(4)
  })
})

describe('faceAlignment', () => {
  it('refuses ring marks on a face with oval or square rings', () => {
    const marks = [
      { ring: 9, x: 0.01, y: 0 },
      { ring: 9, x: -0.01, y: 0 },
      { ring: 10, x: 0, y: 0.005 },
      { ring: 10, x: 0, y: -0.005 },
    ]
    const oval = faceOf([
      { value: 9, w: 20, h: 14 },
      { value: 10, w: 10, h: 6 },
    ])
    expect(faceAlignment(oval, marks, undefined)).toEqual({
      issue: { code: 'circular-rings', params: {} },
    })
    const outerOval = faceOf([
      { value: 9, w: 20, h: 14 },
      { value: 10, w: 10 },
    ])
    expect(faceAlignment(outerOval, marks, undefined)).toEqual({
      issue: { code: 'circular-rings', params: {} },
    })
    const square = faceOf([
      { value: 9, w: 20, shape: 'square' },
      { value: 10, w: 10, shape: 'square' },
    ])
    expect(faceAlignment(square, marks, undefined)).toEqual({
      issue: { code: 'circular-rings', params: {} },
    })
  })
})

// bulls at -70 and +70 mm from the sheet center
const twoBulls = faceOf(
  [
    { value: 8, w: 40 },
    { value: 9, w: 20 },
    { value: 10, w: 10 },
  ],
  {
    bulls: [
      { x: mmq(-70), y: mmq(0) },
      { x: mmq(70), y: mmq(0) },
    ],
  },
)
// ring marks around (71, -1) mm, on the second bull
const secondBullMarks = [
  { ring: 9, x: 0.081, y: -0.001 },
  { ring: 9, x: 0.061, y: -0.001 },
  { ring: 10, x: 0.071, y: 0.004 },
  { ring: 10, x: 0.071, y: -0.006 },
]

describe('faceAlignment on a sheet with two bulls', () => {
  it('places the face on the bull nearest the fitted center', () => {
    const a = faceAlignment(twoBulls, secondBullMarks, undefined)
    if ('issue' in a) throw new Error(a.issue.code)
    expect(a.bull).toBe(1)
    expect(a.centre.x).toBeCloseTo(0.071, 12)
    expect(a.centre.y).toBeCloseTo(-0.001, 12)
    expect(a.scale).toBeCloseTo(1, 9)
  })
})

describe('scoreGroupOnFace on a sheet with two bulls', () => {
  it('scores a group marked on the second bull about that bull', () => {
    const s = scoreGroupOnFace(
      twoBulls,
      { id: 'two', event: 'test-event', marks: secondBullMarks },
      // 0, 8 and 15 mm from the fitted center, and a stray hole on the first bull
      { shots: [shot(71, -1), shot(79, -1), shot(71, -16), shot(-69, -1)] },
      0.004,
    )
    if ('issue' in s) throw new Error(s.issue.code)
    expect(s.score).toEqual({
      shots: [
        { value: 10, innerTen: false, bull: 1 },
        { value: 9, innerTen: false, bull: 1 },
        { value: 8, innerTen: false, bull: 1 },
        { value: 0, innerTen: false, bull: 1 },
      ],
      total: 27,
      innerTenCount: 0,
    })
  })
})

describe('scoreGroupOnFace by aim on a sheet with two bulls', () => {
  it('scores a group aimed near the second bull about that bull', () => {
    const s = scoreGroupOnFace(
      twoBulls,
      { id: 'two', event: 'test-event' },
      { aim: shot(69, 0), shots: [shot(69, 0)] },
      0.004,
    )
    if ('issue' in s) throw new Error(s.issue.code)
    expect(s.alignment).toEqual({ centre: shot(69, 0), scale: 1, bull: 1 })
    expect(s.score).toEqual({
      shots: [{ value: 10, innerTen: false, bull: 1 }],
      total: 10,
      innerTenCount: 0,
    })
  })

  it('scores a group aimed at the sheet center about the sheet center', () => {
    const s = scoreGroupOnFace(
      twoBulls,
      { id: 'two', event: 'test-event' },
      { aim: { x: 0, y: 0 }, shots: [shot(-67, 0), shot(70, 9), shot(84, 0)] },
      0.004,
    )
    if ('issue' in s) throw new Error(s.issue.code)
    expect(s.score).toEqual({
      shots: [
        { value: 10, innerTen: false, bull: 0 },
        { value: 9, innerTen: false, bull: 1 },
        { value: 8, innerTen: false, bull: 1 },
      ],
      total: 27,
      innerTenCount: 0,
    })
  })
})

describe('scoreGroupOnFace on a whole sheet found on the photo', () => {
  // a synthetic sheet of three faces in a row, none at the sheet center
  const sheet = faceOf(
    [
      { value: 9, w: 20 },
      { value: 10, w: 10 },
    ],
    { bulls: [-40, 0, 40].map((x) => ({ x: mmq(x - 20), y: mmq(10) })) },
  )
  // the photo found the middle face (bull 1) at the target origin
  const choice = { id: 'sheet', event: 'test-event', bull: 1 }
  const shots = [shot(-40, 0), shot(-40, 8), shot(0, 3), shot(40, 9), shot(40, 0), shot(20, 0)]

  it('scores each shot on its nearest face of the sheet and totals the sheet', () => {
    const s = scoreGroupOnFace(sheet, choice, { shots }, mm)
    if ('issue' in s) throw new Error(s.issue.code)
    expect(s.score.shots.map((x) => [x.value, x.bull])).toEqual([
      [10, 0],
      [9, 0],
      [10, 1],
      [9, 2],
      [10, 2],
      [0, 1],
    ])
    expect(s.score.total).toBe(48)
    expect(s.bullTotals).toEqual([19, 10, 19])
    expect(s.alignment).toEqual({ centre: { x: 0.02, y: -0.01 }, scale: 1 })
  })

  it('places the one face the ring marks fit, as without the photo', () => {
    // ring 9 and ring 10 of bull 1, 20 mm left of and 10 mm above the target origin
    const marks = [
      { ring: 9, x: -0.03, y: 0.01 },
      { ring: 9, x: -0.01, y: 0.01 },
      { ring: 10, x: -0.02, y: 0.015 },
      { ring: 10, x: -0.02, y: 0.005 },
    ]
    const s = scoreGroupOnFace(sheet, { ...choice, marks }, { shots }, mm)
    if ('issue' in s) throw new Error(s.issue.code)
    expect(s.alignment.bull).toBe(1)
    expect(s.alignment.centre.x).toBeCloseTo(-0.02, 9)
    expect(s.alignment.centre.y).toBeCloseTo(0.01, 9)
  })
})
