import { NumberInput } from '@astryxdesign/core/NumberInput'
import { useId, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { msg, type Translator } from '../i18n/translate.ts'
import type { FieldSpec, FieldValue } from '../lib/field-spec.ts'
import { hasSensitivity } from '../lib/interior-request.ts'
import {
  type LadderDirection,
  ladderKinds,
  ladderValues,
  maxLadderSteps,
  runKindOf,
  stepsError,
  temperatureLadderBlockReason,
} from '../lib/seating-ladder.ts'
import englishMessages from '../locales/en/components/workbench-ladder-inputs.json' with { type: 'json' }
import { NumberField } from './number-field.tsx'
import { SegmentedRow } from './segmented-row.tsx'
import { useLoad } from './workbench-context.ts'
import { valueWithUnit } from './workbench-field-marks.ts'

loadEnglish(englishMessages)

const stepSize = /*i18n*/ { id: 'workbenchInputs.stepSize', message: 'Step size' }

/** Ladder step size; the charge field is the first step. */
export const ladderSpec = {
  key: 'ladderStep',
  label: stepSize,
  quantity: 'charge',
  required: true,
  min: 0,
} as const satisfies FieldSpec

/** Seating ladder step size, a length; the seating field is the first step. */
export const seatingStepSpec = {
  key: 'seatStep',
  label: stepSize,
  quantity: 'length',
  required: true,
  min: 0,
} as const satisfies FieldSpec

/** Temperature ladder step size, a difference of temperatures; the Powder temperature field is the first step. */
export const temperatureStepSpec = {
  key: 'tempStep',
  label: stepSize,
  quantity: 'temperatureDifference',
  required: true,
  min: 0,
} as const satisfies FieldSpec

/** A link's or file's direction; anything else is up. */
export const directionOf = (v: string | null): LadderDirection => (v === 'down' || v === 'around' ? v : 'up')
export const emptyStep: FieldValue = { text: '', si: undefined }

/** The Powder card's charge ladder: the step count, and with more than one the step size and direction. */
const directions = [
  { value: 'up', label: msg('Up') },
  { value: 'down', label: msg('Down') },
  { value: 'around', label: msg('Around') },
] as const

/** The step size of a ladder: its field, spec and value follow the kind of ladder. */
function StepSizeField() {
  const {
    system,
    ladderSteps,
    ladder,
    ladderError,
    ladderKind,
    seatStep,
    tempStep,
    markChanged,
    setLadderError,
    stepError,
    setLadder,
    setSeatStep,
    setTempStep,
  } = useLoad()
  const spec =
    ladderKind === 'seating' ? seatingStepSpec : ladderKind === 'temperature' ? temperatureStepSpec : ladderSpec
  const value =
    ladderKind === 'seating' ? seatStep.seatStep : ladderKind === 'temperature' ? tempStep.tempStep : ladder.ladderStep
  const setValue = (v: FieldValue) => {
    if (ladderKind === 'seating') setSeatStep({ seatStep: v })
    else if (ladderKind === 'temperature') setTempStep({ tempStep: v })
    else setLadder({ ladderStep: v })
  }
  return (
    <NumberField
      spec={spec}
      system={system}
      value={value}
      disabled={ladderSteps < 2}
      error={ladderError && stepError}
      onBlur={() => setLadderError(stepError())}
      onChange={(v) => {
        markChanged()
        setValue(v)
        if (ladderError) setLadderError(undefined)
      }}
    />
  )
}

/** The ladder's step count via Astryx NumberInput with integer steppers. */
function StepCountInput() {
  const { direction, ladderSteps, markChanged, setLadderSteps, setLadderError, setStepsDraft } = useLoad()
  const { t } = useTranslation()
  const around = direction === 'around'
  const [entryMessage, setEntryMessage] = useState<string>()
  const minSteps = around ? 0 : 1
  const maxSteps = around ? (maxLadderSteps - 1) / 2 : maxLadderSteps
  const shown = around ? (ladderSteps - 1) / 2 : ladderSteps
  return (
    <div className="ladder-steps astryx-field-row">
      <NumberInput
        size="sm"
        label={stepsLabel(around, t)}
        labelTooltip={around ? t('The charge is the middle step.') : t('The charge is step 1.')}
        isIntegerOnly
        hasNumberSteppers
        min={minSteps}
        max={maxSteps}
        step={1}
        value={shown}
        {...(entryMessage !== undefined && { status: { type: 'error' as const, message: entryMessage } })}
        statusVariant="detached"
        onEntryErrorChange={(err) => {
          if (!err) {
            setEntryMessage(undefined)
            setStepsDraft(undefined)
            return
          }
          const raw = err.value ?? err.text
          setStepsDraft(raw)
          setEntryMessage(stepsError(raw, around)?.(t))
        }}
        onChange={(v) => {
          setEntryMessage(undefined)
          setStepsDraft(undefined)
          if (stepsError(v, around)) {
            setEntryMessage(stepsError(v, around)?.(t))
            return
          }
          markChanged()
          setLadderSteps(around ? 2 * v + 1 : v)
          setLadderError(undefined)
        }}
      />
    </div>
  )
}

/** The reason a ladder kind cannot be chosen now, if any. */
function ladderKindReason(
  k: (typeof ladderKinds)[number],
  ladderKind: string,
  powderLabel: string | undefined,
  sensitive: boolean,
  seatingBlock: string | undefined,
  t: Translator['t'],
) {
  if (k.value === ladderKind) return
  if (k.value === 'temperature') return temperatureLadderBlockReason(powderLabel, sensitive)?.(t)
  return k.value === 'seating' ? seatingBlock : undefined
}

/** The ladder kind (charge, seating, temperature), above the steps and their size. */
export function LadderKindChoice() {
  const { ladderKind, seatingBlock, powderLabel, powder, setLadderKind, markChanged, setLadderError } = useLoad()
  const id = useId()
  const { t } = useTranslation()
  return (
    <SegmentedRow
      legend={t('Ladder')}
      name={`${id}-kind`}
      value={ladderKind}
      segments={ladderKinds.map((k) => ({
        value: k.value,
        label: t(k.label),
        reason: ladderKindReason(k, ladderKind, powderLabel, hasSensitivity(powder), seatingBlock, t),
      }))}
      onChange={(v) => {
        markChanged()
        setLadderKind(runKindOf(v))
        setLadderError(undefined)
      }}
    />
  )
}

/** The ladder's direction from the charge, beside its steps: it changes which charges run. */
export function DirectionChoice() {
  const { direction, ladderSteps, markChanged, setLadderSteps, setDirection, setStepsDraft } = useLoad()
  const id = useId()
  const { t } = useTranslation()
  return (
    <SegmentedRow
      legend={t('Direction')}
      name={`${id}-direction`}
      value={direction}
      segments={directions.map((d) => ({ value: d.value, label: t(d.label) }))}
      onChange={(next) => {
        markChanged()
        if (next === 'around' && ladderSteps % 2 === 0) setLadderSteps(ladderSteps + 1)
        setStepsDraft(undefined)
        setDirection(next)
      }}
    />
  )
}

/** The count's label with the range it takes, so it shows before a wrong count does. */
const stepsLabel = (around: boolean, t: Translator['t']) =>
  around
    ? t('Steps each side ({min} to {max})', { min: 0, max: (maxLadderSteps - 1) / 2 })
    : t('Ladder steps ({min} to {max})', { min: 1, max: maxLadderSteps })

export function LadderInputs() {
  return (
    <>
      <StepCountInput />
      <StepSizeField />
    </>
  )
}

/** Under the ladder row: at one step when the step size applies, else the charges a charge ladder runs. */
export function LadderPreview() {
  const { fields, ladder, ladderSteps, ladderKind, direction, system } = useLoad()
  const { t } = useTranslation()
  if (ladderSteps < 2) return <p className="ladder-preview wide">{t('Step size: with 2 or more steps.')}</p>
  const start = fields.charge?.si
  const step = ladder.ladderStep?.si
  if (ladderKind !== 'charge') return null
  if (start === undefined || !step) return <p className="ladder-preview wide">{'\u00a0'}</p>
  const values = ladderValues(start, step, ladderSteps, direction)
  return (
    <p className="ladder-preview wide">
      {t('{from} to {to} in {count} steps', {
        from: valueWithUnit('charge', system, Math.min(...values)),
        to: valueWithUnit('charge', system, Math.max(...values)),
        count: ladderSteps,
      })}
    </p>
  )
}
