import { useLingui } from '@lingui/react'
import { Button, Stack, Switch } from '@mantine/core'
import { useEffect, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { fieldError } from '../lib/field-error.ts'
import {
  type FieldSpec,
  type Fields,
  type FieldValue,
  initialFields,
  specText,
} from '../lib/field-spec.ts'
import { barrelLengthByClass } from '../lib/input-defaults.ts'
import { interiorFields } from '../lib/interior-input.ts'
import { nth } from '../lib/nth.ts'
import { controlSize } from '../lib/theme.ts'
import { fixedFieldText, type UnitSystem, withUnit } from '../lib/units.ts'
import {
  citedDefaults,
  defaultKeys,
  defaultsText,
  readAutoRun,
  readDefaults,
  storeAutoRun,
  storeDefaults,
  validDefault,
  type WorkbenchDefaults,
} from '../lib/workbench-defaults.ts'
import englishMessages from '../locales/en/components/workbench-defaults.json' with { type: 'json' }
import { NumberField } from './number-field.tsx'
import { Loading } from './states.tsx'
import { useFieldUnits, useUnits } from './units-settings.tsx'

loadEnglish(englishMessages)

/** The barrel length of the seating: optional, empty means by cartridge class (`input-defaults.ts`). */
const barrelSpec = {
  key: 'barrelLength',
  label: /*i18n*/ { id: 'workbenchDefaults.barrelLength', message: 'Barrel length' },
  quantity: 'barrelLength',
  min: 0,
} as const satisfies FieldSpec

const specs: readonly FieldSpec[] = [
  ...defaultKeys.map(
    (k) => interiorFields.find((s) => s.key === k) as (typeof interiorFields)[number],
  ),
  barrelSpec,
]
const keys = [...defaultKeys, 'barrelLength'] as const

/** The workbench defaults of the settings dialog: one field per default, stored at once when valid, and a reset. */
export function WorkbenchDefaultsForm() {
  const { system, ready } = useUnits()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const [stored, setStored] = useState<WorkbenchDefaults>()
  const [fields, setFields] = useState<Fields>({})
  // the units a refused value was checked in: its message is worded where it shows
  const [errors, setErrors] = useState<Record<string, UnitSystem | undefined>>({})
  const [autoRun, setAutoRun] = useState(true)
  useEffect(() => {
    const d = readDefaults()
    setStored(d)
    setAutoRun(readAutoRun())
    setFields(
      initialFields(
        specs.map((s, i) => ({ ...s, initial: d[nth(keys, i)] })),
        system,
        fixedFieldText,
      ),
    )
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- read once after mounting; units follow below
  }, [])
  useFieldUnits(specs, system, (update) => setFields((f) => update(f)), fixedFieldText)
  // the server cannot know the stored values: no form showing the cited ones until they are read
  if (!ready || !stored) return <Loading what="the workbench defaults" />

  /** What an empty barrel length stands for, in the shown unit. */
  const barrelHelp = (shown: UnitSystem) =>
    t('Empty: by cartridge class, rifle {rifle}, pistol {pistol} (assumptions, no source).', {
      rifle: withUnit('barrelLength', shown, barrelLengthByClass.rifle),
      pistol: withUnit('barrelLength', shown, barrelLengthByClass.pistol),
    })

  const aboveZero = (spec: FieldSpec) =>
    t('{label} must be above 0.', { label: specText(spec.label, i18n) })

  /** The message of a default field in the units `shown` by the field; none for an empty barrel length (by cartridge class). */
  function errorOf(key: (typeof keys)[number], value: FieldValue, shown: UnitSystem) {
    const spec = nth(specs, keys.indexOf(key))
    if (key === 'barrelLength')
      return value.text.trim() === ''
        ? undefined
        : (fieldError(spec, value, shown, i18n) ??
            ((value.si ?? 0) > 0 ? undefined : aboveZero(spec)))
    return (
      fieldError(spec, value, shown, i18n) ??
      (validDefault(key, value.si) ? undefined : aboveZero(spec))
    )
  }

  function change(key: (typeof keys)[number], value: FieldValue) {
    setFields((f) => ({ ...f, [key]: value }))
    const error = errorOf(key, value, system)
    setErrors((e) => ({ ...e, [key]: error === undefined ? undefined : system }))
    if (error || !stored) return
    let next: WorkbenchDefaults
    if (key === 'barrelLength') {
      // empty: by cartridge class
      const { barrelLength: _, ...rest } = stored
      next = (
        value.si === undefined ? rest : { ...rest, barrelLength: value.si }
      ) as WorkbenchDefaults
    } else {
      if (value.si === undefined) return
      next = { ...stored, [key]: value.si }
    }
    setStored(next)
    storeDefaults(next)
  }

  function reset() {
    const cited = Object.fromEntries(
      defaultKeys.map((k) => [k, citedDefaults[k].si]),
    ) as WorkbenchDefaults
    storeDefaults(cited)
    setStored(cited)
    setErrors({})
    setFields(
      initialFields(
        specs.map((s, i) => ({ ...s, initial: cited[nth(keys, i)] })),
        system,
        fixedFieldText,
      ),
    )
  }

  return (
    <Stack gap="sm" maw="40rem" className="workbench-defaults">
      <Switch
        label={t('Run automatically')}
        checked={autoRun}
        onChange={(e) => {
          const on = e.currentTarget.checked
          setAutoRun(on)
          storeAutoRun(on)
        }}
      />
      {specs.map((spec, i) => {
        const key = nth(keys, i)
        const value = fields[spec.key]
        return (
          <NumberField
            key={spec.key}
            spec={spec}
            help={spec.key === 'barrelLength' ? barrelHelp : undefined}
            system={system}
            value={value}
            error={
              errors[spec.key] && value
                ? (s) => errorOf(key, value, s) ?? errorOf(key, value, errors[spec.key] ?? s)
                : undefined
            }
            mark={
              key === 'barrelLength'
                ? undefined
                : t('Cited default: {source}.', { source: t(citedDefaults[key].source) })
            }
            onChange={(v) => change(key, v)}
          />
        )
      })}
      <Button
        variant="default"
        size={controlSize.row.button}
        w="fit-content"
        disabled={defaultsText(stored) === undefined}
        onClick={reset}
      >
        {t('Reset to cited defaults')}
      </Button>
    </Stack>
  )
}
