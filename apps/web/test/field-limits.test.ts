import { describe, expect, it } from 'vitest'
import { barrelLengthSpec } from '../src/components/seating-preview.tsx'
import { linguiOf } from '../src/i18n/lingui.ts'
import { english } from '../src/i18n/translate.ts'
import { fieldError } from '../src/lib/field-error.ts'
import type { FieldSpec } from '../src/lib/field-spec.ts'
import { interiorFields } from '../src/lib/interior-input.ts'
import { stepsError } from '../src/lib/seating-ladder.ts'
import { travelCause } from '../src/lib/travel-cause.ts'
import { presetUnits } from '../src/lib/units.ts'
import { validDefault } from '../src/lib/workbench-defaults.ts'

const [metric, us] = [presetUnits('metric-grams'), presetUnits('us')]
const en = linguiOf('en')
// the text in the field's unit and its SI value (K for a temperature)
const error = (spec: FieldSpec, text: string, si = Number(text), system = metric) =>
  fieldError(spec, { text, si }, system, en)
const temperature = interiorFields.find((s) => s.key === 'propellantTemperature') as FieldSpec

describe('the barrel length', () => {
  it('refuses 0 and a negative length and takes a positive one', () => {
    expect(error(barrelLengthSpec, '0')).toBeDefined()
    expect(error(barrelLengthSpec, '-1')).toBeDefined()
    expect(error(barrelLengthSpec, '610')).toBeUndefined()
  })
})

describe('the powder temperature', () => {
  it('takes -40 to 70 °C and refuses values outside', () => {
    // -40 °C as typed reaches SI a rounding error below 233.15 K
    expect(error(temperature, '-40', 233.14999999999998)).toBeUndefined()
    expect(error(temperature, '70', 343.15)).toBeUndefined()
    expect(error(temperature, '999', 1272.15)).toBeDefined()
    expect(error(temperature, '-41', 232.15)).toBeDefined()
  })

  it('takes -40 to 158 °F in US units', () => {
    expect(error(temperature, '-40', 233.15, us)).toBeUndefined()
    expect(error(temperature, '158', 343.15, us)).toBeUndefined()
    expect(error(temperature, '159', 343.705, us)).toBeDefined()
  })

  it('ignores a stored default outside the range', () => {
    expect(validDefault('propellantTemperature', 294.15)).toBe(true)
    expect(validDefault('propellantTemperature', 400)).toBe(false)
  })
})

describe('the count of ladder steps', () => {
  it('takes a whole number from 1 to 21, never clamped', () => {
    for (const ok of [1, 21, '5']) expect(stepsError(ok, false)).toBeUndefined()
    for (const bad of [0, 22, 500, '', 'abc']) expect(stepsError(bad, false)).toBeDefined()
  })

  it('takes 0 to 10 steps each side around the charge', () => {
    for (const ok of [0, 10]) expect(stepsError(ok, true)).toBeUndefined()
    expect(stepsError(11, true)).toBeDefined()
  })
})

describe('the bullet travel that follows the seated bullet', () => {
  it('names the barrel when it is shorter than the cartridge', () => {
    const text = travelCause({ travel: -0.0653, seated: -0.0653, barrel: 0.01 }, metric, english.t)
    expect(text).toContain('-65.30 mm')
    expect(text).toContain('(10 mm)')
  })

  it('says nothing for a typed travel or one of 0 or more', () => {
    expect(
      travelCause({ travel: -0.01, seated: 0.5, barrel: 0.6 }, metric, english.t),
    ).toBeUndefined()
    expect(
      travelCause({ travel: 0.5, seated: 0.5, barrel: 0.6 }, metric, english.t),
    ).toBeUndefined()
  })
})
