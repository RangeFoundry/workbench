import { expect, it } from 'vitest'
import { parseChrono } from '../src/index.ts'
import { magnetoSpeedV3, magnetoSpeedXfr } from './fixtures.ts'
import { refusal } from './refusal.ts'

it('reads a V3 log into one string per series with shots, in ft/sec, not the statistics rows', () => {
  const r = parseChrono(magnetoSpeedV3)
  expect(r?.format).toBe('magnetospeed-csv')
  expect(r?.session.device).toEqual({ kind: 'magnetic', manufacturerName: 'MagnetoSpeed' })
  expect(r?.session.strings.map((s) => s.shots.map((shot) => shot.velocity))).toEqual([
    [
      { value: 853.44, raw: '2800 ft/sec' },
      { value: 856.488, raw: '2810 ft/sec' },
    ],
    [{ value: 851.916, raw: '2795 ft/sec' }],
  ])
  expect(r?.stringLabels).toEqual(['Series 1', 'Series 3'])
  expect(r?.velocityUnits).toEqual([{ unit: 'ft/s', source: 'file' }])
  expect(r?.warnings).toEqual([])
})

it('reads an XFR export, named by its Notes row', () => {
  const r = parseChrono(magnetoSpeedXfr)
  expect(r?.session.strings.map((s) => s.shots.map((shot) => shot.velocity.value))).toEqual([[850, 848]])
  expect(r?.stringLabels).toEqual(['Test load D'])
})

it('keeps a series whose Notes name starts with ----', () => {
  const r = parseChrono(magnetoSpeedXfr.replace('Notes,Test load D', 'Notes,---- Test load D ----'))
  expect(r?.stringLabels).toEqual(['---- Test load D ----'])
  expect(r?.session.strings.map((s) => s.shots.length)).toEqual([2])
})

it('reads the velocity of a shot row with an empty unit cell from the Speed column, in the unit the caller names', () => {
  const r = parseChrono(magnetoSpeedV3.replaceAll(', ft/sec', ','), { velocityUnit: 'ft/s' })
  expect(r?.session.strings[0]?.shots[0]?.velocity).toEqual({ value: 853.44, raw: '2800' })
  expect(r?.warnings).toEqual([{ code: 'missingUnitNamedByCaller', params: { unit: 'ft/s' } }])
})

it('names the row of a velocity that is not a number', () => {
  expect(refusal(() => parseChrono(magnetoSpeedXfr.replace('1,850,', '1,85x,')))).toEqual({
    code: 'velocityNotNumber',
    params: { cell: '85x', row: 5 },
  })
})

it('refuses a shot row with an empty velocity cell', () => {
  expect(refusal(() => parseChrono(magnetoSpeedV3.replace(' 1, 2, 2810,', ' 1, 2, ,')))).toEqual({
    code: 'velocityNotNumber',
    params: { cell: '', row: 8 },
  })
})

it('refuses text without a series row', () => {
  expect(refusal(() => parseChrono('Shot,Speed\n1,2800', {}, 'magnetospeed-csv'))).toEqual({
    code: 'notMagnetoSpeed',
    params: { names: ['Series', 'Shots:'] },
  })
})
