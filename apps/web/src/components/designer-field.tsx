import { useLingui } from '@lingui/react'
import { type CSSProperties, memo, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import type { Confidence } from '../lib/confidence.ts'
import type { FieldSpec, FieldValue } from '../lib/field-spec.ts'
import type { UnitSystem } from '../lib/units.ts'
import englishMessages from '../locales/en/components/designer-field.json' with { type: 'json' }
import { ConfidenceMark } from './field-table.tsx'
import { type FieldFlag, NumberField } from './number-field.tsx'

loadEnglish(englishMessages)

// the help arrives in the language shown
const helpText = {
  plain: /*i18n*/ { id: 'designerField.help', message: '{help}' },
  checkUnit: /*i18n*/ { id: 'designerField.checkUnit', message: 'Check the unit. {help}' },
}

/** The edit a designer field dispatches. */
type FieldAction = { type: 'field'; key: string; value: FieldValue }

/** The field's value back to that of the record the design started from. */
type RevertAction = { type: 'revert'; key: string; system: UnitSystem }

/** The `revert` of a design's fields: the designer's dispatch while the design started from a record. */
export const revertOf = <A,>(design: { origin?: unknown }, dispatch: A) =>
  design.origin === undefined ? undefined : dispatch

/** No slider (arrow keys step), the state a flag on the input's edge and its description; memoized on plain props, so a change re-renders only the fields whose text or state changed. */
export const DesignerField = memo(function DesignerField({
  spec,
  system,
  value,
  help,
  flag,
  changed,
  error,
  implausible,
  unit = 'switch',
  symbol,
  revert,
  confidence,
  dispatch,
}: {
  spec: FieldSpec
  system: UnitSystem
  value: FieldValue
  help: string
  /** The state's flag kind; an error flags the field whatever its state. */
  flag?: FieldFlag['kind'] | undefined
  changed: boolean
  error?: string | undefined
  /** The value is outside the field's plausible range: a soft flag asking to check the unit, in place of the state's flag, shown from the field's blur on as the workbench shows field errors. */
  implausible?: boolean | undefined
  /** `switch` toggles this field to the quantity's other unit (the messages keep naming their own); `none` where the grid's column header names the unit. */
  unit?: 'switch' | 'text' | 'none' | undefined
  /** The drawing's symbol of the value, shown before the label; focus marks it in the drawing. */
  symbol?: string | undefined
  /** Given while the design started from a record, so a changed value's flag reverts it; the designer's dispatch, stable for the memo. */
  revert?: ((a: RevertAction) => void) | undefined
  /** The value's confidence class, shown beside the field; a stable object, as the memo compares it by identity. */
  confidence?: Confidence | undefined
  dispatch: (a: FieldAction) => void
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  // typed since the last blur: typing 168 gr or .308 in neither flags the field nor changes its description mid-word
  const [typing, setTyping] = useState(false)
  const check = implausible && !typing
  const helpSpec = { ...helpText[check ? 'checkUnit' : 'plain'], values: { help } }
  const shownHelp = i18n._(helpSpec)
  const shownFlag = check ? 'exceeded' : flag
  // the label's title is the help, the flag's tooltip the error while it applies; screen readers hear both, each as its own sentence
  const marker = error
    ? { kind: 'exceeded' as const, text: error }
    : shownFlag && { kind: shownFlag, text: shownHelp }
  return (
    <div
      className="designer-field"
      data-changed={changed || undefined}
      data-error={error ? true : undefined}
      data-symbol={symbol}
      // read by the label's ::before (globals.css)
      style={symbol ? ({ '--symbol': `"${symbol}"` } as CSSProperties) : undefined}
    >
      <NumberField
        spec={{ ...spec, help: helpSpec }}
        system={system}
        value={value}
        error={!!error}
        unit={unit}
        flag={marker}
        // the tooltip keeps the help, which names the record's value
        action={
          revert && changed && !error
            ? {
                kind: 'restore',
                text: `${t('Back to the record value.')} ${shownHelp}`,
                // the click's target finds the field, also where a click does not focus the button (Safari, Firefox on macOS)
                onClick: (e?: { currentTarget: Element }) => {
                  // the button goes with the change: the field keeps the focus
                  const input = (e?.currentTarget ?? document.activeElement)
                    ?.closest('.designer-field')
                    ?.querySelector<HTMLInputElement>('input')
                  revert({ type: 'revert', key: spec.key, system })
                  input?.focus()
                },
              }
            : undefined
        }
        onChange={(v) => {
          setTyping(true)
          dispatch({ type: 'field', key: spec.key, value: v })
        }}
        onBlur={() => setTyping(false)}
      />
      <ConfidenceMark confidence={confidence} />
    </div>
  )
})
