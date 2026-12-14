import { expect, it } from 'vitest'
import { parseChrono } from '../src/index.ts'
import { shotMarker } from './fixtures.ts'
import { refusal } from './refusal.ts'

it('reads one string per string, a sighter excluded, the mean temperature as the air temperature', () => {
  const r = parseChrono(shotMarker)
  expect(r?.format).toBe('shotmarker-csv')
  expect(r?.session.device).toEqual({ kind: 'other', manufacturerName: 'ShotMarker' })
  expect(r?.session.strings).toEqual([
    {
      shots: [
        { velocity: { value: 868.68, raw: '2850 fps' }, excluded: 'sighter' },
        { velocity: { value: 853.44, raw: '2800 fps' } },
        { velocity: { value: 856.488, raw: '2810 fps' } },
      ],
      conditions: { airTemperature: { value: 29 } },
    },
    { shots: [{ velocity: { value: 851.916, raw: '2795 fps' } }], conditions: { airTemperature: { value: 20 } } },
  ])
  expect(r?.stringLabels).toEqual(['Test string A', 'Test string B'])
  expect(r?.session.date).toBeUndefined()
  expect(r?.warnings).toEqual([{ code: 'severalDays', params: { dates: ['2026-09-12', '2026-09-13'] } }])
})

it('keeps the strings of the date option', () => {
  const r = parseChrono(shotMarker, { date: '2026-09-13' })
  expect(r?.session.date).toBe('2026-09-13')
  expect(r?.stringLabels).toEqual(['Test string B'])
  expect(r?.warnings).toEqual([])
})

it('reads the strings of the date option only, so another day cannot refuse the file', () => {
  const r = parseChrono(shotMarker.replace(',2810,', ',bad,'), { date: '2026-09-13' })
  expect(r?.session.strings[0]?.shots).toEqual([{ velocity: { value: 851.916, raw: '2795 fps' } }])
})

it('reads a temperature column in F as degrees Celsius', () => {
  const r = parseChrono(shotMarker.replaceAll('temp C', 'temp (F)').replace(',X,20,', ',X,68,'), { date: '2026-09-13' })
  expect(r?.session.strings[0]?.conditions).toEqual({ airTemperature: { value: 20 } })
})

it('skips a shot without a velocity with a warning naming its row', () => {
  const r = parseChrono(shotMarker.replace(',2810,', ',,'), { date: '2026-09-12' })
  expect(r?.session.strings[0]?.shots).toHaveLength(2)
  expect(r?.warnings).toEqual([{ code: 'noVelocity', params: { row: 8 } }])
  expect(parseChrono(shotMarker.replace(',2810,', ',,'), { date: '2026-09-13' })?.warnings).toEqual([])
})

it('warns of each shot row of a string without any velocity', () => {
  const r = parseChrono(shotMarker.replace(',2795,', ',,'))
  expect(r?.stringLabels).toEqual(['Test string A'])
  expect(r?.warnings).toEqual([{ code: 'noVelocity', params: { row: 12 } }])
})

it('refuses a date option no string has', () => {
  expect(refusal(() => parseChrono(shotMarker, { date: '2026-09-14' }))).toEqual({
    code: 'noStringOnDate',
    params: { date: '2026-09-14', dates: ['2026-09-12', '2026-09-13'] },
  })
})

it('refuses text without a column header row', () => {
  expect(refusal(() => parseChrono('Shot,Speed\n1,2800', {}, 'shotmarker-csv'))).toEqual({
    code: 'notShotMarker',
    params: {},
  })
})
