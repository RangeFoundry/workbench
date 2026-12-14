// Kestrel LiNK data logs: a `Device Information:` block, a column name row, a unit row, then one row per reading.
import type { QuantityValue } from '@rangefoundry/schema'
import { conversions } from '@rangefoundry/units'
import { refuseWeather, type WeatherDiagnostic } from './diagnostics.ts'
import { parseNumber, splitDelimited, splitLines, yearFirstDate } from './text.ts'
import { roundToMillionths } from './units.ts'

/** Weather of a reading or a log, each value in its stored unit: degrees Celsius, bar, percent and m/s. */
export interface WeatherConditions {
  airTemperature?: QuantityValue
  stationPressure?: QuantityValue
  relativeHumidity?: QuantityValue
  windSpeed?: QuantityValue
}

/** A Kestrel data log: the meter, the readings and their mean. */
export interface KestrelLog {
  device: { manufacturerName: 'Kestrel'; model?: string; serial?: string; firmware?: string }
  /** `YYYY-MM-DD`, when every reading has the same year-first date. */
  date?: string
  /** The readings in file order; `time` as written. */
  readings: { time: string; conditions: WeatherConditions }[]
  /**
   * The mean of each value over the readings: `airTemperature`, `stationPressure` and
   * `relativeHumidity` fit a session's conditions, `airTemperature`, `stationPressure` and `windSpeed`
   * a string's.
   */
  conditions: WeatherConditions
  warnings: WeatherDiagnostic[]
}

type Quantity = keyof WeatherConditions

// lower case, dots removed: the LiNK names (`Temp`, `Rel. Hum.`, `Station P.`, `Wind Speed`) and their spelled-out forms
const columnNames: Record<string, Quantity> = {
  temp: 'airTemperature',
  temperature: 'airTemperature',
  'rel hum': 'relativeHumidity',
  'relative humidity': 'relativeHumidity',
  'station p': 'stationPressure',
  'station pressure': 'stationPressure',
  'wind speed': 'windSpeed',
}

const toBar = (pascal: number) => pascal / conversions.bar.factor
const toMps = (factor: number) => (x: number) => x * factor

// keys lower case; a value in the unit to the stored one
const unitConversions: Record<Quantity, Record<string, (x: number) => number>> = {
  airTemperature: {
    celsius: (x) => x,
    '°c': (x) => x,
    c: (x) => x,
    fahrenheit: (x) => ((x - 32) * 5) / 9,
    '°f': (x) => ((x - 32) * 5) / 9,
    f: (x) => ((x - 32) * 5) / 9,
  },
  stationPressure: {
    mb: (x) => toBar(x * 100),
    mbar: (x) => toBar(x * 100),
    hpa: (x) => toBar(x * 100),
    kpa: (x) => toBar(x * 1000),
    inhg: (x) => toBar(x * conversions.inHg.factor),
    psi: (x) => toBar(x * conversions.psi.factor),
  },
  relativeHumidity: { '%': (x) => x },
  windSpeed: {
    'm/s': (x) => x,
    'km/h': toMps(1 / 3.6),
    mph: toMps(conversions.mph.factor),
    kt: toMps(1852 / 3600),
    knots: toMps(1852 / 3600),
    'ft/min': toMps(conversions.ft.factor / 60),
    fpm: toMps(conversions.ft.factor / 60),
  },
}

/** The header row: its first cell `Time`, a weather column among the others. */
const isHeaderRow = (cells: string[]) =>
  cells[0]?.toLowerCase() === 'time' && cells.some((c) => columnOf(c) !== undefined)

const columnOf = (name: string): Quantity | undefined => {
  const key = name.toLowerCase().replaceAll('.', '').trim()
  return Object.hasOwn(columnNames, key) ? columnNames[key] : undefined
}

/** The value of `label` in the `Device Information:` block (`Model:,5500L`), when not empty. */
const deviceValue = (rows: string[][], label: string) =>
  rows.find((cells) => cells[0] === `${label}:`)?.[1] || undefined

/** The columns read, each with its quantity, unit text and conversion; one with an unknown unit is skipped with a warning. */
function readColumns(header: string[], units: string[], warnings: WeatherDiagnostic[]) {
  return header.flatMap((name, index) => {
    const quantity = columnOf(name)
    if (!quantity) return []
    const unit = units[index] ?? ''
    const known = unitConversions[quantity]
    const convert = Object.hasOwn(known, unit.toLowerCase()) ? known[unit.toLowerCase()] : undefined
    if (!convert) {
      warnings.push({ code: 'weatherUnitUnknown', params: { column: name, unit } })
      return []
    }
    return [{ name, index, quantity, unit, convert }]
  })
}

/** The mean of each quantity over the readings that have it. */
function meanConditions(readings: KestrelLog['readings']): WeatherConditions {
  const mean: WeatherConditions = {}
  for (const quantity of ['airTemperature', 'stationPressure', 'relativeHumidity', 'windSpeed'] as const) {
    const values = readings.flatMap((r) => r.conditions[quantity]?.value ?? [])
    if (values.length > 0) {
      mean[quantity] = { value: roundToMillionths(values.reduce((a, b) => a + b, 0) / values.length) }
    }
  }
  return mean
}

/**
 * Parses a Kestrel LiNK data log (CSV) into its readings in stored units and their mean. The row
 * below the column names names each unit; a column with a unit it does not know is skipped with a
 * warning, a cell that is not a number too. The date is read only when year-first.
 */
export function parseKestrelLog(text: string): KestrelLog {
  const rows = splitLines(text).map((l) => splitDelimited(l))
  const h = rows.findIndex(isHeaderRow)
  const header = rows[h]
  if (!header) refuseWeather('notKestrel')
  const warnings: WeatherDiagnostic[] = []
  const columns = readColumns(header, rows[h + 1] ?? [], warnings)
  const readings: KestrelLog['readings'] = []
  rows.slice(h + 2).forEach((cells, i) => {
    const conditions: WeatherConditions = {}
    for (const c of columns) {
      const cell = cells[c.index] ?? ''
      if (cell === '') continue
      const n = parseNumber(cell)
      if (Number.isNaN(n))
        warnings.push({ code: 'weatherValueNotNumber', params: { row: h + 3 + i, column: c.name, cell } })
      else conditions[c.quantity] = { value: roundToMillionths(c.convert(n)), raw: `${cell} ${c.unit}` }
    }
    if (Object.keys(conditions).length > 0) readings.push({ time: cells[0] ?? '', conditions })
  })
  if (readings.length === 0) refuseWeather('noReadings')
  const dates = new Set(readings.map((r) => yearFirstDate(r.time.split(' ')[0] ?? '')))
  const [date] = dates
  const model = deviceValue(rows.slice(0, h), 'Model')
  const serial = deviceValue(rows.slice(0, h), 'Serial')
  const firmware = deviceValue(rows.slice(0, h), 'Firmware')
  return {
    device: {
      manufacturerName: 'Kestrel',
      ...(model ? { model } : {}),
      ...(serial ? { serial } : {}),
      ...(firmware ? { firmware } : {}),
    },
    ...(dates.size === 1 && date ? { date } : {}),
    readings,
    conditions: meanConditions(readings),
    warnings,
  }
}
