import { useLingui } from '@lingui/react'
import { Button, CloseButton, FileButton, Group, NativeSelect, Text } from '@mantine/core'
import type { PressureSensor } from '@rangefoundry/ballistics'
import { useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { controlSize } from '../lib/theme.ts'
import { type MeasuredTrace, sensorNames, traceAccept } from '../lib/trace-sensors.ts'

/** The chart data dialog's row for the measured trace: a file read in this browser, its sensor position, its removal. */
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
  // the same file picked again after a fix must read again
  const reset = useRef<() => void>(null)
  const show = (next: MeasuredTrace | undefined) => {
    setError(undefined)
    onTrace(next)
  }
  const read = async (file: File | null) => {
    if (!file) return
    try {
      const { readTrace, traceErrorText } = await import('../lib/measured-trace.ts')
      try {
        show(await readTrace(file, trace?.sensor ?? 'breech'))
      } catch (e) {
        setError(traceErrorText(e, t, i18n))
      }
    } catch {
      setError(t('The file could not be read.'))
    } finally {
      reset.current?.()
    }
  }
  return (
    <Group gap="xs">
      <FileButton onChange={(f) => void read(f)} accept={traceAccept} resetRef={reset}>
        {(props) => (
          <Button
            {...props}
            size={controlSize.row.button}
            variant="default"
            title={t('A pressure-time file of your own, read in this browser and sent nowhere')}
          >
            {t('Open a measured trace')}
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
            onChange={(e) => show({ ...trace, sensor: e.currentTarget.value as PressureSensor })}
          />
          <CloseButton
            aria-label={t('Remove the measured trace')}
            onClick={() => show(undefined)}
          />
        </>
      )}
      {error && (
        <Text size="sm" c="var(--error-text)" role="alert">
          {error}
        </Text>
      )}
    </Group>
  )
}
