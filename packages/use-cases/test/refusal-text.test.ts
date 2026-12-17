import { describe, expect, it } from 'vitest'
import { chargeRefusalText, formatRefusal, interiorReasonText, refusalTemplates } from '../src/advisory-text.ts'

describe('formatRefusal', () => {
  it('formats a typed refusal with scalar params', () => {
    expect(formatRefusal({ code: 'powderWithoutBulkDensity', params: { powder: 'fp40' } })).toBe(
      'powder fp40 has no bulk density',
    )
    expect(formatRefusal({ code: 'rangeNotReached', params: { range: 500 } })).toBe('range 500 m not reached')
  })

  it('expands resistance gap lists and pressure basis maps', () => {
    expect(
      formatRefusal({
        code: 'boreResistanceNeedsValues',
        params: { missing: ['cartridgeRecord', 'bulletLength', 'other'] },
      }),
    ).toBe('the bore resistance of the powder needs a cartridge record, a bullet length, other')
    expect(
      formatRefusal({
        code: 'pressureBasesMixed',
        params: { rows: { piezo: 2, crusher: 1 } },
      }),
    ).toBe('pressure rows use more than one basis: 2 piezo, 1 crusher')
  })

  it('keeps an unprovided placeholder and returns undefined for an unknown code', () => {
    expect(formatRefusal({ code: 'powderWithoutBulkDensity', params: {} })).toBe('powder {powder} has no bulk density')
    expect(formatRefusal({ code: 'notAKnownRefusalCode', params: {} })).toBeUndefined()
    expect(formatRefusal({ code: 'toString', params: {} })).toBeUndefined()
  })

  it('exposes sentences for refusal codes and model refusal reasons', () => {
    expect(refusalTemplates['powderWithoutBulkDensity']).toBe('powder {powder} has no bulk density')
    expect(interiorReasonText.chamberVolume).toContain('The charge does not fit the chamber')
    expect(chargeRefusalText.aboveRange).toBe('The target is above the reachable range.')
  })
})
