import { setupI18n } from '@lingui/core'
import type { Bullet } from '@rangefoundry/schema'
import { bulletProfile } from '@rangefoundry/svg-drawings/bullet'
import { expect, it } from 'vitest'
import { linguiOf } from '../src/i18n/lingui.ts'
import {
  compareGroups,
  differenceMarks,
  differenceToFirst,
  rowDiffers,
  sharedScale,
  turnPrefixOf,
} from '../src/lib/bullet-compare.ts'
import {
  compareFrom,
  compareHref,
  maxComparedBullets,
  parseCompareIds,
} from '../src/lib/compare-ids.ts'
import { presetUnits } from '../src/lib/units.ts'
import { type LinguiWording, sayLingui } from '../src/lib/wording.ts'
import { defined } from './defined.ts'

/** A wording in English, or in the language of `t` where it has no Lingui id. */
const say = (w: LinguiWording) => sayLingui(linguiOf('en'), w)

it('parses ids: trimmed, deduplicated, at most four, only record id characters', () => {
  expect(parseCompareIds('a-1, b-2,,a-1')).toEqual({ status: 'ok', ids: ['a-1', 'b-2'] })
  expect(parseCompareIds(['a', 'b'])).toEqual({ status: 'ok', ids: ['a'] })
  expect(parseCompareIds(undefined)).toEqual({ status: 'empty' })
  expect(parseCompareIds(' , ')).toEqual({ status: 'empty' })
  expect(parseCompareIds('a,b,c,d,e')).toEqual({ status: 'tooMany', count: 5 })
  expect(parseCompareIds('a,../x,B C')).toEqual({ status: 'invalid', ids: ['../x', 'B C'] })
  expect(parseCompareIds('a--b,a-')).toEqual({ status: 'invalid', ids: ['a--b', 'a-'] })
  expect(parseCompareIds('x'.repeat(90))).toEqual({ status: 'ok', ids: ['x'.repeat(90)] })
  expect(parseCompareIds('x'.repeat(101))).toMatchObject({ status: 'invalid' })
  expect(maxComparedBullets).toBe(4)
})

it("links a bullet record's Compare to the list searched by its caliber with the bullet ticked", () => {
  expect(compareFrom('alpha-30425', 7.823)).toBe('/bullets?q=.308&pick=alpha-30425')
  expect(compareFrom('alpha-30425')).toBe('/bullets?pick=alpha-30425')
})

it('writes the compare link with the ids in order', () => {
  expect(compareHref(['b', 'a'])).toBe('/bullets/compare?ids=b,a')
})

it('marks the largest and smallest shown value of a row', () => {
  expect(differenceMarks(['0.5', '0.25', '0.4'])).toEqual(['max', 'min', undefined])
  expect(differenceMarks(['.308', undefined, '.224'])).toEqual(['max', undefined, 'min'])
  // ties share the mark
  expect(differenceMarks(['2', '1', '2'])).toEqual(['max', 'min', 'max'])
  expect(differenceMarks(['1 turn in 10.0', '1 turn in 8.0'])).toEqual(['max', 'min'])
})

it('marks nothing where fewer than two values are shown or all are the same', () => {
  expect(differenceMarks(['1', undefined])).toEqual([undefined, undefined])
  // compared as shown: 0.5004 and 0.5 both show as 0.500
  expect(differenceMarks(['0.500', '0.500'])).toEqual([undefined, undefined])
  expect(differenceMarks([undefined, undefined])).toEqual([undefined, undefined])
})

const record = (over: Partial<Bullet>): Bullet =>
  ({
    id: 'x',
    manufacturer: 'example',
    name: 'Name',
    diameter: { value: 7.823 },
    mass: { value: 10.886 },
    provenance: { kind: 'published', sources: [] },
    ...over,
  }) as Bullet

it('merges the data tables: the key values first, then the record groups, values in the preset, a missing one undefined', () => {
  const a = record({
    length: { value: 31.5 },
    recommendedTwist: { value: 254 },
    ballisticCoefficients: [
      { dragModel: 'G7', value: 0.26 },
      { dragModel: 'G1', value: 0.507 },
    ],
  } as Partial<Bullet>)
  const b = record({ id: 'y', noseLength: { value: 15 } } as Partial<Bullet>)
  const us = compareGroups([a, b], presetUnits('us'))
  // Size and the coefficients give up every row to Key values, Computed its sectional density
  expect(us.map((g) => say(g.title))).toEqual(['Key values', 'Shape', 'Twist', 'Computed'])
  expect(defined(us[0]).rows.map((r) => say(r.label))).toEqual([
    'Mass',
    'Diameter',
    'Length',
    'BC G1',
    'BC G7',
    'Sectional density',
  ])
  const row = (title: string, label: string) =>
    us.find((g) => say(g.title) === title)?.rows.find((r) => say(r.label) === label)
  expect(row('Key values', 'Diameter')).toEqual({
    label: { id: 'recordFields.diameter', message: 'Diameter' },
    symbol: 'd',
    unit: 'in',
    values: ['.3080', '.3080'],
  })
  expect(row('Key values', 'Mass')?.values).toEqual(['168.0', '168.0'])
  expect(row('Key values', 'Length')?.values).toEqual(['1.2402', undefined])
  expect(row('Shape', 'Nose length')?.values).toEqual([undefined, '.5906'])
  expect(row('Twist', 'Recommended twist')?.values).toEqual(['1 turn in 10.0', undefined])
  expect(row('Key values', 'BC G7')?.values).toEqual(['0.260', undefined])
  expect(row('Key values', 'BC G1')?.values).toEqual(['0.507', undefined])
  const metric = compareGroups([a], presetUnits('metric-grams'))
  expect(defined(metric[0]).rows.map((r) => [say(r.label), r.values[0], r.unit])).toEqual([
    ['Mass', '10.89', 'g'],
    ['Diameter', '7.82', 'mm'],
    ['Length', '31.50', 'mm'],
    ['BC G1', '0.507', 'lb/in²'],
    ['BC G7', '0.260', 'lb/in²'],
    ['Sectional density', '177.9', 'kg/m²'],
  ])
})

it('keeps a repeated label once per repeat', () => {
  const b = record({
    ballisticCoefficients: [
      { dragModel: 'G1', value: 0.507 },
      { dragModel: 'G1', value: 0.49 },
    ],
  } as Partial<Bullet>)
  // the first G1 is a key value, the second stays with the coefficients
  const groups = compareGroups([b], presetUnits('us'))
  expect(groups.at(-1)?.rows.map((r) => r.values[0])).toEqual(['0.490'])
  expect(groups[0]?.rows.filter((r) => say(r.label) === 'BC G1').map((r) => r.values[0])).toEqual([
    '0.507',
  ])
})

it("takes each bullet's first G1 into the key values with its band: one band, one row", () => {
  const banded = record({
    ballisticCoefficients: [
      { dragModel: 'G1', value: 0.5, minVelocity: { value: 600 } },
      { dragModel: 'G1', value: 0.48, minVelocity: { value: 500 } },
    ],
  } as Partial<Bullet>)
  const single = record({
    id: 'y',
    ballisticCoefficients: [{ dragModel: 'G1', value: 0.45 }],
  } as Partial<Bullet>)
  const twin = record({
    id: 'z',
    ballisticCoefficients: [{ dragModel: 'G1', value: 0.47, minVelocity: { value: 500 } }],
  } as Partial<Bullet>)
  const groups = compareGroups([banded, single, twin], presetUnits('metric-grams'))
  const g1 = groups[0]?.rows.filter((r) => say(r.label) === 'BC G1')
  // a band compares only with the same band: the banded and the unbanded first G1 are two rows
  expect(g1?.map((r) => [r.from, r.values])).toEqual([
    ['600 m/s', ['0.500', undefined, undefined]],
    [undefined, [undefined, '0.450', undefined]],
    ['500 m/s', ['0.480', undefined, '0.470']],
  ])
  // the 500 m/s band moved whole: no row of it is left with n/a for the third bullet
  expect(groups.some((g) => say(g.title) === 'Ballistic coefficients')).toBe(false)
})

it('gives each value after the first its difference to the first, as shown', () => {
  expect(differenceToFirst(['168.0', '150.0', '175.5'])).toEqual([undefined, '−18.0', '+7.5'])
  expect(differenceToFirst(['.3080', '.3080'])).toEqual([undefined, '±0.0000'])
  expect(differenceToFirst(['0,455', '0,392'])).toEqual([undefined, '−0,063'])
  expect(differenceToFirst(['1 turn in 10.0', '1 turn in 12.0'])).toEqual([undefined, '+2.0'])
  // nothing for an absent or a word value, or where the first has none
  expect(differenceToFirst(['tangent', 'secant'])).toEqual([undefined, undefined])
  expect(differenceToFirst(['1.2', undefined])).toEqual([undefined, undefined])
  expect(differenceToFirst([undefined, '1.2'])).toEqual([undefined, undefined])
  // no text, or more than one mark, is no number
  expect(differenceToFirst(['1.2', ''])).toEqual([undefined, undefined])
  expect(differenceToFirst(['1,234.5', '1.2'])).toEqual([undefined, undefined])
})

it('finds a row differing where its shown values are not all the same', () => {
  expect(rowDiffers(['0.500', '0.500'])).toBe(false)
  expect(rowDiffers(['0.500', '0.501'])).toBe(true)
  expect(rowDiffers(['tangent', undefined])).toBe(true)
  expect(rowDiffers([undefined, undefined])).toBe(false)
})

it('lays every drawing out at one text size and one frame width, so one scale', () => {
  const profile = (diameter: number, length: number) => {
    const p = bulletProfile({ diameter, length }, () => true)
    if ('reason' in p) throw new Error(p.reason)
    return p
  }
  const [short, long] = [profile(5.69, 18), profile(8.59, 45)]
  const { models, tallest } = sharedScale([short, long])
  expect(defined(models[0]).em).toBe(defined(models[1]).em)
  expect(defined(models[0]).frame[2]).toBe(defined(models[1]).frame[2])
  expect(tallest).toBe(Math.max(defined(models[0]).frame[3], defined(models[1]).frame[3]))
  expect(defined(models[1]).frame[3]).toBeGreaterThan(defined(models[0]).frame[3])
})

it('raises the shared text size until the tallest drawing fits its height with 11 px text', () => {
  const profile = (diameter: number, length: number) => {
    const p = bulletProfile({ diameter, length }, () => true)
    if ('reason' in p) throw new Error(p.reason)
    return p
  }
  const ps = [profile(7.82, 31), profile(12.95, 75)]
  const { models, tallest } = sharedScale(ps, 320)
  expect(defined(models[0]).em).toBeGreaterThan(1.8)
  expect((defined(models[0]).em * 320) / tallest).toBeGreaterThanOrEqual(11)
  // a short pair needs no raise
  const short = sharedScale([profile(7.82, 31)], 320)
  expect((defined(short.models[0]).em * 320) / short.tallest).toBeGreaterThanOrEqual(11)
})

it('shows the values and the marks of a row in the language of the translator', () => {
  const german = setupI18n({
    locale: 'de',
    messages: {
      de: {
        'recordFields.twist': 'Drall',
        'recordFields.recommendedTwist': 'Empfohlener Drall',
        'recordFields.turnIn': ['1 Umdrehung auf ', ['length']],
      },
    },
  })
  const a = record({ recommendedTwist: { value: 254 } } as Partial<Bullet>)
  const b = record({ id: 'y', recommendedTwist: { value: 203.2 } } as Partial<Bullet>)
  const twist = defined(
    compareGroups([a, b], presetUnits('us'), german)
      .find((g) => sayLingui(german, g.title) === 'Drall')
      ?.rows.find((r) => sayLingui(german, r.label) === 'Empfohlener Drall'),
  )
  expect(twist.values).toEqual(['1 Umdrehung auf 10.0', '1 Umdrehung auf 8.0'])
  expect(differenceMarks(twist.values, turnPrefixOf(german))).toEqual(['max', 'min'])
  // a decimal comma reads as a point
  expect(differenceMarks(['0,5', '0,25'])).toEqual(['max', 'min'])
})
