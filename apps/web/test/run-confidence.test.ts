import type { Powder } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import type { Confidence } from '../src/lib/confidence.ts'
import type { PowderDesign } from '../src/lib/powder-designs.ts'
import { capacityConfidenceOf, powderConfidenceOf, runConfidenceOf } from '../src/lib/run-confidence.ts'

const at = (c: Confidence['class']): Confidence => ({ class: c, notes: [] })

describe('the class of a run', () => {
  it('is the lowest of the values that drive its peak pressure, with the value it comes from', () => {
    const run = runConfidenceOf({
      capacity: at('high'),
      bulletLength: undefined,
      seating: at('medium'),
      powder: at('low'),
    })
    expect(run?.input).toBe('powder')
    expect(run?.confidence.class).toBe('low')
    expect(
      runConfidenceOf({
        capacity: at('high'),
        bulletLength: at('high'),
        seating: at('medium'),
        powder: at('high'),
      })?.input,
    ).toBe('seating')
  })

  it('takes a capacity estimated from the outline, or one with no capacity behind it, as low', () => {
    const none = { measured: false, typed: false, estimated: false, seated: {} }
    expect(capacityConfidenceOf({ ...none, estimated: true }).class).toBe('low')
    expect(capacityConfidenceOf(none).class).toBe('low')
    expect(capacityConfidenceOf({ ...none, measured: true }).class).toBe('high')
    // a measured capacity from a link or a shared record is someone else's measurement
    expect(capacityConfidenceOf({ ...none, measured: true, shared: true }).class).toBe('medium')
    // a volume approximated from a measured capacity, as below the case mouth, is computed: at most medium
    const water = { confidence: { class: 'high' as const, notes: [] } }
    expect(capacityConfidenceOf({ ...none, approximate: true, seated: { water } }).class).toBe('medium')
  })
})

describe('the class of a run powder', () => {
  // charges stored in g
  const fitted = {
    id: 'p',
    name: 'My powder',
    powder: {} as Powder,
    fit: { input: [{ charge: { value: 2.6 } }, { charge: { value: 2.9 } }] },
  } as unknown as PowderDesign
  const run = (charges: number[]) =>
    powderConfidenceOf({
      powder: undefined,
      design: fitted,
      linked: false,
      origin: undefined,
      fields: {},
      charges,
      maker: undefined,
    }).class

  it('is low at a charge outside the charges the powder was fitted on', () => {
    expect(run([0.0026, 0.0029])).toBe('medium')
    expect(run([0.0029, 0.003])).toBe('low')
    expect(run([0.0025])).toBe('low')
  })

  it('is no higher than the user value where a field no longer holds the record', () => {
    const powder = {
      manufacturer: 'maker',
      interior: {},
      provenance: {
        kind: 'published',
        sources: [{ title: 'Data sheet', publisher: 'Example Powders', origin: 'manufacturer' }],
      },
    } as unknown as Powder
    const of = (vivacity: number) =>
      powderConfidenceOf({
        powder,
        design: undefined,
        linked: false,
        origin: { vivacity: 1.2 },
        fields: { vivacity: { si: vivacity } },
        charges: [0.0026],
        maker: 'Example Powders',
      }).class
    expect(of(1.2)).toBe('high')
    expect(of(1.3)).toBe('medium')
  })

  it('is the user value for a record without a burn model', () => {
    const typed = powderConfidenceOf({
      powder: {
        provenance: { kind: 'published', sources: [{ title: 'Data sheet' }] },
      } as unknown as Powder,
      design: undefined,
      linked: false,
      origin: undefined,
      fields: { vivacity: { si: 1.2 } },
      charges: [0.0026],
      maker: undefined,
    })
    expect(typed.class).toBe('medium')
  })
})
