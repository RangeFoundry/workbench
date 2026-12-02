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

/** By bullet construction and barrel class (under 300 mm or not) with a 95 % interval; a fitted powder without its own start pressure ran at the rifle assumption, so a rifle barrel keeps it (`apps/docs/docs/models/interior-m3.md`, "Shot start"). A construction the record does not state counts as monolithic, and an assumed or missing barrel takes the higher of the handgun and rifle value: both err towards a higher pressure. */
export function startPressureDefault(a: {
  barrel: number | undefined
  /** The barrel length is an assumption (the class's or the one of Settings), not the firearm's or typed for this load. */
  barrelAssumed?: boolean | undefined
  construction: StructureFields | undefined
  /** The start pressure default of Settings, SI. */
  current: number
  /** The powder's model has no start pressure of its own: it was fitted at `defaultStartPressure` of each load's barrel. */
  fittedPowder?: boolean | undefined
  show: { text: (si: number) => string; unit: string }
  t: Translator['t']
}): Suggestion {
  const { current, show, t } = a
  const cited = citedDefaults.startPressure
  if (current !== cited.si) return { si: current, source: t('your default from Settings') }
  const stated = structureOf(a.construction?.structure)?.construction
  const construction = stated ?? 'monolithic'
  const handgunRule = defaultStartPressure(barrelLengthByClass.pistol, construction)
  const rifleRule = defaultStartPressure(barrelLengthByClass.rifle, construction)
  const rifleValue = a.fittedPowder ? current : rifleRule.value
  const barrel = !a.barrelAssumed && a.barrel !== undefined && a.barrel > 0 ? a.barrel : undefined
  const handgun =
    barrel === undefined ? handgunRule.value >= rifleValue : barrel < handgunBarrelLengthLimit
  const chosen = ((): Suggestion => {
    if (!handgun && a.fittedPowder)
      return {
        si: current,
        source: t('the start pressure the powder record was fitted at, barrel 300 mm or longer'),
      }
    const rule = handgun ? handgunRule : rifleRule
    if (!rule.interval) return { si: rule.value, source: t(cited.source) }
    const name = t(constructionName[construction])
    const fill = {
      construction: stated
        ? name
        : t('{name} (assumed: not known, the highest start pressure)', { name }),
      low: show.text(rule.interval[0]),
      high: show.text(rule.interval[1]),
      unit: show.unit,
    }
    return {
      si: rule.value,
      approximate: true,
      source: handgun
        ? t(
            'handgun load tables, bullet construction {construction}, barrel under 300 mm; approximate, 95 % interval {low} to {high} {unit}',
            fill,
          )
        : t(
            'rifle load tables, bullet construction {construction}, barrel 300 mm or longer; approximate, 95 % interval {low} to {high} {unit}',
            fill,
          ),
    }
  })()
  if (barrel !== undefined) return chosen
  return {
    ...chosen,
    source: t(
      '{source}; barrel length assumed: the higher of the handgun and rifle start pressure',
      { source: chosen.source },
    ),
  }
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
