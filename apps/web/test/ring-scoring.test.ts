import type { TargetFace } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { english } from '../src/i18n/translate.ts'
import { faceAlignment, scoreGroupOnFace } from '../src/lib/ring-scoring.ts'
import { catalogBundle } from './records.ts'

// The adapter over the ring scoring of shot-groups (packages/shot-groups/test holds the scoring tests): an issue becomes its message in the language shown.

const rifle50 = catalogBundle().targetFaces.find((f) => f.id === 'issf-50m-rifle') as TargetFace
const group = { shots: [{ x: 0, y: 0 }] }

describe('scoreGroupOnFace in the language shown', () => {
  it('scores a group, or names a missing hole size and ring marks that do not fit', () => {
    const scored = scoreGroupOnFace(
      rifle50,
      { id: rifle50.id, event: '50m-rifle-prone' },
      group,
      undefined,
      english.t,
    )
    expect('error' in scored ? scored.error : scored.score.total).toBe(10)
    expect(scoreGroupOnFace(rifle50, { id: rifle50.id }, group, undefined, english.t)).toEqual({
      error: 'No hole size: set Marker, or choose a discipline or event with a gauge.',
    })
    const marks = [0, 1, 2, 3].map((i) => ({ ring: 8 + (i % 2), x: 0, y: 0 }))
    expect(scoreGroupOnFace(rifle50, { id: rifle50.id, marks }, group, 5e-3, english.t)).toEqual({
      error: 'The ring marks do not fit: Points are degenerate. Mark them again.',
    })
  })
})

describe('faceAlignment in the language shown', () => {
  it('throws why ring marks do not fit, with the ring value', () => {
    expect(() => faceAlignment(rifle50, [{ ring: 11, x: 0, y: 0 }], undefined)).toThrow(
      'The target has no ring 11',
    )
    expect(() => faceAlignment(rifle50, [{ ring: 9, x: 0, y: 0 }], undefined)).toThrow(
      'Marks on at least two rings are needed',
    )
    expect(faceAlignment(rifle50, undefined, { x: 1, y: 2 })).toEqual({
      centre: { x: 1, y: 2 },
      scale: 1,
    })
  })
})

describe('a Z19 sheet saved before the face record had bulls', () => {
  const z19 = catalogBundle().targetFaces.find((f) => f.id === 'bds-z19-300m-pg') as TargetFace
  const event = '4108-300-m-praz-prazisionsgewehr-b-7-mm'
  // the target origin sits on the top-left face center, as a calibration on that face saves it
  const marks = [
    { ring: 6, x: 0.395, y: -0.3 },
    { ring: 6, x: 0.31, y: -0.215 },
    { ring: 6, x: 0.225, y: -0.3 },
    { ring: 8, x: 0.31, y: -0.351 },
    { ring: 8, x: 0.361, y: -0.3 },
    { ring: 8, x: 0.259, y: -0.3 },
  ]
  const groups = [
    {
      face: { id: z19.id, event },
      aim: { x: 0, y: 0 },
      shots: [
        { x: 0.01, y: 0 },
        { x: 0, y: 0.05 },
      ],
    },
    {
      face: { id: z19.id, event },
      aim: { x: 0.31, y: 0 },
      shots: [
        { x: 0.33, y: 0 },
        { x: 0.31, y: 0.06 },
      ],
    },
    {
      face: { id: z19.id, event, marks },
      shots: [
        { x: 0.34, y: -0.3 },
        { x: 0.31, y: -0.39 },
      ],
    },
    // a stray hole on the middle face of the sheet stays a miss of this group
    {
      face: { id: z19.id, event },
      shots: [
        { x: 0.005, y: 0 },
        { x: 0.155, y: -0.15 },
      ],
    },
  ]

  it('keeps the ring values of every group, each scored on its own aim, marks or origin', () => {
    const scored = groups.map((g) => {
      const r = scoreGroupOnFace(z19, g.face, g, 0.00782, english.t)
      if ('error' in r) throw new Error(r.error)
      return [r.score.total, r.score.shots.map((s) => [s.value, s.innerTen, s.bull])]
    })
    expect(scored).toEqual([
      [
        18,
        [
          [10, true, 2],
          [8, false, 2],
        ],
      ],
      [
        17,
        [
          [10, false, 1],
          [7, false, 1],
        ],
      ],
      [
        9,
        [
          [9, false, 4],
          [0, false, 4],
        ],
      ],
      [
        10,
        [
          [10, true, 2],
          [0, false, 2],
        ],
      ],
    ])
  })
})
