/** The one rule behind the changed mark, the reset and what a load saves as typed (`givenKeys` in `load-record.ts`). */

import { followKeys, isFollowKey, type Suggestions } from './input-defaults.ts'
import { defaultKeys } from './workbench-defaults.ts'

/** A field value equal to the record's, within 1e-9 relative. */
const sameValue = (from: number, si: number) => Math.abs(si - from) <= 1e-9 * Math.abs(from)

/** Only values `given` does not hold and that differ from the record's; SI. */
export function changedFromRecord(
  values: Record<string, number | undefined>,
  recordValues: Record<string, number | undefined>,
  given: ReadonlySet<string>,
) {
  const changed: Record<string, number> = {}
  for (const [key, from] of Object.entries(recordValues)) {
    const si = values[key]
    if (from === undefined || si === undefined || given.has(key) || sameValue(from, si)) continue
    changed[key] = from
  }
  return changed
}

/** Whether the value a reset gives `key` is a default (followed, of Settings or cited), not a record's. */
export const resetsToDefault = (
  key: string,
  suggestions: Suggestions,
  origin: Record<string, number> | undefined,
) =>
  isFollowKey(key)
    ? !suggestions[key]?.fromFirearm
    : (defaultKeys as readonly string[]).includes(key) && origin?.[key] === undefined

/** A Settings or cited default where no record gives the value; the volume default only while no seating owns it; SI. */
export function recordValuesOf(a: {
  defaults: Record<string, number | undefined>
  origin: Record<string, number> | undefined
  bullet: Record<string, number | undefined>
  /** The cartridge sheet's Pmax and L3 and the powder's bulk density (`record-specs.ts`). */
  specs: Record<string, number | undefined>
  suggestions: Suggestions
  seatingOwnsVolume: boolean
  firearmMass: number | undefined
}): Record<string, number | undefined> {
  const out: Record<string, number | undefined> = {
    ...a.defaults,
    ...a.origin,
    ...a.bullet,
    ...a.specs,
  }
  for (const key of followKeys)
    if (key !== 'volume' || !a.seatingOwnsVolume) out[key] = a.suggestions[key]?.si
  out.firearmMass = a.firearmMass
  return out
}
