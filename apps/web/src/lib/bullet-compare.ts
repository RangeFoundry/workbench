/** Bullets side by side: the rows in the preset, the difference marks, one drawing scale. */

import type { I18n } from '@lingui/core'
import type { Bullet } from '@rangefoundry/schema'
import { face, type LengthUnit } from '@rangefoundry/svg-drawings'
import {
  type BulletModel,
  type BulletProfile,
  bulletFigureModel,
  bulletScreenEm,
} from '@rangefoundry/svg-drawings/bullet'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/bullet-compare.json' with { type: 'json' }
import {
  ballisticCoefficientRows,
  bulletDataGroups,
  bulletLabels,
  type FieldGroup,
  type FieldRow,
  rowParts,
  turnIn,
} from './record-fields.ts'
import { type UnitSystem, withUnit } from './units.ts'
import type { LinguiWording } from './wording.ts'

loadEnglish(englishMessages)

/** A row of the comparison: one value per bullet as shown in the preset, undefined where absent. */
interface CompareRow {
  label: LinguiWording
  /** A coefficient's lower velocity bound, in the preset's unit, after the label. */
  from?: string
  symbol?: string | undefined
  unit: string
  values: (string | undefined)[]
}

/** A titled group of compared rows. */
interface CompareGroup {
  title: LinguiWording
  rows: CompareRow[]
}

const groupOrder: LinguiWording[] = [
  bulletLabels.size,
  bulletLabels.shape,
  bulletLabels.tipAndBase,
  bulletLabels.build,
  bulletLabels.twist,
  bulletLabels.computed,
]

const coefficientsTitle = /*i18n*/ {
  id: 'bulletCompare.coefficients',
  message: 'Ballistic coefficients',
}

const keyTitle: LinguiWording = /*i18n*/ { id: 'bulletCompare.keyValues', message: 'Key values' }

const untitled: LinguiWording = { verbatim: '' }

/** A wording as a map key: a message by its English text without its values, the others by their parts. */
const keyOf = (w: LinguiWording) =>
  // an estimated length shares the row of the measured lengths it is compared with
  'id' in w
    ? linguiOf('en')._(w.id === bulletLabels.lengthEstimated.id ? bulletLabels.length.id : w.id)
    : JSON.stringify(w)

/** The rows of one bullet's group merged into `rows`: its value at place `at`, a repeated label once per repeat. */
function mergeRows(
  rows: Map<string, CompareRow>,
  own: FieldRow[],
  at: number,
  count: number,
  system: UnitSystem,
  i18n: I18n,
) {
  const seen = new Map<string, number>()
  for (const r of own) {
    const from =
      r.fromVelocity === undefined ? undefined : withUnit('velocity', system, r.fromVelocity)
    const label = `${keyOf(r.label)}${from === undefined ? '' : ` from ${from}`}`
    const n = seen.get(label) ?? 0
    seen.set(label, n + 1)
    const key = `${label}#${n}`
    const { number, unit } = rowParts(r, system, i18n)
    const row = rows.get(key) ?? {
      label: r.label,
      ...(from !== undefined && { from }),
      ...(r.symbol && { symbol: r.symbol }),
      unit,
      values: Array.from({ length: count }, () => undefined),
    }
    row.values[at] = number
    rows.set(key, row)
  }
}

/** Each by the start of its key (a coefficient's key goes on with its band), with its label in the Key group. */
const keyRows: { group: LinguiWording; key: string }[] = [
  { group: bulletLabels.size, key: 'Mass#' },
  { group: bulletLabels.size, key: 'Diameter#' },
  { group: bulletLabels.size, key: 'Length#' },
]

/** The drag models of the Key group. */
const keyModels = ['G1', 'G7']

/** The first row of `group` whose key starts with `start`, taken out of it, with its key. */
function take(groups: Map<string, Map<string, CompareRow>>, group: LinguiWording, start: string) {
  const rows = groups.get(keyOf(group))
  const found = [...(rows?.keys() ?? [])].find((r) => r.startsWith(start))
  const row = found === undefined ? undefined : rows?.get(found)
  if (found === undefined || !row) return []
  rows?.delete(found)
  return [[found, row] as const]
}

/** The coefficient rows `ids`, taken out of the Ballistic coefficients group, labeled "BC G1", "BC G7". */
function takeCoefficients(groups: Map<string, Map<string, CompareRow>>, ids: string[]) {
  const coefficients = groups.get(keyOf(coefficientsTitle))
  return ids.flatMap((id) => {
    const row = coefficients?.get(id)
    if (!row) return []
    coefficients?.delete(id)
    const model = 'verbatim' in row.label ? row.label.verbatim : ''
    const label = /*i18n*/ {
      id: 'bulletCompare.coefficient',
      message: 'BC {model}',
      values: { model },
    }
    return [[id, { ...row, label }] as const]
  })
}

/** Mass, diameter and length out of Size, the `bc` rows moved whole with their band, sectional density out of Computed. */
function keyGroup(
  groups: Map<string, Map<string, CompareRow>>,
  bc: string[],
): Map<string, CompareRow> {
  return new Map<string, CompareRow>([
    ...keyRows.flatMap((k) => take(groups, k.group, k.key)),
    ...takeCoefficients(groups, bc),
    ...take(groups, bulletLabels.computed, 'Sectional density#'),
  ])
}

/** G1 before G7, each once: a band of its own is a row of its own. */
function keyCoefficients(bullets: Bullet[], system: UnitSystem): string[] {
  return keyModels.flatMap((model) => [
    ...new Set(
      bullets.flatMap((b) => {
        const c = b.ballisticCoefficients?.find((x) => x.dragModel === model)
        if (!c) return []
        const from = c.minVelocity && ` from ${withUnit('velocity', system, c.minVelocity.value)}`
        return [`${keyOf({ verbatim: model })}${from ?? ''}#0`]
      }),
    ),
  ])
}

/** The Key group first, then the record's groups, each row once in the order first met. */
export function compareGroups(
  bullets: Bullet[],
  system: UnitSystem,
  i18n: I18n = linguiOf('en'),
): CompareGroup[] {
  // the groups in `bulletDataGroups` order, also where the first bullet lacks one
  const titles = new Map<string, LinguiWording>()
  const groups = new Map<string, Map<string, CompareRow>>(
    [...groupOrder, coefficientsTitle].map((title) => {
      titles.set(keyOf(title), title)
      return [keyOf(title), new Map()]
    }),
  )
  bullets.forEach((b, i) => {
    const own: FieldGroup[] = [
      ...bulletDataGroups(b),
      { title: coefficientsTitle, rows: ballisticCoefficientRows(b) },
    ]
    for (const g of own) {
      const wording = g.title ?? untitled
      const title = keyOf(wording)
      titles.set(title, wording)
      const rows = groups.get(title) ?? new Map<string, CompareRow>()
      groups.set(title, rows)
      mergeRows(rows, g.rows, i, bullets.length, system, i18n)
    }
  })
  const key = keyGroup(groups, keyCoefficients(bullets, system))
  return [
    { title: keyTitle, rows: [...key.values()] },
    ...[...groups].map(([title, rows]) => ({
      title: titles.get(title) ?? untitled,
      rows: [...rows.values()],
    })),
  ].filter((g) => g.rows.length > 0)
}

/** Whether a row's shown values are not all the same. An absent value differs from a present one. */
export const rowDiffers = (values: readonly (string | undefined)[]) => new Set(values).size > 1

/** The text before a twist's length per turn in the language of `i18n`. */
export const turnPrefixOf = (i18n: I18n) => i18n._({ ...turnIn, values: { length: '' } })

/** Compared as shown, so two values that read the same are equal; a decimal comma reads as a point. */
export function differenceMarks(
  shown: readonly (string | undefined)[],
  turnPrefix = turnPrefixOf(linguiOf('en')),
) {
  const xs = shown.map((s) =>
    s === undefined
      ? undefined
      : Number((s.startsWith(turnPrefix) ? s.slice(turnPrefix.length) : s).replace(',', '.')),
  )
  const present = xs.filter((x): x is number => x !== undefined && Number.isFinite(x))
  const [lo, hi] = [Math.min(...present), Math.max(...present)]
  if (present.length < 2 || lo === hi) return xs.map(() => undefined)
  return xs.map((x) => (x === hi ? 'max' : x === lo ? 'min' : undefined))
}

/** A shown value as a number: a decimal comma reads as a point, a twist by its length per turn after `turnPrefix`. */
const shownNumber = (s: string, turnPrefix: string) => {
  const text = (s.startsWith(turnPrefix) ? s.slice(turnPrefix.length) : s).trim()
  // one decimal mark at most (the values are shown without grouping); no text is no number
  return text === '' || /[.,].*[.,]/.test(text) ? Number.NaN : Number(text.replace(',', '.'))
}

/** Signed (minus U+2212, ±0 where equal), in the longer value's decimals and the values' decimal mark. */
export function differenceToFirst(
  shown: readonly (string | undefined)[],
  turnPrefix = turnPrefixOf(linguiOf('en')),
): (string | undefined)[] {
  const [first] = shown
  const base = first === undefined ? Number.NaN : shownNumber(first, turnPrefix)
  const decimals = (s: string) => s.match(/[.,](\d+)$/)?.[1]?.length ?? 0
  const difference = (s: string | undefined, i: number): string | undefined => {
    if (i === 0 || s === undefined || first === undefined) return undefined
    const x = shownNumber(s, turnPrefix)
    if (!Number.isFinite(x) || !Number.isFinite(base)) return undefined
    const digits = Math.max(decimals(s), decimals(first))
    const d = Number((x - base).toFixed(digits))
    const text = Math.abs(d).toFixed(digits)
    const marked = s.includes(',') || first.includes(',') ? text.replace('.', ',') : text
    return d === 0 ? `±${marked}` : `${d < 0 ? '−' : '+'}${marked}`
  }
  return shown.map((s, i) => difference(s, i))
}

/** 800 px less `--drawing-chrome` of `.compare-view` (30rem): the tallest drawing's height at 1280 x 800. */
const compareDrawingPx = 800 - 30 * 16

/** One text size and frame width, so one scale on screen, raised until the tallest frame still shows 11 px text. */
export function sharedScale(
  profiles: readonly BulletProfile[],
  fitPx = compareDrawingPx,
  unit: LengthUnit = 'mm',
): { models: BulletModel[]; tallest: number } {
  let em = Math.max(...profiles.map((p) => bulletScreenEm(p, unit)))
  const laid = () => {
    const across = Math.max(
      ...profiles.map((p) => bulletFigureModel(p, 'screen', em, 0, unit).frame[2]),
    )
    const models = profiles.map((p) => bulletFigureModel(p, 'screen', em, across, unit))
    return { models, tallest: Math.max(...models.map((m) => m.frame[3])) }
  }
  let out = laid()
  for (let n = 0; n < 30 && (em * fitPx) / out.tallest < face.minTextPx; n++) {
    em = Math.ceil(em * 1100) / 1000
    out = laid()
  }
  return out
}
