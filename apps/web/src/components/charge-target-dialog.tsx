import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { VStack } from '@astryxdesign/core/VStack'
import { useLingui } from '@lingui/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { apiFetch } from '../lib/api-fetch.ts'
import {
  answerOf,
  chargeTargetBody,
  checkedRequest,
  type Outcome,
  type TargetKind,
  targetKinds,
  targetNumber,
  targetUnit,
} from '../lib/charge-target.ts'
import { translateMessage } from '../lib/core-messages.ts'
import { powderDesignNote } from '../lib/powder-designs.ts'
import { formatQuantity, msText, withUnit } from '../lib/units.ts'
import englishMessages from '../locales/en/components/charge-target-dialog.json' with { type: 'json' }
import { AppModal } from './app-modal.tsx'
import { useLoad } from './workbench-context.ts'
import { notReached } from './workbench-outcome.ts'

loadEnglish(englishMessages)

const targetLabel = /*i18n*/ { id: 'chargeTarget.target', context: 'charge', message: 'Target' }

type Answer = { request: string } & Outcome

function requestKey(loadRequest: () => { body: object; bulkDensity?: number | undefined }) {
  try {
    const { body, bulkDensity } = loadRequest()
    return JSON.stringify([body, bulkDensity])
  } catch {
    return ''
  }
}

/** Converts the controlled form value to a finite number or null for Astryx NumberInput. */
const numericOrNull = (value: string | number) => {
  const n = typeof value === 'number' ? value : value === '' ? null : Number(value)
  return n !== null && Number.isFinite(n) ? n : null
}

/** Posts the load of the fields as Run does; Apply writes the charge into the field. */
export function ChargeTargetDialog({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { system, cartridge, loadRequest, applyCharge, powderDesign, yourPmax } = useLoad()
  const [kind, setKind] = useState<TargetKind>('peakPressure')
  const [percent, setPercent] = useState(false)
  const [value, setValue] = useState<string | number>('')
  const [pending, setPending] = useState(false)
  const [solved, setAnswer] = useState<Answer | undefined>(undefined)
  const running = useRef<AbortController | null>(null)
  const request = opened ? requestKey(loadRequest) : ''
  const answer = solved?.request === request ? solved : undefined
  const yours = yourPmax !== undefined
  const percentable = kind === 'peakPressure' && (cartridge !== undefined || yours)
  const asPercent = percentable && percent
  const unit = targetUnit(kind, system, asPercent)

  useEffect(() => () => running.current?.abort(), [])

  useEffect(() => {
    reset()
  }, [opened, request])

  function reset() {
    running.current?.abort()
    running.current = null
    setPending(false)
    setAnswer(undefined)
  }

  function change(next: TargetKind) {
    setKind(next)
    setPercent(false)
    setValue('')
    reset()
  }

  async function find() {
    const typed = targetNumber(value)
    const checked = checkedRequest(value, unit, kind, loadRequest)
    if ('text' in checked) {
      setAnswer({ request, kind: 'failed', text: checked.text })
      return
    }
    const req = checked.req
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    setPending(true)
    try {
      const res = await apiFetch('interior/charge-target', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          chargeTargetBody(req.body, req.bulkDensity, {
            kind,
            value: unit.toSi(typed),
            percent: asPercent,
          }),
        ),
        signal: controller.signal,
      })
      const json = await res.json().catch(() => undefined)
      if (controller.signal.aborted) return
      setAnswer({ request, ...answerOf(res, json, kind, system, asPercent) })
    } catch {
      if (!controller.signal.aborted) setAnswer({ request, kind: 'failed', text: (tr) => tr(notReached) })
    } finally {
      if (running.current === controller) setPending(false)
    }
  }

  const found = answer?.kind === 'found' ? answer.body : undefined
  const numVal = numericOrNull(value)
  return (
    <AppModal
      opened={opened}
      onClose={onClose}
      title={i18n._({ id: 'chargeTarget.title', message: 'Charge for a target' })}
      size="sm"
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void find()
        }}
      >
        <VStack gap={3}>
          <Selector
            size="sm"
            label={i18n._(targetLabel)}
            options={targetKinds.map((k) => ({ value: k.value, label: i18n._(k.label) }))}
            value={kind}
            onChange={(v) => v && change(v as TargetKind)}
          />
          <HStack align="end" gap={2}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <NumberInput
                size="sm"
                label={i18n._({ id: 'chargeTarget.value', message: 'Value' })}
                value={numVal}
                units={unit.symbol}
                hasAutoFocus
                onChange={(v) => {
                  if (!Object.is(targetNumber(v), targetNumber(value))) reset()
                  setValue(Number.isFinite(v) ? v : '')
                }}
              />
            </div>
            {percentable && (
              <ToggleButton
                size="sm"
                label={i18n._({ id: 'chargeTarget.percentOfPmax', message: '% of Pmax' })}
                isPressed={percent}
                tooltip={
                  yours
                    ? i18n._({
                        id: 'chargeTarget.percentOfOwnPmax',
                        message: 'Read the value as a percentage of your Pmax',
                      })
                    : i18n._({
                        id: 'chargeTarget.percentOfCipPmax',
                        message: "Read the value as a percentage of the cartridge's CIP Pmax",
                      })
                }
                onPressedChange={(next) => {
                  setPercent(next)
                  setValue('')
                  reset()
                }}
              />
            )}
          </HStack>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={pending}
            label={i18n._({ id: 'chargeTarget.findCharge', message: 'Find charge' })}
          />
        </VStack>
      </form>
      <div aria-live="polite" role="status" style={{ marginTop: 'var(--space-sm)' }}>
        {answer && answer.kind !== 'found' && (
          <div role={answer.kind === 'failed' ? 'alert' : undefined}>
            <Text type="body">{answer.text(t, i18n)}</Text>
          </div>
        )}
        {found && (
          <div data-testid="charge-target-result">
            <VStack gap={2}>
              <Text type="body">
                {i18n._({
                  id: 'chargeTarget.reachesAt',
                  message: 'The simulation reaches the target at about',
                })}{' '}
                <strong data-testid="charge-target-charge">
                  {formatQuantity('charge', system, found.charge)} {system.charge.symbol}
                </strong>{' '}
                {i18n._({ id: 'chargeTarget.notLoadData', message: '(simulation, not load data).' })}
              </Text>
              <Row
                label={i18n._({ id: 'chargeTarget.peakPressure', message: 'Peak pressure' })}
                value={withUnit('pressure', system, found.pressureRange.nominalPressure)}
              />
              <Row
                label={i18n._({ id: 'chargeTarget.pressureRange', message: 'Pressure range' })}
                value={i18n._({
                  id: 'chargeTarget.pressureRangeValue',
                  message: '{low} to {high}',
                  values: {
                    low: formatQuantity('pressure', system, found.pressureRange.lowPressure),
                    high: withUnit('pressure', system, found.pressureRange.highPressure),
                  },
                })}
              />
              <Row
                label={i18n._({ id: 'chargeTarget.muzzleVelocity', message: 'Muzzle velocity' })}
                value={withUnit('velocity', system, found.result.muzzleVelocity)}
              />
              <Row
                label={i18n._({ id: 'chargeTarget.barrelTime', message: 'Barrel time' })}
                value={msText(found.result.barrelTime)}
              />
              {!found.burnoutInBarrel && (
                <Row
                  label={i18n._({ id: 'chargeTarget.burnout', message: 'Burnout' })}
                  value={i18n._({ id: 'chargeTarget.notInBarrel', message: 'not in the barrel' })}
                />
              )}
              {powderDesign && (
                <Text type="supporting" color="secondary">
                  {powderDesignNote(powderDesign.name, i18n)}
                </Text>
              )}
              {found.warnings
                .filter((w) => w.code !== 'noCartridge')
                .map((w) => (
                  <Text key={w.message} type="supporting">
                    {translateMessage(w.message, i18n)}
                  </Text>
                ))}
              <HStack justify="end" gap={2}>
                <Button
                  variant="primary"
                  size="sm"
                  label={i18n._({ id: 'chargeTarget.apply', message: 'Apply' })}
                  tooltip={i18n._({
                    id: 'chargeTarget.applyHelp',
                    message: 'Writes the charge into the charge field',
                  })}
                  onClick={() => {
                    applyCharge(found.charge)
                    onClose()
                  }}
                />
              </HStack>
            </VStack>
          </div>
        )}
      </div>
    </AppModal>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <HStack justify="between" gap={2}>
      <Text type="supporting" color="secondary">
        {label}
      </Text>
      <Text type="supporting">{value}</Text>
    </HStack>
  )
}
