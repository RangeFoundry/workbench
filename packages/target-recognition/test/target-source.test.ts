import { expect, it } from 'vitest'
import type { FaceSearch, PrintedFace } from '../src/target-face.ts'
import { bestTarget } from '../src/target-source.ts'

const mm = (value: number) => ({ value, unit: 'mm' as const })
const face = (id: string, paper?: [number, number]): PrintedFace => ({
  id,
  name: id,
  rings: [{ value: 10, diameter: mm(10) }],
  blackDiameter: mm(10),
  ...(paper && { paper: { width: mm(paper[0]), height: mm(paper[1]) } }),
})
/** Faces ranked best first with the rings each matched, a ring score apart unless a score is given. */
const search = (...ranked: Array<[string, number, number?]>): FaceSearch => ({
  ellipses: [],
  rings: [],
  blacks: [],
  ranked: ranked.map(([id, matched, score], i) => ({
    id,
    name: id,
    score: score ?? -i,
    matched,
    confidence: undefined,
  })),
  fits: [],
  alike: [],
  sure: false,
})
const paper = [
  { x: 0, y: 0 },
  { x: 400, y: 0 },
  { x: 400, y: 300 },
  { x: 0, y: 300 },
]
const paperScale = (s: FaceSearch, options: { record?: PrintedFace; faces?: PrintedFace[] }) => {
  const best = bestTarget(s, paper, undefined, { calibrated: false, ...options })
  return best?.source === 'paper' ? { long: best.long, longMm: best.longMm, sheet: best.sheet?.id } : best
}

it("takes the sheet size of the group's face record before the best-ranked face", () => {
  const faces = [face('ranked', [420, 297])]
  expect(paperScale(search(['ranked', 4]), { record: face('record', [210, 148]), faces })).toEqual({
    long: 400,
    longMm: 210,
    sheet: 'record',
  })
})

it('takes the sheet size of the best-ranked face without a record that has one', () => {
  const faces = [face('second', [210, 148]), face('first', [148, 420])]
  expect(paperScale(search(['first', 4], ['second', 4]), { record: face('record'), faces })).toEqual({
    long: 400,
    longMm: 420,
    sheet: 'first',
  })
})

it('takes A4 without a sheet size', () => {
  expect(paperScale(search(['ranked', 4]), { record: face('record'), faces: [face('ranked')] })).toEqual({
    long: 400,
    longMm: 297,
    sheet: undefined,
  })
})

it('takes A4, not the sheet size of a best-ranked face that matched too few rings', () => {
  const faces = [face('ranked', [420, 297])]
  expect(paperScale(search(['ranked', 2]), { faces })).toEqual({ long: 400, longMm: 297, sheet: undefined })
})

it('takes A4, not the sheet size of a best-ranked face tied with another', () => {
  const faces = [face('ranked', [420, 297])]
  expect(paperScale(search(['ranked', 4, 0], ['twin', 4, 0]), { faces })).toEqual({
    long: 400,
    longMm: 297,
    sheet: undefined,
  })
})
