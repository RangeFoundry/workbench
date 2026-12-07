import type { Translator } from '../i18n/translate.ts'
import { type UnitSystem, withUnit } from './units.ts'

/** Why a bullet travel that follows the seated bullet is below 0: the barrel is shorter than the cartridge; undefined for a typed travel, one of 0 or more, or no known barrel. */
export function travelCause(
  a: { travel: number | undefined; seated: number | undefined; barrel: number | undefined },
  system: UnitSystem,
  t: Translator['t'],
): string | undefined {
  const { travel, seated, barrel } = a
  if (travel === undefined || seated === undefined || barrel === undefined) return
  // a typed travel is the user's own: its field's range message names it
  if (travel >= 0 || Math.abs(travel - seated) > 1e-9) return
  return t('Bullet travel is {travel}: the barrel ({barrel}) is shorter than the cartridge.', {
    travel: withUnit('length', system, travel),
    barrel: withUnit('barrelLength', system, barrel),
  })
}
