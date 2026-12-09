import { describe, expect, it } from 'vitest'
import { warningField } from '../src/lib/warning-field.ts'

describe('warningField', () => {
  it('points each note at the input it reads', () => {
    expect(
      [
        'limitExceeded',
        'chargeTooSmall',
        'loadRatioHigh',
        'solidFill',
        'gyrationRadiusWithoutTwist',
        'volumeNotMeasured',
        'caseFillVolume',
        'bulletLengthMissing',
        'startPressureBelowResistance',
        'startPressureHeldOnce',
        'resistanceNotApplied',
      ].map(warningField),
    ).toEqual([
      'charge',
      'charge',
      'charge',
      'charge',
      'twist',
      'volume',
      'volume',
      'bulletLength',
      'model',
      'model',
      'model',
    ])
  })

  it('leaves a note about the whole run without a field', () => {
    expect(['rangeIncomplete', 'noCartridge', 'noComparableLimit', 'toString', undefined].map(warningField)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ])
  })
})
