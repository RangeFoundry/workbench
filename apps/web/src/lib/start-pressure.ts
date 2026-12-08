import {
  defaultStartPressure,
  handgunBarrelLengthLimit,
  type StructureFields,
  startPressureOf,
  structureOf,
} from '@rangefoundry/ballistics'
import { msg, type Translator } from '../i18n/translate.ts'
import { barrelLengthByClass, type Suggestion } from './input-defaults.ts'
import { citedDefaults } from './workbench-defaults.ts'

const constructionName = {
  lead: msg('lead'),
  plated: msg('plated'),
  jacketed: msg('jacketed'),
  monolithic: msg('monolithic'),
}

/** By bullet construction and barrel class (under 300 mm or not) with a 95 % interval (`apps/docs/docs/models/interior-m3.md`, "Shot start"). A construction the record does not state counts as jacketed, assumed; monolithic needs the record's structure. A known barrel picks the class by its length; an assumed one (the cartridge class's own or the one of Settings) follows the cartridge class; without a class, or without a barrel, the higher of the handgun and rifle value. */
export function startPressureDefault(a: {
  barrel: number | undefined
  /** The barrel length is an assumption (the class's or the one of Settings), not the firearm's or typed for this load. */
  barrelAssumed?: boolean | undefined
  /** The class of the cartridge an assumed barrel belongs to. */
  cartridgeClass?: Suggestion['cartridgeClass']
  construction: StructureFields | undefined
  /** The start pressure default of Settings, SI. */
  current: number
  show: { text: (si: number) => string; unit: string }
  t: Translator['t']
}): Suggestion {
  const { current, show, t } = a
  const cited = citedDefaults.startPressure.si
  if (current !== cited) return { si: current, source: t('your default from Settings') }
  const stated = structureOf(a.construction?.structure)?.construction
  const construction = stated ?? 'jacketed'
  const handgunRule = defaultStartPressure(barrelLengthByClass.pistol, construction)
  const rifleRule = defaultStartPressure(barrelLengthByClass.rifle, construction)
  const barrel = !a.barrelAssumed && a.barrel !== undefined && a.barrel > 0 ? a.barrel : undefined
  const byClass = barrel === undefined && a.barrelAssumed ? a.cartridgeClass : undefined
  const handgun =
    barrel !== undefined
      ? barrel < handgunBarrelLengthLimit
      : byClass
        ? byClass === 'pistol'
        : handgunRule.value >= rifleRule.value
  const rule = handgun ? handgunRule : rifleRule
  const chosen = ((): Suggestion => {
    if (!rule.interval) return { si: rule.value, source: t(citedDefaults.startPressure.source) }
    const name = t(constructionName[construction])
    const fill = {
      construction: stated ? name : t('{name} assumed', { name }),
      low: show.text(rule.interval[0]),
      high: show.text(rule.interval[1]),
      unit: show.unit,
    }
    return {
      si: rule.value,
      approximate: true,
      source: handgun
        ? t(
            '{construction}, handgun barrel: handgun load tables, barrel under 300 mm; approximate, 95 % interval {low} to {high} {unit}',
            fill,
          )
        : t(
            '{construction}, rifle barrel: rifle load tables, barrel 300 mm or longer; approximate, 95 % interval {low} to {high} {unit}',
            fill,
          ),
    }
  })()
  if (barrel !== undefined) return chosen
  if (byClass)
    return {
      ...chosen,
      source:
        byClass === 'rifle'
          ? t('{source}; barrel length assumed: a rifle cartridge takes the rifle barrel value', {
              source: chosen.source,
            })
          : t(
              '{source}; barrel length assumed: a pistol cartridge takes the handgun barrel value',
              {
                source: chosen.source,
              },
            ),
    }
  return {
    ...chosen,
    source: t(
      '{source}; barrel length assumed: the higher of the handgun and rifle start pressure',
      { source: chosen.source },
    ),
  }
}

/** The start pressure of the rule before this one, which a load saved without a value ran at: an unknown construction counted as monolithic, a powder fitted without a start pressure of its own kept 30 MPa in a rifle barrel, and an assumed or missing barrel took the higher of handgun and rifle. */
export function formerStartPressure(a: {
  barrel: number | undefined
  barrelAssumed: boolean
  construction: StructureFields | undefined
  current: number
  fittedPowder: boolean
}): number {
  const { current } = a
  if (current !== citedDefaults.startPressure.si) return current
  const construction = structureOf(a.construction?.structure)?.construction ?? 'monolithic'
  const handgun = defaultStartPressure(barrelLengthByClass.pistol, construction).value
  const rifle = a.fittedPowder
    ? current
    : defaultStartPressure(barrelLengthByClass.rifle, construction).value
  const barrel = !a.barrelAssumed && a.barrel !== undefined && a.barrel > 0 ? a.barrel : undefined
  if (barrel === undefined) return Math.max(handgun, rifle)
  return barrel < handgunBarrelLengthLimit ? handgun : rifle
}

/** The by-construction default of the rule before an unknown construction or an assumed barrel erred high, which a load saved then holds as a value; undefined where that rule gave no by-construction value (a saved load left the others out). */
export function earlierStartPressure(a: {
  barrel: number | undefined
  construction: StructureFields | undefined
  current: number
  fittedPowder?: boolean | undefined
}): number | undefined {
  if (a.current !== citedDefaults.startPressure.si) return
  if (a.fittedPowder && a.barrel !== undefined && a.barrel >= handgunBarrelLengthLimit) return
  const rule = startPressureOf(a.barrel, a.construction)
  return rule.construction && rule.interval ? rule.value : undefined
}

/** A start pressure that follows no default, matched to the current default or to the earlier one of `earlierStartPressure`; undefined for any other value. */
export function keptStartPressure(
  si: number,
  current: number | undefined,
  earlier: number | undefined,
): 'current' | 'earlier' | undefined {
  // a value read back from a field's text: up to its rounding
  const same = (x: number | undefined) => x !== undefined && Math.abs(si - x) <= 1e-9 * x
  if (same(current)) return 'current'
  if (same(earlier)) return 'earlier'
}
