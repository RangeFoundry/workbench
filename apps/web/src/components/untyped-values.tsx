import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { useTranslation } from '../i18n/language.ts'
import type { Translator } from '../i18n/translate.ts'
import { specText } from '../lib/field-spec.ts'
import { interiorFields } from '../lib/interior-input.ts'
import { printedValue } from '../lib/print-format.ts'
import type { UnitSystem } from '../lib/units.ts'
import type { UntypedRow } from './workbench-outcome.ts'

/** Each run field the user did not type as label, value with its unit and source. */
export function untypedLines(rows: readonly UntypedRow[], system: UnitSystem, i18n: I18n) {
  return rows.flatMap(({ key, si, source }) => {
    const spec = interiorFields.find((f) => f.key === key)
    return spec
      ? [
          {
            key,
            label: specText(spec.label, i18n),
            value: printedValue(spec.quantity, system, si),
            source,
          },
        ]
      : []
  })
}

export const untypedTitle = (count: number, t: Translator['t']) =>
  t('Values you did not type ({count})', { count })

/** The result's list of the run fields the user did not type, closed until opened; none when every one was typed. */
export function UntypedValues({
  rows,
  system,
}: {
  rows: readonly UntypedRow[]
  system: UnitSystem
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const lines = untypedLines(rows, system, i18n)
  if (lines.length === 0) return null
  return (
    <details className="values-details untyped-values screen-only">
      <summary>{untypedTitle(lines.length, t)}</summary>
      <ul>
        {lines.map((l) => (
          <li key={l.key} data-field={l.key}>
            {t('{label} {value}: {source}', l)}
          </li>
        ))}
      </ul>
    </details>
  )
}
