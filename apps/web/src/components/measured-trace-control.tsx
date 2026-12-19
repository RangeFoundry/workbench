import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { useLingui } from '@lingui/react'
import type { PressureSensor } from '@rangefoundry/ballistics'
import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { type MeasuredTrace, sensorNames, traceAccept } from '../lib/trace-sensors.ts'

/** The chart data dialog's row for the measured trace using Astryx Button, Selector, and Text. */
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
  const fileInput = useRef<HTMLInputElement>(null)
  const latest = useRef(0)
  const show = (next: MeasuredTrace | undefined) => {
    latest.current++
    setError(undefined)
    onTrace(next)
  }
  const read = async (file: File | null) => {
    if (!file) return
    const id = ++latest.current
    try {
      const { readTrace, traceErrorText } = await import('../lib/measured-trace.ts')
      try {
        const next = await readTrace(file, trace?.sensor ?? 'breech')
        if (id === latest.current) show(next)
      } catch (e) {
        if (id === latest.current) setError(traceErrorText(e, t, i18n))
      }
    } catch {
      if (id === latest.current) setError(t('The file could not be read.'))
    } finally {
      if (fileInput.current) fileInput.current.value = ''
    }
  }
  return (
    <HStack gap={2} wrap="wrap" align="center">
      <input
        ref={fileInput}
        type="file"
        accept={traceAccept}
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void read(e.currentTarget.files?.[0] ?? null)}
      />
      <Button
        size="sm"
        variant="secondary"
        label={t('Open a measured trace')}
        tooltip={t('A pressure-time file of your own, read in this browser and sent nowhere')}
        onClick={() => fileInput.current?.click()}
      />
      {trace && (
        <>
          <Selector
            size="sm"
            label={t('Sensor location')}
            isLabelHidden
            options={Object.entries(sensorNames).map(([value, name]) => ({ value, label: t(name) }))}
            value={trace.sensor}
            onChange={(next) => next && show({ ...trace, sensor: next as PressureSensor })}
          />
          <Button
            size="sm"
            variant="ghost"
            isIconOnly
            label={t('Remove the measured trace')}
            icon={<X size={14} aria-hidden="true" />}
            onClick={() => show(undefined)}
          />
        </>
      )}
      {error && (
        <span role="alert" style={{ color: 'var(--color-text-error)' }}>
          <Text type="supporting">{error}</Text>
        </span>
      )}
    </HStack>
  )
}
