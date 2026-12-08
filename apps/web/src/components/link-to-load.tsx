import { useLingui } from '@lingui/react'
import { Button, NativeSelect, Stack, Text } from '@mantine/core'
import { ladderStepKinds, toSi, userRecord } from '@rangefoundry/schema'
import { useState } from 'react'
import { usePageHost } from '@/platform/page-host.tsx'
import { storedRecords, updateRecord } from '@/platform/user-store.ts'
import { useTranslation } from '../i18n/language.ts'
import { type Attach, attachToStored, type StepKey, savedSteps } from '../lib/ladder-records.ts'
import { storeErrorText } from '../lib/storage-failure-text.ts'
import { controlSize } from '../lib/theme.ts'
import { type UnitSystem, withUnit } from '../lib/units.ts'
import { WordedError } from '../lib/worded-error.ts'
import { AppModal } from './app-modal.tsx'
import { Message } from './states.tsx'
import { useUnits } from './units-settings.tsx'

type Target = { id: string; name: string; steps: { key: StepKey; label: string }[] }

/** The value of a stored step in the units shown. */
function stepText(key: StepKey, system: UnitSystem) {
  const si = toSi(ladderStepKinds[key.kind], key.value)
  return withUnit(
    key.kind === 'charge' ? 'charge' : key.kind === 'seating' ? 'length' : 'temperature',
    system,
    si,
  )
}

/** The id of the load the host has open in the choice. */
const openId = ''

/** Puts a chronograph string or a group into a ladder step of a load: the load open beside it, or a load saved in this browser. */
export function LinkToLoad({ attach, what }: { attach: Attach; what: string }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { system } = useUnits()
  const host = usePageHost()?.rangeTarget
  const [opened, setOpened] = useState(false)
  const [targets, setTargets] = useState<Target[]>()
  const [loadId, setLoadId] = useState<string>()
  const [step, setStep] = useState('0')
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string }>()

  const open = () => {
    setOpened(true)
    setOutcome(undefined)
    storedRecords().then(
      ({ records }) => {
        const saved = records.flatMap((r) =>
          r.kind === 'load'
            ? [
                {
                  id: r.id,
                  name: r.name,
                  steps: savedSteps(r.data).map((key, i) => ({
                    key,
                    label: t('Step {label}, {value}', {
                      label: i + 1,
                      value: stepText(key, system),
                    }),
                  })),
                },
              ]
            : [],
        )
        const all = host ? [{ id: openId, name: host.name, steps: host.steps }, ...saved] : saved
        setTargets(all)
        // a load or a step gone since the last link starts over at the first
        const id = all.some((x) => x.id === loadId) ? loadId : all[0]?.id
        setLoadId(id)
        if (id !== loadId || Number(step) >= (all.find((x) => x.id === id)?.steps.length ?? 0))
          setStep('0')
      },
      (e: unknown) => {
        setTargets([])
        setOutcome({ ok: false, text: storeErrorText(e, t) })
      },
    )
  }
  const target = targets?.find((x) => x.id === loadId)
  const at = target?.steps[Number(step)]

  async function link() {
    if (!target || !at) return
    setBusy(true)
    try {
      if (target.id === openId && host) host.attach(at.key, attach)
      else
        await updateRecord(target.id, (raw) => {
          const found = userRecord.safeParse(raw)
          if (!found.success)
            throw new WordedError((tr) => tr('The stored load is not a valid load.'))
          return userRecord.parse(attachToStored(found.data, at.key, attach, new Date()))
        })
      setOutcome({
        ok: true,
        text: t('{what} is linked to {load}, {step}.', { what, load: target.name, step: at.label }),
      })
    } catch (e) {
      setOutcome({
        ok: false,
        text: t('Not linked: {reason}', {
          reason: e instanceof WordedError ? e.say(t, i18n) : storeErrorText(e, t),
        }),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button
        variant="default"
        size={controlSize.row.button}
        className="link-to-load"
        onClick={open}
      >
        {t('Link to load')}
      </Button>
      <AppModal
        className="step-panel"
        opened={opened}
        onClose={() => setOpened(false)}
        title={t('Link {what} to a load', { what })}
      >
        <Stack gap="sm">
          <Text size="sm">
            {t(
              'The shots go into the range record of the ladder step you pick. They are measured values; the load keeps them apart from the simulation.',
            )}
          </Text>
          {targets?.length === 0 && !outcome && (
            <Text size="sm">
              {t('No load is saved in this browser yet. Save one on the workbench first.')}
            </Text>
          )}
          {targets && targets.length > 0 && (
            <>
              <NativeSelect
                label={t('Load')}
                size={controlSize.bar.input}
                data={targets.map((x) => ({
                  value: x.id,
                  label: x.id === openId ? t('On the workbench: {name}', { name: x.name }) : x.name,
                }))}
                value={loadId ?? ''}
                onChange={(e) => {
                  setLoadId(e.currentTarget.value)
                  setStep('0')
                  setOutcome(undefined)
                }}
              />
              {target && target.steps.length === 0 ? (
                <Text size="sm">
                  {t(
                    'This load has no step to link to. Open it on the workbench and enter its charge first.',
                  )}
                </Text>
              ) : (
                <NativeSelect
                  label={t('Ladder step')}
                  size={controlSize.bar.input}
                  data={(target?.steps ?? []).map((s, i) => ({ value: String(i), label: s.label }))}
                  value={step}
                  onChange={(e) => {
                    setStep(e.currentTarget.value)
                    setOutcome(undefined)
                  }}
                />
              )}
              <Button
                onClick={() => void link()}
                loading={busy}
                disabled={!at || outcome?.ok === true}
              >
                {t('Link')}
              </Button>
            </>
          )}
          {outcome && (
            <Message severity={outcome.ok ? 'info' : 'error'} compact>
              {outcome.text}
            </Message>
          )}
        </Stack>
      </AppModal>
    </>
  )
}
