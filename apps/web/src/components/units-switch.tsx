import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { useLingui } from '@lingui/react'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/units-switch.json' with { type: 'json' }
import { useUnits } from './units-settings.tsx'

loadEnglish(englishMessages)

/** Metric or US units in one click, keeping custom unit overrides; a metric preset other than the common one stays as it is. */
export function UnitsSwitch() {
  const { choice, choose } = useUnits()
  const { i18n } = useLingui()
  return (
    <SegmentedControl
      size="sm"
      label={i18n._({ id: 'shell.units', message: 'Units' })}
      value={choice.preset === 'us' ? 'us' : 'metric'}
      onChange={(v) =>
        choose({ preset: v === 'us' ? 'us' : 'metric-grains', overrides: choice.overrides }, { saveCustom: false })
      }
    >
      <SegmentedControlItem value="metric" label={i18n._({ id: 'shell.metric', message: 'Metric' })} />
      <SegmentedControlItem value="us" label={i18n._({ id: 'shell.us', message: 'US' })} />
    </SegmentedControl>
  )
}
