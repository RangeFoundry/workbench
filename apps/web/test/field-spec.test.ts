import { describe, expect, it } from 'vitest'
import { linguiOf } from '../src/i18n/lingui.ts'
import { fieldError } from '../src/lib/field-error.ts'
import {
  close,
  type FieldSpec,
  fieldOf,
  fieldValueFromText,
  initialFields,
  rangeOf,
  siToStored,
  siValues,
  steppedValue,
  stepRange,
  storedToSi,
  switchFields,
  typedFieldValue,
} from '../src/lib/field-spec.ts'
import { kilogramsPerGrain, presetUnits } from '../src/lib/units.ts'

const en = linguiOf('en')

const metric = presetUnits('metric-grams')
const us = presetUnits('us')
const length: FieldSpec = {
  key: 'length',
  label: { id: 'test.length', message: 'Length' },
  quantity: 'length',
  min: 1,
  max: 100,
}
const charge: FieldSpec = {
  key: 'charge',
  label: { id: 'test.charge', message: 'Charge' },
  quantity: 'charge',
  initial: 2.5e-3,
}

describe('stored units', () => {
  it('converts mm, g, degrees and ratios of the designers to SI and back', () => {
    expect(storedToSi('length', 30)).toBeCloseTo(0.03, 15)
    expect(storedToSi('mass', 10)).toBeCloseTo(0.01, 15)
    expect(storedToSi('angle', 180)).toBeCloseTo(Math.PI, 15)
    expect(storedToSi('ratio', 0.5)).toBe(0.5)
    expect(siToStored('length', 0.03)).toBeCloseTo(30, 12)
    expect(siToStored('mass', 0.01)).toBeCloseTo(10, 12)
  })
})

describe('field values', () => {
  it('shows an SI value rounded in the system, and no text without a value', () => {
    expect(fieldOf(us, length, 0.0254)).toEqual({ text: '1', si: 0.0254 })
    expect(fieldOf(metric, length, undefined)).toEqual({ text: '', si: undefined })
  })

  it('takes values within a relative 1e-9 as the same, and nothing as different', () => {
    expect(close(1 + 0.5e-9, 1)).toBe(true)
    expect(close(1 + 2e-9, 1)).toBe(false)
    expect(close(1 - 2e-9, 1)).toBe(false)
    expect(close(1000 + 0.5e-6, 1000)).toBe(true)
    expect(close(0, 0)).toBe(true)
    expect(close(1e-20, 0)).toBe(false)
    expect(close(1, undefined)).toBe(false)
  })

  it('reads the bounds of a spec as the range of its text', () => {
    expect(rangeOf({ ...length, integer: true })).toEqual({ min: 1, max: 100, integer: true })
  })

  it('reads canonical text, no value for blank or non-finite text', () => {
    expect(fieldValueFromText('length', metric, '25.4').si).toBeCloseTo(0.0254, 15)
    expect(fieldValueFromText('length', metric, '  ')).toEqual({ text: '  ', si: undefined })
    expect(fieldValueFromText('length', metric, 'Infinity').si).toBeUndefined()
    expect(fieldValueFromText('length', metric, 'x').si).toBeUndefined()
  })

  it('reads typed text with either decimal mark, a twist and text that is no number', () => {
    expect(typedFieldValue('length', metric, '25,4')).toEqual({ text: '25.4', si: 0.0254 })
    expect(typedFieldValue('length', metric, ' 2 ')).toEqual({ text: '2', si: 0.002 })
    expect(typedFieldValue('length', metric, 'abc')).toEqual({ text: 'abc', si: undefined })
    expect(typedFieldValue('length', metric, '1,234')).toEqual({ text: '1,234', si: undefined })
    expect(typedFieldValue('length', metric, '1,234', { integer: true }).text).toBe('1234')
    expect(typedFieldValue('twist', us, '1 in 10,5').text).toBe('1 in 10.5')
    expect(typedFieldValue('twist', us, '1 in 10,5').si).toBeCloseTo(10.5 * 0.0254, 15)
    expect(typedFieldValue('twist', us, '1:x')).toEqual({ text: '1:x', si: undefined })
  })
})

describe('field sets', () => {
  it('starts each field from its initial value, empty without one', () => {
    expect(initialFields([length, charge], metric)).toEqual({
      length: { text: '', si: undefined },
      charge: { text: '2.5', si: 2.5e-3 },
    })
    const fields = initialFields([charge], us, () => 'shown')
    expect(fields).toEqual({ charge: { text: 'shown', si: 2.5e-3 } })
  })

  it('rewrites the texts of fields with a value in another system and keeps the others', () => {
    const fields = {
      charge: { text: '2.5', si: 2.5e-3 },
      length: { text: 'abc', si: undefined },
    }
    const switched = switchFields(fields, [length, charge], us)
    expect(switched.charge?.text).toBe(String(Number((2.5e-3 / kilogramsPerGrain).toPrecision(6))))
    expect(switched.charge?.si).toBe(2.5e-3)
    expect(switched.length).toEqual({ text: 'abc', si: undefined })
    expect(switchFields({}, [length], us)).toEqual({})
    expect(fields.charge.text).toBe('2.5')
  })

  it('maps each field to its SI value', () => {
    expect(siValues({ a: { text: '1', si: 0.001 }, b: { text: 'x', si: undefined } })).toEqual({
      a: 0.001,
      b: undefined,
    })
  })
})

describe('fieldError', () => {
  const at = (text: string, spec = length) => fieldValueFromText(spec.quantity, metric, text)
  const open: FieldSpec = {
    key: 'l',
    label: { id: 'test.length', message: 'Length' },
    quantity: 'length',
  }

  it('asks for a number in a required field only', () => {
    expect(fieldError(length, at(''), metric, en)).toBeUndefined()
    expect(fieldError(length, undefined, metric, en)).toBeUndefined()
    expect(fieldError(length, at('  '), metric, en)).toBeUndefined()
    expect(fieldError({ ...length, required: true }, at(' '), metric, en)).toBe(
      'Enter a number for Length.',
    )
    expect(fieldError({ ...length, required: true }, undefined, metric, en)).toBe(
      'Enter a number for Length.',
    )
  })

  it('names text that is no number, and both readings of an ambiguous one', () => {
    expect(fieldError(length, { text: 'abc', si: undefined }, metric, en)).toBe(
      'Enter a number for Length.',
    )
    expect(fieldError(open, { text: '1,234', si: undefined }, metric, en)).toBe(
      'Ambiguous: write 1.234 for a decimal or 1234 for a whole number.',
    )
  })

  it('holds the bounds inclusive and names them in the shown unit', () => {
    expect(fieldError(length, at('1'), metric, en)).toBeUndefined()
    expect(fieldError(length, at('100'), metric, en)).toBeUndefined()
    expect(fieldError(length, at('0.5'), metric, en)).toBe('Length must be at least 1 mm.')
    expect(fieldError(length, at('100.5'), metric, en)).toBe('Length must be at most 100 mm.')
    expect(fieldError(length, at('1e3'), metric, en)).toBe('Length must be at most 100 mm.')
    expect(fieldError({ ...open, max: 100 }, at('-5', open), metric, en)).toBeUndefined()
    expect(fieldError(open, at('1e6', open), metric, en)).toBeUndefined()
  })

  it('refuses 0 where the value must be greater than 0, and a fraction where it must be whole', () => {
    const positive: FieldSpec = {
      key: 'l',
      label: { id: 'test.length', message: 'Length' },
      quantity: 'length',
      positive: true,
    }
    expect(fieldError(positive, at('0', positive), metric, en)).toBe(
      'Length must be greater than 0 mm.',
    )
    expect(fieldError(positive, at('0.001', positive), metric, en)).toBeUndefined()
    expect(
      fieldError({ ...positive, positive: false }, at('0', positive), metric, en),
    ).toBeUndefined()
    const count: FieldSpec = {
      key: 'n',
      label: { id: 'test.shots', message: 'Shots' },
      quantity: 'ratio',
      integer: true,
    }
    expect(fieldError(count, at('2.5', count), metric, en)).toBe('Shots must be a whole number.')
    expect(fieldError(count, at('3', count), metric, en)).toBeUndefined()
    expect(fieldError({ ...count, integer: false }, at('2.5', count), metric, en)).toBeUndefined()
  })

  it('leaves the unit out of the message of a quantity without a symbol', () => {
    const ratio: FieldSpec = {
      key: 'r',
      label: { id: 'test.ratio', message: 'Ratio' },
      quantity: 'ratio',
      min: 0,
    }
    expect(fieldError(ratio, at('-1', ratio), metric, en)).toBe('Ratio must be at least 0.')
  })
})

describe('steppedValue', () => {
  it('steps by the given size, rounded to the unit step, and stops at the bounds', () => {
    expect(steppedValue(40, 0.1, 0.1, 1, {})).toBe(40.1)
    expect(steppedValue(40.2, 0.1, 0.1, -1, {})).toBe(40.1)
    // a ladder step of 0.02 g shown in grains
    expect(steppedValue(40, 0.308647, 0.1, 1, {})).toBe(40.3)
    expect(steppedValue(0.05, 0.1, 0.1, -1, { min: 0 })).toBeUndefined()
    expect(steppedValue(9.95, 0.1, 0.01, 1, { max: 10 })).toBeUndefined()
  })

  it('keeps the direction of the tap and moves at least one unit step', () => {
    expect(steppedValue(40, -0.5, 0.1, 1, {})).toBe(40.5)
    expect(steppedValue(40, -0.5, 0.1, -1, {})).toBe(39.5)
    expect(steppedValue(40, 0.05, 0.1, 1, {})).toBe(40.1)
    expect(steppedValue(40, 0, 0.1, -1, {})).toBe(39.9)
    expect(steppedValue(1.5, 0.3086, 0.01, 1, {})).toBe(1.81)
  })
})

describe('stepRange', () => {
  // a seating length between 70.5 and 72 mm, shown in inches
  const coal: FieldSpec = { ...seatingSpec(), siMin: 0.0705, siMax: 0.072, min: 0 }
  const inches = (si: number) => si / 0.0254

  it('keeps the stepper inside SI bounds in the shown unit, the narrower bound of each side', () => {
    const range = stepRange(coal, inches)
    expect(range.min).toBeCloseTo(2.775591, 6)
    expect(range.max).toBeCloseTo(2.834646, 6)
    expect(steppedValue(2.83, 0.001, 0.001, 1, range)).toBe(2.831)
    expect(steppedValue(2.834, 0.001, 0.001, 1, range)).toBeUndefined()
    expect(steppedValue(2.776, 0.001, 0.001, -1, range)).toBeUndefined()
    expect(stepRange({ ...coal, min: 2.8 }, inches).min).toBe(2.8)
  })

  it('takes the display bounds alone without SI bounds', () => {
    expect(stepRange(length, inches)).toEqual({ min: 1, max: 100, integer: undefined })
  })
})

function seatingSpec(): FieldSpec {
  return { key: 'coal', label: { id: 'test.length', message: 'Length' }, quantity: 'length' }
}
