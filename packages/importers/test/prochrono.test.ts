import { expect, it } from 'vitest'
import { parseChrono } from '../src/index.ts'
import { proChrono } from './fixtures.ts'
import { refusal } from './refusal.ts'

it('reads one string per run from shot 1, in the unit the caller names', () => {
  const r = parseChrono(proChrono, { velocityUnit: 'ft/s' })
  expect(r?.format).toBe('prochrono-csv')
  expect(r?.session.device).toEqual({ kind: 'optical', manufacturerName: 'Competition Electronics' })
  expect(r?.session.date).toBe('2026-03-05')
  expect(r?.session.strings.map((s) => s.shots.map((shot) => shot.velocity))).toEqual([
    [
      { value: 853.44, raw: '2800' },
      { value: 856.488, raw: '2810' },
    ],
    [{ value: 851.916, raw: '2795' }],
  ])
  expect(r?.stringLabels).toEqual(['Load A', 'Load B'])
  expect(r?.velocityUnits).toEqual([{ unit: 'ft/s', source: 'caller' }])
  expect(r?.warnings).toEqual([{ code: 'missingUnitNamedByCaller', params: { unit: 'ft/s' } }])
})

it('refuses an export without a unit from the caller', () => {
  expect(refusal(() => parseChrono(proChrono))).toEqual({ code: 'missingUnit', params: {} })
})

it('leaves a date that is not year-first to the user', () => {
  const r = parseChrono(proChrono.replaceAll('2026-03-05', '03/05/2026'), { velocityUnit: 'ft/s' })
  expect(r?.session.date).toBeUndefined()
  expect(r?.missingPaths).toContain('date')
})

it('refuses text without a Shot List header row', () => {
  expect(refusal(() => parseChrono('Shot,Speed\n1,2800', {}, 'prochrono-csv'))).toEqual({
    code: 'notProChrono',
    params: { header: 'Shot List' },
  })
})
