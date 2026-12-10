import type { SessionSnapshot, UserRecord } from '@rangefoundry/schema'
import { expect, it } from 'vitest'
import { setShownLanguage } from '../src/i18n/shown.ts'
import {
  conditionsText,
  mergeSessionRefs,
  parseVelocity,
  parseWeather,
  typedRounds,
  withStoredSessions,
} from '../src/lib/range-entry.ts'
import { presetUnits, withUnit } from '../src/lib/units.ts'

it('reads typed rounds as the round count adds them, in the decimal mark shown', () => {
  setShownLanguage('de')
  try {
    expect(typedRounds('2,0')).toBe(2)
    expect(typedRounds(' 12 ')).toBe(12)
  } finally {
    setShownLanguage('en')
  }
  expect(typedRounds('3')).toBe(3)
  for (const text of ['', '0', '1.5', '-2', 'abc', '1,000']) expect(typedRounds(text)).toBe(undefined)
})

it('reads a velocity in the unit shown and refuses what is not one', () => {
  const fps = (x: number) => x * 0.3048
  expect(parseVelocity('2800', fps)).toEqual({ velocity: 2800 * 0.3048 })
  expect(parseVelocity(' 850,5 ', (x) => x)).toEqual({ velocity: 850.5 })
  for (const bad of ['', ' ', '0', '-3', 'abc', '1e999']) expect(parseVelocity(bad, (x) => x)).toHaveProperty('error')
  expect(parseVelocity('12000', fps)).toHaveProperty('error')
})

it('saves a load with the sessions the stored copy gained and not those removed here', () => {
  const rec = (sessions: string[] | undefined) =>
    ({
      kind: 'load',
      id: 'l',
      name: 'L',
      saved: '',
      data: { origin: 'user', sessions },
    }) as UserRecord
  const merged = withStoredSessions(rec(['a']), rec(['a', 'b']), ['a'])
  expect(merged.kind === 'load' && merged.data.sessions).toEqual(['a', 'b'])
  // the snapshot of the added session comes with it, a snapshot of a known session does not
  const withSnapshots = (r: UserRecord, snapshots: SessionSnapshot[]) =>
    r.kind === 'load' ? ({ ...r, data: { ...r.data, snapshots } } as UserRecord) : r
  const both = withStoredSessions(
    withSnapshots(rec(['a']), [{ session: 'a', powderLot: 'own' }]),
    withSnapshots(rec(['a', 'b']), [
      { session: 'a', powderLot: 'stored' },
      { session: 'b', powderLot: 'range' },
    ]),
    ['a'],
  )
  expect(both.kind === 'load' && both.data.snapshots).toEqual([
    { session: 'a', powderLot: 'own' },
    { session: 'b', powderLot: 'range' },
  ])
  const same = rec(['b'])
  expect(withStoredSessions(same, rec(['a', 'b']), ['a', 'b'])).toBe(same)
  expect(withStoredSessions(same, undefined, [])).toBe(same)
  const bullet = { kind: 'bullet' } as UserRecord
  expect(withStoredSessions(bullet, rec(['x']), [])).toBe(bullet)
})

it('keeps the sessions another tab added and the removal made here', () => {
  expect(mergeSessionRefs(['a', 'b'], ['a'], ['a'])).toEqual(['a', 'b'])
  // removed here after opening: not brought back
  expect(mergeSessionRefs(['a', 'b'], ['a', 'b'], ['b'])).toEqual(['b'])
  expect(mergeSessionRefs(['a'], ['a'], ['a', 'c'])).toEqual(['a', 'c'])
  expect(mergeSessionRefs([], [], [])).toEqual([])
})

const units = presetUnits('us')

it('reads the weather typed in the units shown and writes it in the stored ones', () => {
  const typed = parseWeather({ temperature: '50', pressure: '29,92', wind: '10' }, units)
  if ('error' in typed) throw new Error(typed.error)
  expect(typed.conditions.airTemperature?.value).toBeCloseTo(10, 6)
  expect(typed.conditions.stationPressure?.value).toBeCloseTo(1.01325, 3)
  expect(typed.conditions.windSpeed?.value).toBeCloseTo(4.4704, 6)
  expect(parseWeather({ temperature: '', pressure: ' ', wind: '' }, units)).toEqual({
    conditions: {},
  })
  expect(parseWeather({ temperature: 'x', pressure: '', wind: '' }, units)).toEqual({
    error: 'Enter the temperature as a number.',
  })
  // a text that could be read two ways says so, not "as a number"
  expect(parseWeather({ temperature: '', pressure: '1,013', wind: '' }, units)).toEqual({
    error: 'Ambiguous: write 1.013 for a decimal or 1013 for a whole number.',
  })
  expect(parseWeather({ temperature: '', pressure: '0', wind: '' }, units)).toHaveProperty('error')
  expect(parseWeather({ temperature: '', pressure: '', wind: '-1' }, units)).toHaveProperty('error')
})

it('writes the weather of a string as one line in the units shown', () => {
  expect(conditionsText(undefined, units)).toBe('')
  expect(conditionsText({ airTemperature: { value: 10 }, windSpeed: { value: 4.4704 } }, units)).toBe(
    `air ${withUnit('temperature', units, 283.15)}, wind ${withUnit('windSpeed', units, 4.4704)}`,
  )
})
