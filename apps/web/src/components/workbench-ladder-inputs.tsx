import { NumberInput } from '@mantine/core'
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
      // one step has no size; the line under the row says when it applies
      disabled={ladderSteps < 2}
      // shown once a run or blur found one, and gone as soon as the cause is fixed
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

/** The ladder's step count: a number sets the count at once, so Enter runs it. */
function StepCountInput() {
  const { direction, ladderSteps, stepsDraft, markChanged, setLadderSteps, setLadderError, setStepsDraft } = useLoad()
  const { t } = useTranslation()
  const around = direction === 'around'
  // an empty field is wrong once left; a number out of range at once
  const [left, setLeft] = useState(false)
  const draftError =
    stepsDraft === undefined || (stepsDraft === '' && !left) ? undefined : stepsError(stepsDraft, around)
  return (
    <NumberInput
      className="ladder-steps"
      label={stepsLabel(around, t)}
      labelProps={{ title: around ? t('The charge is the middle step.') : t('The charge is step 1.') }}
      hideControls
      allowDecimal={false}
      // a count out of range stays as typed with its message: no silent clamp
      clampBehavior="none"
      value={stepsDraft ?? (around ? (ladderSteps - 1) / 2 : ladderSteps)}
      error={draftError?.(t)}
      onChange={(v) => {
        setStepsDraft(v)
        setLeft(false)
        if (typeof v !== 'number' || stepsError(v, around)) return
        markChanged()
        setLadderSteps(around ? 2 * v + 1 : v)
        setLadderError(undefined)
      }}
      onBlur={() => {
        setLeft(true)
        if (stepsDraft !== undefined && !stepsError(stepsDraft, around)) setStepsDraft(undefined)
      }}
    />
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
        // around the charge needs an odd count of charges
        if (next === 'around' && ladderSteps % 2 === 0) setLadderSteps(ladderSteps + 1)
        // a typed count belongs to the old direction's way of counting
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
      {/* the state is the number of charges; around the charge the field counts the steps per side */}
      <StepCountInput />
      <StepSizeField />
    </>
  )
}

/** Under the ladder row: at one step when the step size applies, else the charges a charge ladder runs, lowest to highest ("40.0 to 41.2 gr in 5 steps"). */
export function LadderPreview() {
  const { fields, ladder, ladderSteps, ladderKind, direction, system } = useLoad()
  const { t } = useTranslation()
  if (ladderSteps < 2) return <p className="ladder-preview wide">{t('Step size: with 2 or more steps.')}</p>
  const start = fields.charge?.si
  const step = ladder.ladderStep?.si
  if (ladderKind !== 'charge') return null
  // a step size being typed keeps the row, so its message moves no card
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
