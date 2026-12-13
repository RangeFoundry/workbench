import { expect, it } from 'vitest'
import type { RgbaImage } from '../src/image.ts'
import { holeDetector } from '../src/inference-port.ts'
import type { FaceSearch, PrintedFace } from '../src/target-face.ts'
import { paperEdge, paperOutline } from '../src/target-paper.ts'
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

/** A light card filling the photo, no edge in sight, with dark round holes `diameter` px across at `at`. */
function cardWithHoles(width: number, height: number, diameter: number, at: Array<[number, number]>): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const hole = at.some(([cx, cy]) => Math.hypot(x - cx, y - cy) <= diameter / 2)
      data.set(hole ? [40, 38, 36, 255] : [226, 224, 216, 255], (y * width + x) * 4)
    }
  return { width, height, data }
}

it('takes the scale from holes found on a photo without paper, as their median diameter over the caliber', async () => {
  // 4 px/mm: 9 mm holes are 36 px across on a photo 250 mm long, where A4 would guess 3.37 px/mm
  const image = cardWithHoles(1000, 750, 36, [
    [400, 300],
    [470, 340],
    [430, 410],
    [540, 380],
    [380, 450],
    [600, 300],
  ])
  const outline = paperOutline(image)
  expect(paperEdge(outline, image.width, image.height)).toBe(false)
  const guess = bestTarget(search(), outline, undefined, { calibrated: false, paperEdge: false })
  if (guess?.source !== 'paper') throw new Error('no paper guess to run at')
  const found = await holeDetector.propose({
    image,
    pxPerM: (1000 * guess.long) / guess.longMm,
    expectedHoleDiameter: 0.009,
    auto: true,
  })
  const best = bestTarget(search(), outline, undefined, {
    calibrated: true,
    replacePaper: true,
    paperEdge: false,
    holes: { proposals: found.proposals, bulletMm: 9 },
  })
  if (best?.source !== 'holes') throw new Error(`source ${best?.source}, not holes`)
  expect(Math.abs(best.long / best.longMm / 4 - 1)).toBeLessThan(0.05)
})
