import { defaultStartPressure, handgunBarrelLengthLimit } from '@rangefoundry/ballistics'
import { msg, type Translator } from '../i18n/translate.ts'
import { interiorFields } from './interior-input.ts'
import { storedChoice } from './stored-choice.ts'

/** `localStorage` key of the user's workbench defaults: JSON of the tuned values, SI. */
const defaultsKey = 'workbenchDefaults'

/** SI; `source` names where each value comes from, `effect` how it reaches the result. */
export const citedDefaults = {
  propellantTemperature: {
    si: 294.15,
    source: msg('CIP test conditions at 21 °C, CIP Decision XXXVI-15'),
    effect: 'no effect without temperature coefficients of the powder',
  },
  ignitionPressure: {
    si: 1e6,
    source: msg('assumption, no source'),
    effect: 'not covered by the pressure range',
  },
  startPressure: {
    si: defaultStartPressure(handgunBarrelLengthLimit).value,
    source: msg('approximate model default for barrels of 300 mm and longer'),
    effect: 'covered by the pressure range',
  },
} as const

export type DefaultKey = keyof typeof citedDefaults
export const defaultKeys = Object.keys(citedDefaults) as DefaultKey[]
/** The cited defaults, and the user's barrel length: no cited value, empty means by cartridge class. */
export type WorkbenchDefaults = Record<DefaultKey, number> & { barrelLength?: number | undefined }

/** Where a field's Settings or cited default comes from, as its mark names it. */
export const defaultSource = (key: DefaultKey, defaults: WorkbenchDefaults, t: Translator['t']) =>
  defaults[key] === citedDefaults[key].si ? t(citedDefaults[key].source) : t('your default from Settings')

const cited = () => Object.fromEntries(defaultKeys.map((k) => [k, citedDefaults[k].si])) as WorkbenchDefaults

/** A usable default: finite, within the field's bounds; temperature (K) and ignition pressure above 0. */
export function validDefault(key: DefaultKey, si: unknown): si is number {
  const spec = interiorFields.find((s) => s.key === key) as {
    min?: number
    siMin?: number
    siMax?: number
  }
  if (typeof si !== 'number' || !Number.isFinite(si)) return false
  if (key !== 'startPressure' && si <= 0) return false
  // a stored value is rounded SI: a bound reached by a rounding error still holds
  if (spec.siMin !== undefined && si < spec.siMin - 1e-9) return false
  if (spec.siMax !== undefined && si > spec.siMax + 1e-9) return false
  return spec.min === undefined || si >= spec.min
}

/** The cited defaults with every valid stored value over them; anything unreadable is ignored. */
export function parseDefaults(text: string | null): WorkbenchDefaults {
  const d = cited()
  let stored: unknown
  try {
    stored = JSON.parse(text ?? '')
  } catch {
    return d
  }
  if (typeof stored !== 'object' || stored === null) return d
  for (const k of defaultKeys) {
    const v = (stored as Record<string, unknown>)[k]
    if (validDefault(k, v)) d[k] = v
  }
  const barrel = (stored as Record<string, unknown>).barrelLength
  if (typeof barrel === 'number' && Number.isFinite(barrel) && barrel > 0) d.barrelLength = barrel
  return d
}

/** The stored text of `d`: the values that differ from the cited ones; undefined when none does. */
export function defaultsText(d: WorkbenchDefaults): string | undefined {
  const tuned: [string, number][] = defaultKeys.filter((k) => d[k] !== citedDefaults[k].si).map((k) => [k, d[k]])
  if (d.barrelLength !== undefined) tuned.push(['barrelLength', d.barrelLength])
  return tuned.length ? JSON.stringify(Object.fromEntries(tuned)) : undefined
}

/** The user's defaults; the cited ones when storage is empty or not available. */
export function readDefaults(): WorkbenchDefaults {
  try {
    return parseDefaults(localStorage.getItem(defaultsKey))
  } catch {
    return cited()
  }
}

export function storeDefaults(d: WorkbenchDefaults) {
  const text = defaultsText(d)
  try {
    if (text === undefined) localStorage.removeItem(defaultsKey)
    else localStorage.setItem(defaultsKey, text)
  } catch {}
}

/** The Run automatically switch: stored `off` when switched off, else absent. */
const autoRun = storedChoice(
  'workbenchAutoRun',
  (text) => text !== 'off',
  (on) => (on ? null : 'off'),
)

/** Whether the workbench runs on its own after an input change; on when storage is empty or not available. */
export const readAutoRun = autoRun.read

export const storeAutoRun = autoRun.set

export const subscribeAutoRun = autoRun.subscribe
