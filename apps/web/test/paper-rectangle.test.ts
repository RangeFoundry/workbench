import { expect, it } from 'vitest'
import { paperRectangle } from '../src/lib/paper-rectangle.ts'

/** The corners of a w x h sheet about (500, 400), turned by `deg`. */
const sheet = (w: number, h: number, deg: number) => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)]
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x = 0, y = 0]) => ({ x: 500 + x * c - y * s, y: 400 + x * s + y * c }))
}

it('measures a sheet along its own longer edge, whatever its turn on the photo', () => {
  for (const deg of [0, 30, 45, 90]) {
    const r = paperRectangle(sheet(297, 210, deg))
    expect(r.long).toBeCloseTo(297, 6)
    expect(r.centre.x).toBeCloseTo(500, 6)
    expect(r.centre.y).toBeCloseTo(400, 6)
  }
})

it('takes the rectangle about a hull with more points than corners', () => {
  // an octagon: the sheet with its corners cut, as the hull of a photo's light area
  const hull = [
    { x: 10, y: 0 },
    { x: 287, y: 0 },
    { x: 297, y: 10 },
    { x: 297, y: 200 },
    { x: 287, y: 210 },
    { x: 10, y: 210 },
    { x: 0, y: 200 },
    { x: 0, y: 10 },
  ]
  expect(paperRectangle(hull).long).toBeCloseTo(297, 6)
})
