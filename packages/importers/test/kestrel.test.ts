import { expect, it } from 'vitest'
import { parseKestrelLog } from '../src/index.ts'
import { kestrelMetric } from './fixtures.ts'
import { refusal } from './refusal.ts'

it('reads a metric log into readings in stored units and their mean', () => {
  const r = parseKestrelLog(kestrelMetric)
  expect(r.device).toEqual({ manufacturerName: 'Kestrel', model: '5500L', serial: '0000001', firmware: '1.31' })
  expect(r.date).toBe('2026-04-22')
  expect(r.readings[0]).toEqual({
    time: '2026-04-22 16:23:00',
    conditions: {
      airTemperature: { value: 18.8, raw: '18.8 Celsius' },
      relativeHumidity: { value: 46.3, raw: '46.3 %' },
      stationPressure: { value: 0.8498, raw: '849.8 mb' },
      windSpeed: { value: 0, raw: '0 m/s' },
    },
  })
  expect(r.conditions).toEqual({
    airTemperature: { value: 19 },
    stationPressure: { value: 0.8497 },
    relativeHumidity: { value: 46 },
    windSpeed: { value: 1 },
  })
  expect(r.warnings).toEqual([])
})

it('converts Fahrenheit, inHg and mph', () => {
  const imperial = [
    'Time,Temp,Rel. Hum.,Station P.,Wind Speed',
    'yyyy-MM-dd hh:mm:ss,Fahrenheit,%,inHg,mph',
    '2026-04-22 16:23:00,68,50,29.92,10',
  ].join('\n')
  expect(parseKestrelLog(imperial).conditions).toEqual({
    airTemperature: { value: 20 },
    stationPressure: { value: 1.013208 },
    relativeHumidity: { value: 50 },
    windSpeed: { value: 4.4704 },
  })
})

it('skips a column in a unit it does not know, with a warning', () => {
  const r = parseKestrelLog(kestrelMetric.replace('mb,m/s', 'mb,B'))
  expect(r.conditions.windSpeed).toBeUndefined()
  expect(r.warnings).toEqual([{ code: 'weatherUnitUnknown', params: { column: 'Wind Speed', unit: 'B' } }])
})

it('takes inherited object names neither as a column nor as a unit', () => {
  const r = parseKestrelLog(
    kestrelMetric.replace('Wind Speed', 'constructor').replace('Meters,mb,', 'Meters,constructor,'),
  )
  expect(r.conditions.stationPressure).toBeUndefined()
  expect(r.conditions.windSpeed).toBeUndefined()
  expect(r.warnings).toEqual([{ code: 'weatherUnitUnknown', params: { column: 'Station P.', unit: 'constructor' } }])
})

it('refuses text without a Time header row', () => {
  expect(refusal(() => parseKestrelLog('Shot,Speed\n1,2800'))).toEqual({ code: 'notKestrel', params: {} })
})
