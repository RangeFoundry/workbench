/** A measured pressure trace as the workbench holds it, and the sensor positions in words. */
import type { PressureHistory, PressureSensor } from '@rangefoundry/ballistics'
import { type Message, msg } from '../i18n/translate.ts'

/** A trace in SI (s, Pa) with its file name; `key` tells one read file from another. */
export interface MeasuredTrace extends PressureHistory {
  name: string
  key: string
}

export const sensorNames: Record<PressureSensor, Message> = {
  breech: msg('breech'),
  mean: msg('chamber mean'),
  base: msg('bullet base'),
}

/** The text files a trace is read from. */
export const traceAccept = '.csv,.txt,.tsv,text/csv,text/plain'
