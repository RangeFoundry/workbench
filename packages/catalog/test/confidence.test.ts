import type { Provenance } from '@rangefoundry/schema'
import { expect, it } from 'vitest'
import { checkConfidence } from '../src/confidence.ts'

const provenance = (sources: Provenance['sources']): Provenance => ({ kind: 'published', sources })

it('refuses a value whose class no source supports', () => {
  const record = {
    id: 'x',
    mass: { value: 10 },
    length: { value: 30 },
    provenance: provenance([{ title: 'Maker sheet', origin: 'manufacturer', fields: ['mass'] }]),
  }
  expect(checkConfidence(record)).toEqual([
    'value length has no source to derive its confidence class from',
  ])
  const unsourced: { mass: { value: number }; provenance?: Provenance } = { mass: { value: 10 } }
  expect(checkConfidence(unsourced)).toEqual([
    'value mass has no source to derive its confidence class from',
  ])
})

const lowering = (origin: 'manufacturer' | 'community') => ({
  mass: { value: 10 },
  provenance: provenance([
    { title: 'S', publisher: 'Maker Co.', origin, lowered: { class: 'medium', reason: 'x' } },
  ]),
})

it('refuses a lowering that lowers nothing', () => {
  expect(checkConfidence(lowering('manufacturer'), 'Maker')).toEqual([])
  expect(checkConfidence(lowering('manufacturer'), 'Other Maker')).toEqual([
    'source "S" lowers to medium, which is not below its class',
  ])
  expect(checkConfidence(lowering('community'), 'Maker')).toEqual([
    'source "S" lowers to medium, which is not below its class',
  ])
})
