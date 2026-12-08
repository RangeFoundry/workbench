import { useLingui } from '@lingui/react'
import { Button, CloseButton, FileButton, NativeSelect, Text } from '@mantine/core'
import type { PressureSensor } from '@rangefoundry/ballistics'
import { useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { controlSize } from '../lib/theme.ts'
import { type MeasuredTrace, sensorNames, traceAccept } from '../lib/trace-sensors.ts'

/** The interior chart's measured trace: a file read in this browser, its sensor position, its removal. */
export function MeasuredTraceControl({
  trace,
  onTrace,
}: {
  trace: MeasuredTrace | undefined
  onTrace: (trace: MeasuredTrace | undefined) => void
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const [error, setError] = useState<string>()
  const read = async (file: File | null) => {
    if (!file) return
    const { readTrace, traceErrorText } = await import('../lib/measured-trace.ts')
    try {
      onTrace(await readTrace(file, trace?.sensor ?? 'breech'))
      setError(undefined)
    } catch (e) {
      setError(traceErrorText(e, t, i18n))
    }
  }
  return (
    <>
      <FileButton onChange={(f) => void read(f)} accept={traceAccept}>
        {(props) => (
          <Button
            {...props}
            size={controlSize.row.button}
            px={8}
            variant="default"
            title={t('A pressure-time file of your own, read in this browser and sent nowhere')}
          >
            {t('Trace')}
          </Button>
        )}
      </FileButton>
      {trace && (
        <>
          <NativeSelect
            size={controlSize.row.input}
            aria-label={t('Sensor location')}
            data={Object.entries(sensorNames).map(([value, name]) => ({ value, label: t(name) }))}
            value={trace.sensor}
            onChange={(e) => onTrace({ ...trace, sensor: e.currentTarget.value as PressureSensor })}
          />
          <CloseButton
            size={controlSize.row.button}
            aria-label={t('Remove the measured trace')}
            onClick={() => onTrace(undefined)}
          />
        </>
      )}
      {error && (
        <Text size="sm" c="var(--error-text)" role="alert">
          {error}
        </Text>
      )}
    </>
  )
}
