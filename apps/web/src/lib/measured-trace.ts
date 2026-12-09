/** Reads a measured pressure-time trace in the browser, and words why one was refused; loaded on a pick. */
import type { I18n } from '@lingui/core'
import type { PressureSensor } from '@rangefoundry/ballistics'
import { decodeText, type PressureDiagnostic, parsePressureHistory, ReaderError } from '@rangefoundry/importers'
import { toSi } from '@rangefoundry/units'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { translateMessage } from './core-messages.ts'
import { errorText } from './error-text.ts'
import { fileDiagnosticText, isFileDiagnostic } from './file-diagnostics.ts'
import type { MeasuredTrace } from './trace-sensors.ts'
import { maxFileBytes, tooLargeRefusal } from './user-data.ts'

// two files of the same name, size and time are still two reads
let reads = 0

/** Reads `file` here, never sent anywhere; the units come from its header. */
export async function readTrace(file: File, sensor: PressureSensor): Promise<MeasuredTrace> {
  if (file.size > maxFileBytes) throw new Error(tooLargeRefusal)
  const read = parsePressureHistory(decodeText(new Uint8Array(await file.arrayBuffer())), {
    sensor,
  })
  if (!read.pressureBar.some((bar) => bar > 0)) throw new Error(noPositivePressure)
  return {
    name: file.name,
    key: String(++reads),
    sensor,
    time: read.time,
    pressure: read.pressureBar.map((bar) => toSi('pressure', bar)),
  }
}

const noPositivePressure = msg('the trace has no pressure above 0; check the sign and the column of the pressure')

const columnNames: Record<'time' | 'pressure', Message> = {
  time: msg('time'),
  pressure: msg('pressure'),
}

const traceMessages: Record<PressureDiagnostic['code'], Message> = {
  sensorMissing: msg('choose where the sensor sat: {sensors}'),
  columnsNotDistinct: msg('the time and the pressure must be two different columns'),
  cutoffNotPositive: msg('the low-pass cutoff must be above 0 Hz'),
  columnUnitDiffersFromCaller: msg('{column} unit "{text}" in the file differs from {caller}'),
  columnUnitMissing: msg(
    'the {column} column has no unit; give it in the header row, such as "time (ms)" and "pressure (MPa)"',
  ),
  columnUnitNamedByCaller: msg('{column} unit "{text}" is unknown; using {unit}'),
  readingNotNumber: msg('line {line}: a reading is not a number'),
  readingNotFinite: msg('line {line}: a reading is not a finite number'),
  timesNotIncreasing: msg('line {line}: the times do not increase'),
  tooFewSamples: msg('the trace has fewer than {min} samples'),
}

const isTraceDiagnostic = (d: { code: string }): d is PressureDiagnostic => Object.hasOwn(traceMessages, d.code)

/** Why a trace file was not read, in the language of `t`. */
export function traceErrorText(error: unknown, t: Translator['t'], i18n: I18n): string {
  const d = error instanceof ReaderError ? error.diagnostic : undefined
  if (d && isTraceDiagnostic(d)) {
    const values = Object.fromEntries(
      Object.entries(d.params).map(([k, v]) => {
        if (k === 'column' && (v === 'time' || v === 'pressure')) return [k, t(columnNames[v])]
        return [k, typeof v === 'object' ? v.join(', ') : v]
      }),
    )
    return t(traceMessages[d.code], values)
  }
  if (d && isFileDiagnostic(d)) return fileDiagnosticText(d, t)
  if (errorText(error) === noPositivePressure) return t(noPositivePressure)
  return translateMessage(errorText(error), i18n)
}
