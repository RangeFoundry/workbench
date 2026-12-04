import type { I18n } from '@lingui/core'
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
