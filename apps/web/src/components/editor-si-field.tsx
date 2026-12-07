import { useLingui } from '@lingui/react'
import { Tooltip } from '@mantine/core'
import { type ReactElement, useState } from 'react'
import type { ValueConfidence } from '../lib/confidence.ts'
import { fieldError } from '../lib/field-error.ts'
import { close, type FieldSpec, type SpecText, specText } from '../lib/field-spec.ts'
import { tipEvents } from '../lib/theme.ts'
import { roundedFieldText, type UnitSystem } from '../lib/units.ts'
import { ConfidenceMark } from './confidence-mark.tsx'
import { NumberField } from './number-field.tsx'

/** A field's help on hover, focus and touch; the field shows no description line. */
function Tip({ help, children }: { help?: SpecText | undefined; children: ReactElement }) {
  const { i18n } = useLingui()
  if (!help) return children
  return (
    <Tooltip
      label={specText(help, i18n)}
      events={tipEvents}
      multiline
      maw={280}
      position="top-start"
    >
      <div>{children}</div>
    </Tooltip>
  )
}

/** A number field over an SI value; keeps the typed text until the value or the unit changes from outside. */
export function EditorSiField({
  spec,
  system,
  si,
  onChange,
  error,
  confidence,
}: {
  spec: FieldSpec
  system: UnitSystem
  si: number | undefined
  onChange: (si: number | undefined) => void
  /** A cross-field error of the schema, shown when the field itself is valid. */
  error?: string | undefined
  /** Derived confidence metadata shown beside the input when a value is set. */
  confidence?: ValueConfidence | undefined
}) {
  const { i18n } = useLingui()
  const shown = (x: number | undefined) => ({
    text: x === undefined ? '' : roundedFieldText(spec.quantity, system, x),
    si: x,
  })
  const [state, setState] = useState({ value: shown(si), system })
  /** Left once: a field's own error shows from then on, not on a field just added. */
  const [left, setLeft] = useState(false)
  let { value } = state
  // the stored value comes back through a unit round trip: equal within its noise
  if (
    state.system !== system ||
    (value.si !== si && !(value.si !== undefined && close(value.si, si)))
  ) {
    value = shown(si)
    setState({ value, system })
  }
  const field = (
    <Tip help={spec.help}>
      <NumberField
        spec={spec}
        system={system}
        value={value}
        error={(s) => (left ? fieldError(spec, value, s, i18n) : undefined) ?? error}
        onBlur={() => setLeft(true)}
        onChange={(v) => {
          setState({ value: v, system })
          onChange(v.si)
        }}
      />
    </Tip>
  )
  if (!confidence) return field
  return (
    <div className="field-with-confidence editor-field-with-confidence">
      {field}
      <ConfidenceMark info={confidence} compact />
    </div>
  )
}
