import { Button } from '@astryxdesign/core/Button'
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { InputGroup, InputGroupText } from '@astryxdesign/core/InputGroup'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { useLingui } from '@lingui/react'
import {
  CircleExclamationPoint,
  CircleQuestionMark,
  Database,
  Link,
  Minus,
  PencilLine,
  Plus,
  RotateCcw,
  SquareFunction,
  TriangleExclamationPoint,
} from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useId, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { localizeNumber, type NumberRange, type ParsedNumber, parseNumber } from '../i18n/number.ts'
import { ambiguousMessage } from '../lib/ambiguous-number.ts'
import {
  type FieldSpec,
  type FieldValue,
  fieldValueFromText,
  rangeOf,
  specText,
  steppedValue,
  stepRange,
  typedFieldValue,
} from '../lib/field-spec.ts'
import {
  livePick,
  pickedSystem,
  pickedText,
  pickedTyped,
  pickUnit,
  type UnitPick,
  unitList,
} from '../lib/field-unit.ts'
import { type Quantity, twistTyped, type Unit, type UnitSystem } from '../lib/units.ts'

/** The value follows the seated bullet, is the record's, is above a limit or refused, differs from the record, or is derived by the drawing (the designers). */
export type FieldFlag = {
  kind: 'seating' | 'record' | 'exceeded' | 'changed' | 'derived'
  text: string
}
/** A note of the result that concerns the field's value: a warning, or a message about what the run assumed. */
export type FieldHint = { kind: 'warning' | 'message'; text: string }
const hintIcons = { warning: TriangleExclamationPoint, message: CircleQuestionMark }
/** A text or message that names units: given as a function of the units the field shows. */
type OfShown<T> = T | ((shown: UnitSystem) => T)
const flagIcons = {
  seating: Link,
  record: Database,
  exceeded: CircleExclamationPoint,
  changed: PencilLine,
  derived: SquareFunction,
}

/** For this field only: one click where the quantity has two units, an Astryx DropdownMenu where it has more. */
function UnitSwitch({
  q,
  unit,
  label,
  onPick,
}: {
  q: Quantity
  unit: Unit
  label: string
  onPick: (id: string) => void
}) {
  const { t } = useTranslation()
  const units = unitList(q)
  const [first, second] = units
  if (first && second && units.length === 2) {
    const [id, next] = units.find(([, u]) => u !== unit) ?? first
    // starts with the visible text (WCAG 2.5.3)
    const name = t('{unit}, switch {label} to {next}', {
      unit: unit.symbol,
      label,
      next: next.symbol,
    })
    return (
      <Button variant="secondary" size="sm" label={name} tooltip={name} onClick={() => onPick(id)}>
        {unit.symbol}
      </Button>
    )
  }
  return (
    <DropdownMenu
      placement="below"
      alignment="end"
      hasChevron={false}
      button={{
        variant: 'secondary',
        size: 'sm',
        label: t('Unit of {label}: {unit}', { label, unit: unit.symbol }),
        children: unit.symbol,
      }}
    >
      {units.map(([id, u]) => (
        <DropdownMenuItem key={id} label={u.symbol || '1'} onClick={() => onPick(id)} />
      ))}
    </DropdownMenu>
  )
}

/** The flag a field shows beside its action: an `exceeded` flag stays, any other gives way to the action. */
const flagBeside = (action: unknown, flag: FieldFlag | undefined) =>
  action && flag?.kind !== 'exceeded' ? undefined : flag

/** The flag and the restore action of a field, before its value. */
function FieldMarker({
  action,
  actionText,
  flag,
}: {
  action: { onClick: () => void } | undefined
  actionText: string | undefined
  flag: FieldFlag | undefined
}) {
  const Icon = flag && flagIcons[flag.kind]
  return (
    <>
      {flag && Icon && (
        <Tooltip content={flag.text} focusTrigger="never">
          <span className={`field-flag field-marker field-flag-${flag.kind}`}>
            <Icon size={14} fill={flag.kind === 'exceeded' ? 'currentColor' : 'none'} aria-hidden="true" />
          </span>
        </Tooltip>
      )}
      {action && (
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          label={actionText ?? ''}
          {...(actionText !== undefined && { tooltip: actionText })}
          icon={<RotateCcw size={14} aria-hidden="true" />}
          onClick={action.onClick}
        />
      )}
    </>
  )
}

/** The icon of a hint, its text the tooltip; the place that shows it gives the text to screen readers. */
export function HintIcon({ hint }: { hint: FieldHint }) {
  const Icon = hintIcons[hint.kind]
  return (
    <Tooltip content={hint.text}>
      <span className={`field-flag field-flag-${hint.kind}`} data-warning={hint.kind}>
        <Icon size={14} aria-hidden="true" />
      </span>
    </Tooltip>
  )
}

function DefaultMark() {
  const { t } = useTranslation()
  return (
    <span className="default-mark" aria-hidden="true">
      {t('default')}
    </span>
  )
}

/** A flag that repeats the help is not said twice; an error (`exceeded`) and a hint lead. */
const describedByOf = (
  help: string | undefined,
  mark: string | undefined,
  flag: FieldFlag | undefined,
  hint?: FieldHint,
) => {
  const said = flag?.text === help ? undefined : flag?.text
  const parts = flag?.kind === 'exceeded' ? [said, help, mark] : [help, mark, said]
  return [hint?.text, ...parts].filter(Boolean).join(' ') || undefined
}

/** A twist typed as "8" or "1 in 8" reads "1:8" once the field is left; none when it is as is. */
function retypedTwist(quantity: Quantity, text: string, si: number | undefined) {
  if (quantity !== 'twist' || si === undefined) return
  const typed = twistTyped(text)
  return typed !== undefined && typed !== text ? typed : undefined
}

const noValue: FieldValue = { text: '', si: undefined }
const keyDirs: Record<string, 1 | -1> = { ArrowUp: 1, PageUp: 1, ArrowDown: -1, PageDown: -1 }

/** The step down or up, `times` steps at once, for `apply`; none while empty, disabled or out of bounds. */
function nudgeOf(
  stepper: number | true | undefined,
  si: number | undefined,
  unit: Unit,
  range: NumberRange,
  dir: 1 | -1,
  apply: (next: number) => void,
  times = 1,
) {
  const { step } = unit
  if (stepper === undefined || step === undefined || si === undefined) return
  const next = steppedValue(unit.fromSi(si), times * (stepper === true ? step : unit.fromSi(stepper)), step, dir, range)
  return next === undefined ? undefined : () => apply(next)
}

/** Parses pasted numeric text at the current selection and either accepts or flags ambiguity. */
function handleFieldPaste(
  e: React.ClipboardEvent<HTMLElement>,
  quantity: Quantity,
  range: NumberRange,
  onAccept: (text: string) => void,
  onRefuse: (p: Extract<ParsedNumber, { kind: 'ambiguous' }>) => void,
) {
  if (quantity === 'twist') return
  const el = e.currentTarget as HTMLInputElement
  const atPos = (n: number | null) => n ?? el.value.length
  const after = `${el.value.slice(0, atPos(el.selectionStart))}${e.clipboardData.getData('text')}${el.value.slice(atPos(el.selectionEnd))}`
  const p = parseNumber(after, range)
  if (p.kind !== 'number' && p.kind !== 'ambiguous') return
  e.preventDefault()
  e.stopPropagation()
  if (p.kind === 'number') onAccept(p.text)
  else onRefuse(p)
}

/** Handles Enter and Arrow/Page stepping keys for NumberField. */
function handleFieldKey(
  e: KeyboardEvent<HTMLInputElement>,
  spec: FieldSpec,
  unit: Unit,
  si: number | undefined,
  disabled: boolean | undefined,
  onEnter: (() => void) | undefined,
  apply: (next: string) => void,
) {
  if (e.key === 'Enter') onEnter?.()
  const dir = e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ? undefined : keyDirs[e.key]
  const step =
    dir &&
    spec.quantity !== 'twist' &&
    nudgeOf(
      true,
      disabled ? undefined : si,
      unit,
      stepRange(spec, unit.fromSi),
      dir,
      (next) => apply(String(next)),
      e.key.startsWith('Page') ? 10 : 1,
    )
  if (!step) return
  e.preventDefault()
  step()
}

/** Resolves the Astryx InputStatus for NumberField errors. */
function fieldErrorStatus(hasError: boolean, hiddenError: boolean | undefined, errorMessage: string | undefined) {
  if (!hasError) return
  if (hiddenError || errorMessage === undefined) return { type: 'error' as const }
  return { type: 'error' as const, message: errorMessage }
}

/** Astryx TextInput configured for numeric locale entry with optional unit InputGroup. */
function FieldTextInput({
  inputId,
  spec,
  unit,
  symbol,
  switchable,
  specLabel,
  accessibleLabel,
  disabled,
  placeholderText,
  signed,
  text,
  startNode,
  errorStatus,
  describedBy,
  descId,
  defaulted,
  muted,
  onTextChange,
  onBlur,
  onKeyDown,
  onPasteCapture,
  onPickUnit,
}: {
  inputId: string
  spec: FieldSpec
  unit: Unit
  symbol: string
  switchable: boolean
  specLabel: string
  accessibleLabel: string
  disabled: boolean
  placeholderText: string | undefined
  signed: boolean
  text: string
  startNode: ReactNode
  errorStatus: ReturnType<typeof fieldErrorStatus>
  describedBy: string | undefined
  descId: string
  defaulted: true | undefined
  muted: boolean | undefined
  onTextChange: (next: string) => void
  onBlur: () => void
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void
  onPasteCapture: (e: React.ClipboardEvent<HTMLElement>) => void
  onPickUnit: (id: string) => void
}) {
  const inputEl = (
    <TextInput
      id={inputId}
      size="sm"
      label={accessibleLabel}
      isLabelHidden
      isDisabled={disabled}
      isRequired={Boolean(spec.required)}
      {...(placeholderText !== undefined && { placeholder: placeholderText })}
      {...(spec.quantity !== 'twist' && !signed && { inputMode: 'decimal' as const })}
      value={text}
      {...(startNode !== undefined && { startIcon: startNode })}
      {...(errorStatus !== undefined && { status: errorStatus })}
      statusVariant="detached"
      aria-describedby={describedBy ? descId : undefined}
      data-field={spec.key}
      data-defaulted={defaulted}
      {...(muted && { controlClassName: 'field-default' })}
      onChange={onTextChange}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onPasteCapture={onPasteCapture}
    />
  )
  if (!symbol) return inputEl
  return (
    <InputGroup
      label={accessibleLabel}
      isLabelHidden
      size="sm"
      isDisabled={disabled}
      {...(errorStatus !== undefined && { status: errorStatus })}
    >
      {inputEl}
      <FieldUnitAddon
        symbol={symbol}
        switchable={switchable}
        q={spec.quantity}
        unit={unit}
        label={specLabel}
        onPick={onPickUnit}
      />
    </InputGroup>
  )
}

/** Builds the unit suffix addon (interactive UnitSwitch or static InputGroupText). */
function FieldUnitAddon({
  symbol,
  switchable,
  q,
  unit,
  label,
  onPick,
}: {
  symbol: string
  switchable: boolean
  q: Quantity
  unit: Unit
  label: string
  onPick: (id: string) => void
}) {
  if (!symbol) return null
  if (switchable) return <UnitSwitch q={q} unit={unit} label={label} onPick={onPick} />
  return <InputGroupText>{symbol}</InputGroupText>
}

/** Optional minus/plus Astryx stepper wrapper around the field input. */
function FieldStepperControl({
  stepper,
  specLabel,
  down,
  up,
  said,
  beside,
  children,
}: {
  stepper: number | true | undefined
  specLabel: string
  down: (() => void) | undefined
  up: (() => void) | undefined
  said: string
  beside: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="astryx-field-control">
      {beside}
      {stepper !== undefined && (
        <Button
          variant="secondary"
          size="sm"
          isIconOnly
          label={t('Decrease {label}', { label: specLabel })}
          isDisabled={!down}
          icon={<Minus size={14} aria-hidden="true" />}
          onClick={() => down?.()}
        />
      )}
      <div className="astryx-field-input-wrap">{children}</div>
      {stepper !== undefined && (
        <>
          <Button
            variant="secondary"
            size="sm"
            isIconOnly
            label={t('Increase {label}', { label: specLabel })}
            isDisabled={!up}
            icon={<Plus size={14} aria-hidden="true" />}
            onClick={() => up?.()}
          />
          <span className="visually-hidden" role="status">
            {said}
          </span>
        </>
      )}
    </div>
  )
}

/** Resolves the leading marker/hint cluster for NumberField. */
function fieldStartNode(
  action: { onClick: () => void } | undefined,
  actionText: string | undefined,
  flag: FieldFlag | undefined,
  hint: FieldHint | undefined,
) {
  const shownFlag = flagBeside(action, flag)
  if (!action && !shownFlag && !hint) return
  return (
    <span className="field-start">
      <FieldMarker action={action} actionText={actionText} flag={shownFlag} />
      {hint && <HintIcon hint={hint} />}
    </span>
  )
}

/** Resolves a value that may depend on the currently displayed UnitSystem. */
const resolveShown = <T,>(v: OfShown<T>, shown: UnitSystem): T =>
  typeof v === 'function' ? (v as (s: UnitSystem) => T)(shown) : v

/** Renders the accessible label row with optional visually hidden unit and default marker. */
function FieldLabelRow({
  inputId,
  specLabel,
  label,
  title,
  defaulted,
}: {
  inputId: string
  specLabel: string
  label: string
  title: string | undefined
  defaulted: true | undefined
}) {
  return (
    <label htmlFor={inputId} className="astryx-field-label-row" title={title}>
      <span>
        {specLabel}
        {label && <span className="visually-hidden"> ({label})</span>}
        {defaulted && <DefaultMark />}
      </span>
    </label>
  )
}

/** Astryx-powered numeric field with locale decimal parsing, unit switcher, flags, hints and touch steppers. */
export function NumberField({
  spec,
  system,
  value: given,
  onChange,
  onBlur,
  onEnter,
  error,
  hiddenError,
  help,
  mark,
  flag,
  hint,
  action,
  placeholder,
  muted,
  unit = 'switch',
  beside,
  disabled,
  defaulted,
  stepper,
}: {
  spec: FieldSpec
  system: UnitSystem
  value: FieldValue | undefined
  onChange: (value: FieldValue) => void
  onBlur?: () => void
  onEnter?: (() => void) | undefined
  error?: OfShown<string | boolean | undefined>
  hiddenError?: boolean
  help?: ((shown: UnitSystem) => string) | undefined
  mark?: OfShown<string | undefined>
  flag?: FieldFlag | undefined
  hint?: FieldHint | undefined
  action?: { kind: 'restore'; text: OfShown<string>; onClick: () => void } | undefined
  placeholder?: string | ((system: UnitSystem) => string | undefined) | undefined
  muted?: boolean
  unit?: 'switch' | 'text' | 'none' | undefined
  beside?: ReactNode
  disabled?: boolean | undefined
  defaulted?: true | undefined
  stepper?: number | true | undefined
}) {
  const value = given ?? noValue
  const { i18n } = useLingui()
  const inputId = useId()
  const descId = useId()
  const specLabel = specText(spec.label, i18n)
  const [draft, setDraft] = useState<{ raw: string; text: string }>()
  const [refused, setRefused] = useState<Extract<ParsedNumber, { kind: 'ambiguous' }>>()
  const [pick, setPick] = useState<UnitPick>()
  const [said, setSaid] = useState('')
  if (livePick(pick, system) !== pick) setPick(undefined)
  const shown = pickedSystem(spec.quantity, system, pick)
  const own = shown !== system
  const shownValue = own ? { ...value, text: pickedText(spec.quantity, shown, value, pick) } : value
  const range = rangeOf(spec)
  const label = shown[spec.quantity].symbol
  const symbol = unit === 'none' ? '' : label
  const helpText = help ? help(shown) : spec.help && specText(spec.help, i18n)
  const markText = resolveShown(mark, shown)
  const actionText = action && resolveShown(action.text, shown)
  const describedBy = describedByOf(helpText, markText, flag, hint)
  const switchable = unit === 'switch' && unitList(spec.quantity).length > 1
  const rawError = refused ? ambiguousMessage(refused, i18n) : resolveShown(error, shown)
  const errorStatus = fieldErrorStatus(
    Boolean(rawError),
    hiddenError,
    typeof rawError === 'string' ? rawError : undefined,
  )
  const signed = range.min === undefined || range.min < 0
  const startNode = fieldStartNode(action, actionText, flag, hint)

  const change = (raw: string, typed: boolean) => {
    const v = typed ? typedFieldValue(spec.quantity, shown, raw, range) : fieldValueFromText(spec.quantity, shown, raw)
    setRefused(undefined)
    if (typed) setSaid('')
    setDraft(typed && raw !== localizeNumber(v.text) ? { raw, text: v.text } : undefined)
    if (!own) return onChange(v)
    const next = v.si === undefined ? { value: v, typed: undefined } : pickedTyped(spec.quantity, system, shown, v.text)
    setPick(pick && { ...pick, typed: next.typed })
    onChange(next.value)
  }

  const nudge = (dir: 1 | -1) =>
    nudgeOf(
      stepper,
      disabled ? undefined : value.si,
      shown[spec.quantity],
      stepRange(spec, shown[spec.quantity].fromSi),
      dir,
      (next) => {
        change(String(next), false)
        setSaid(`${specLabel}: ${localizeNumber(String(next))} ${label}`)
      },
    )

  const text = draft?.text === shownValue.text ? draft.raw : localizeNumber(shownValue.text)
  const accessibleLabel = label ? `${specLabel} (${label})` : specLabel
  const placeholderText = resolveShown(placeholder, shown)
  const stepDown = nudge(-1)
  const stepUp = nudge(1)
  const handleBlur = () => {
    setRefused(undefined)
    if (value.si !== undefined) setDraft(undefined)
    const nextText = retypedTwist(spec.quantity, shownValue.text, value.si)
    if (nextText !== undefined && value.si !== undefined) {
      if (pick && own) setPick({ ...pick, typed: { text: nextText, si: value.si } })
      else onChange({ text: nextText, si: value.si })
    }
    onBlur?.()
  }

  return (
    <div
      className="astryx-field-row"
      data-field-row={spec.key}
      data-stepper={stepper !== undefined ? 'true' : undefined}
    >
      <FieldLabelRow
        inputId={inputId}
        specLabel={specLabel}
        label={label}
        title={[helpText, markText].filter(Boolean).join(' ') || undefined}
        defaulted={defaulted}
      />
      <FieldStepperControl
        stepper={stepper}
        specLabel={specLabel}
        down={stepDown}
        up={stepUp}
        said={said}
        beside={beside}
      >
        <FieldTextInput
          inputId={inputId}
          spec={spec}
          unit={shown[spec.quantity]}
          symbol={symbol}
          switchable={switchable}
          specLabel={specLabel}
          accessibleLabel={accessibleLabel}
          disabled={disabled === true}
          placeholderText={placeholderText}
          signed={signed}
          text={text}
          startNode={startNode}
          errorStatus={errorStatus}
          describedBy={describedBy}
          descId={descId}
          defaulted={defaulted}
          muted={muted}
          onTextChange={(next) => change(next, true)}
          onBlur={handleBlur}
          onKeyDown={(e) =>
            handleFieldKey(e, spec, shown[spec.quantity], value.si, disabled, onEnter, (next) => change(next, false))
          }
          onPasteCapture={(e) =>
            handleFieldPaste(
              e,
              spec.quantity,
              range,
              (accepted) => change(accepted, false),
              (p) => {
                setRefused(p)
                setDraft(undefined)
              },
            )
          }
          onPickUnit={(id) => {
            setSaid('')
            setPick(pickUnit(spec.quantity, system, id))
          }}
        />
      </FieldStepperControl>
      {describedBy && (
        <p id={descId} className="astryx-field-help">
          {describedBy}
        </p>
      )}
    </div>
  )
}
