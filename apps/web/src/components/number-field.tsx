import { useLingui } from '@lingui/react'
import { ActionIcon, Menu, NumberInput, TextInput, Tooltip, UnstyledButton } from '@mantine/core'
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
import { type ReactNode, useCallback, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import {
  decimalMark,
  localizeNumber,
  type NumberRange,
  type ParsedNumber,
  parseNumber,
} from '../i18n/number.ts'
import { ambiguousMessage } from '../lib/ambiguous-number.ts'
import type { ValueConfidence } from '../lib/confidence.ts'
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
import { tipEvents } from '../lib/theme.ts'
import { type Quantity, twistTyped, type Unit, type UnitSystem } from '../lib/units.ts'
import { ConfidenceMark } from './confidence-mark.tsx'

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

/** For this field only: one click where the quantity has two units, a menu where it has more; the Settings keep the stored units. */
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
      <UnstyledButton
        className="field-unit-switch"
        aria-label={name}
        title={name}
        onClick={() => onPick(id)}
      >
        {unit.symbol}
      </UnstyledButton>
    )
  }
  return (
    <Menu position="bottom-end" withinPortal shadow="sm">
      <Menu.Target>
        <UnstyledButton
          className="field-unit-switch"
          aria-label={t('Unit of {label}: {unit}', { label, unit: unit.symbol })}
        >
          {unit.symbol}
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        {units.map(([id, u]) => (
          <Menu.Item key={id} onClick={() => onPick(id)} aria-current={u === unit || undefined}>
            {u.symbol || '1'}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}

/** The flag a field shows beside its action: an `exceeded` flag stays, any other gives way to the action. */
const flagBeside = (action: unknown, flag: FieldFlag | undefined) =>
  action && flag?.kind !== 'exceeded' ? undefined : flag

/** The flag and the restore action of a field, as icons inside the input. */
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
        <Tooltip
          label={flag.text}
          multiline
          maw={280}
          events={{ hover: true, focus: false, touch: true }}
        >
          <span className={`field-flag field-flag-${flag.kind}`}>
            <Icon
              size={16}
              fill={flag.kind === 'exceeded' ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </span>
        </Tooltip>
      )}
      {action && (
        <Tooltip label={actionText}>
          <ActionIcon
            variant="subtle"
            size={24}
            className="field-action"
            aria-label={actionText}
            onClick={action.onClick}
          >
            <RotateCcw size={16} aria-hidden="true" />
          </ActionIcon>
        </Tooltip>
      )}
    </>
  )
}

/** The icon of a hint, its text the tooltip; the place that shows it gives the text to screen readers. */
export function HintIcon({ hint }: { hint: FieldHint }) {
  const Icon = hintIcons[hint.kind]
  return (
    <Tooltip label={hint.text} multiline maw={280} events={tipEvents}>
      <span className={`field-flag field-flag-${hint.kind}`} data-warning={hint.kind}>
        <Icon size={16} aria-hidden="true" />
      </span>
    </Tooltip>
  )
}

/** The hint at the input's start: the digits end at the box's other edge, so a hint that comes or goes moves nothing. */
const startProps = (hint: FieldHint | undefined) =>
  hint && {
    leftSection: <HintIcon hint={hint} />,
    leftSectionWidth: '1.5rem',
    leftSectionPointerEvents: 'all' as const,
  }

/** The unit shows once, as the field's suffix; the label keeps it for screen readers. */
function fieldLabel(text: string, unit: string): ReactNode {
  if (!unit) return text
  return (
    <>
      {text}
      <span className="visually-hidden"> ({unit})</span>
    </>
  )
}

/** A flag that repeats the help is not said twice; an error (`exceeded`) and a hint lead, as the focused field's help line shows two lines and a long help would hide them. */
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

/** The suffix section: the flag or its action before the unit, so the values stay in one column. */
function endProps({
  marker,
  markers,
  symbol,
  switchable,
  longest,
  q,
  unit,
  label,
  onPick,
}: {
  marker: ReactNode
  /** The icons the marker draws: a flag, an action or both. */
  markers: number
  symbol: string
  switchable: boolean
  longest: number
  q: Quantity
  unit: Unit
  label: string
  onPick: (id: string) => void
}) {
  const interactive = switchable || marker !== undefined
  return {
    rightSection:
      !symbol && !marker ? undefined : (
        <FieldEnd
          marker={marker}
          symbol={symbol}
          switchable={switchable}
          q={q}
          unit={unit}
          label={label}
          onPick={onPick}
        />
      ),
    // a unit switch needs room for its 24 px target beside the text, a marker 1.5rem more, both 0.25rem after the value
    rightSectionWidth: endWidth(switchable, symbol, longest, markers),
    rightSectionPointerEvents: interactive ? ('all' as const) : ('none' as const),
  }
}

/** The classes of a muted default and of a message shown elsewhere. */
const errorProps = (muted: boolean | undefined, hiddenError: boolean | undefined) => ({
  classNames: {
    section: 'field-unit',
    input: muted ? 'field-default' : undefined,
    error: hiddenError ? 'field-error-elsewhere' : undefined,
  },
  // Mantine adds a margin under the input for an error: with the message elsewhere it would grow the field
  styles: hiddenError ? { wrapper: { marginBottom: 0 } } : undefined,
})

/** The width of the suffix: the longest symbol of the quantity, so switching does not change it. */
const endWidth = (switchable: boolean, symbol: string, longest: number, markers: number) =>
  // no icon, one, or a 24 px flag beside the action with the gap between them
  `${0.25 + Math.max(switchable ? 2 : 0, symbol ? 0.75 + 0.5 * (switchable ? longest : symbol.length) : 0) + ([0, 1.5, 3.25][markers] ?? 0)}rem`

/** The flag or its action before the unit: the values stay in one column. */
function FieldEnd({
  marker,
  symbol,
  switchable,
  q,
  unit,
  label,
  onPick,
}: {
  marker: ReactNode
  symbol: string
  switchable: boolean
  q: Quantity
  unit: Unit
  label: string
  onPick: (id: string) => void
}) {
  let suffix: ReactNode = <span aria-hidden="true">{symbol}</span>
  if (!symbol) suffix = null
  else if (switchable) suffix = <UnitSwitch q={q} unit={unit} label={label} onPick={onPick} />
  return (
    <span className="field-end">
      {marker}
      {suffix}
    </span>
  )
}

/** A twist ("1:8" or "8") is text; a field taking negatives is text with the full keyboard (the iOS decimal keypad has no minus key, and a native number input writes the browser's decimal mark, not the language's); under a comma every field is text read by `parseNumber`, as number inputs take the point only from a key press. */
function FieldInput({
  common,
  quantity,
  range,
  text,
  step,
  onText,
  onRefused,
}: {
  common: object
  quantity: Quantity
  range: NumberRange
  text: string
  step: number | undefined
  onText: (text: string, typed: boolean) => void
  onRefused: (p: Extract<ParsedNumber, { kind: 'ambiguous' }>) => void
}) {
  const comma = decimalMark() !== '.'
  const signed = range.min === undefined || range.min < 0
  // a language switch to or from a decimal comma swaps the input: the new one keeps the old one's focus and caret
  const focused = useRef<{ start: number | null; end: number | null }>(undefined)
  const keepFocus = useCallback((el: HTMLInputElement | null) => {
    const was = focused.current
    if (!el) return
    if (was) {
      el.focus()
      // the decimal mark changes its character, not its place; a native number input has no selection
      if (was.start !== null && el.selectionStart !== null) el.setSelectionRange(was.start, was.end)
    }
    return () => {
      focused.current =
        el === document.activeElement
          ? { start: el.selectionStart, end: el.selectionEnd }
          : undefined
    }
  }, [])
  if (quantity === 'twist' || comma || signed)
    return (
      <TextInput
        {...common}
        ref={keepFocus}
        // the decimal keypad of a phone has no minus key: a signed field keeps the full keyboard
        {...(quantity !== 'twist' && !signed && { inputMode: 'decimal' as const })}
        value={text}
        onChange={(e) => onText(e.currentTarget.value, true)}
      />
    )
  return (
    <NumberInput
      {...common}
      ref={keepFocus}
      hideControls
      {...(step !== undefined && { step })}
      clampBehavior="none"
      // Trimming on blur turns the text into a number and calls onChange although nothing was typed.
      trimLeadingZeroesOnBlur={false}
      value={text}
      onChange={(v) => onText(String(v), false)}
      // pasted text is read by `parseNumber`, not by the input's own rule for a lone separator
      onPasteCapture={(e) => {
        // the text the field would hold after a native paste: at the caret, over the selection
        const el = e.currentTarget
        const at = (n: number | null) => n ?? el.value.length
        const after = `${el.value.slice(0, at(el.selectionStart))}${e.clipboardData.getData('text')}${el.value.slice(at(el.selectionEnd))}`
        const p = parseNumber(after, range)
        if (p.kind !== 'number' && p.kind !== 'ambiguous') return
        e.preventDefault()
        e.stopPropagation()
        if (p.kind === 'number') onText(p.text, false)
        else onRefused(p)
      }}
    />
  )
}

const noValue: FieldValue = { text: '', si: undefined }

/** The input's container: the control `beside` it, the input wrapped by `wrap`, and an optional confidence pill `after` it. */
const containerProps = (
  beside: ReactNode,
  wrap: false | ((input: ReactNode) => ReactNode),
  confidence?: ValueConfidence,
) =>
  beside !== undefined || wrap || confidence !== undefined
    ? {
        inputContainer: (input: ReactNode) => (
          <>
            {beside}
            {confidence ? (
              <div className="field-with-confidence">
                {wrap ? wrap(input) : input}
                <ConfidenceMark info={confidence} compact />
              </div>
            ) : wrap ? (
              wrap(input)
            ) : (
              input
            )}
          </>
        ),
      }
    : {}

/** The step down or up for `apply`, none while the field is empty or disabled or the next value is out of bounds. */
function nudgeOf(
  stepper: number | true | undefined,
  si: number | undefined,
  unit: Unit,
  range: NumberRange,
  dir: 1 | -1,
  apply: (next: number) => void,
) {
  const { step } = unit
  if (stepper === undefined || step === undefined || si === undefined) return
  const next = steppedValue(
    unit.fromSi(si),
    stepper === true ? step : unit.fromSi(stepper),
    step,
    dir,
    range,
  )
  return next === undefined ? undefined : () => apply(next)
}

/** Minus and plus beside the input, shown on a phone and under a coarse pointer (globals.css); the new value is announced. */
function Stepper({
  label,
  down,
  up,
  input,
  said,
}: {
  label: string
  down: (() => void) | undefined
  up: (() => void) | undefined
  input: ReactNode
  said: string
}) {
  const { t } = useTranslation()
  return (
    <>
      <ActionIcon
        className="field-step"
        variant="default"
        aria-label={t('Decrease {label}', { label })}
        disabled={!down}
        onClick={down}
      >
        <Minus size={18} aria-hidden="true" />
      </ActionIcon>
      {input}
      <ActionIcon
        className="field-step"
        variant="default"
        aria-label={t('Increase {label}', { label })}
        disabled={!up}
        onClick={up}
      >
        <Plus size={18} aria-hidden="true" />
      </ActionIcon>
      <span className="visually-hidden" role="status">
        {said}
      </span>
    </>
  )
}

/** The unit is part of the label for screen readers; a field taking negatives is a text input, as `NumberInput` defaults to `inputMode="decimal"` and the iOS decimal keypad has no minus key. */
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
  confidence,
}: {
  spec: FieldSpec
  system: UnitSystem
  /** Undefined where the form holds no value for the field: an empty field. */
  value: FieldValue | undefined
  onChange: (value: FieldValue) => void
  onBlur?: () => void
  /** Called on Enter in the field. */
  onEnter?: (() => void) | undefined
  /** `true` marks the field invalid with the message elsewhere; a message naming a unit is a function of the units shown, as `fieldError(spec, value, shown)`. */
  error?: OfShown<string | boolean | undefined>
  /** The message is the field's description for screen readers but not drawn: it stands elsewhere. */
  hiddenError?: boolean
  /** The field's help where it names a unit, in place of `spec.help`. */
  help?: ((shown: UnitSystem) => string) | undefined
  /** Shown under the field after the help, as where a default value comes from. */
  mark?: OfShown<string | undefined>
  /** An icon inside the input, its text the tooltip and part of the field's description for screen readers. */
  flag?: FieldFlag | undefined
  /** An icon at the input's start for a note of the result about this value, its text the tooltip and the start of the field's description. */
  hint?: FieldHint | undefined
  /** An icon button inside the input, as "use seating"; it takes the flag's place, an `exceeded` flag stays beside it. */
  action?: { kind: 'restore'; text: OfShown<string>; onClick: () => void } | undefined
  /** Shown while the field is empty, as the value used instead. */
  placeholder?: string | ((system: UnitSystem) => string | undefined) | undefined
  /** The value is a default: muted text (its source is the `mark`). */
  muted?: boolean
  /** `switch` for this field only, `none` where a column header names it (the designers follow the Settings preset); the label keeps it for screen readers. */
  unit?: 'switch' | 'text' | 'none' | undefined
  /** A control in the field's row before the input, as a choice the value depends on. */
  beside?: ReactNode
  /** Shown but not used now, as the step size of a ladder of one step. */
  disabled?: boolean | undefined
  /** The value is a default nobody typed: the input carries `data-defaulted`. */
  defaulted?: true | undefined
  /** Minus and plus buttons by this step, SI; `true` for the shown unit's step. */
  stepper?: number | true | undefined
  /** Derived confidence pill shown beside the input outside the label. */
  confidence?: ValueConfidence | undefined
}) {
  const value = given ?? noValue
  // the language shown: the field writes its decimal mark and reads text in it
  const { i18n } = useLingui()
  const specLabel = specText(spec.label, i18n)
  // typed text that differs from the value's text (a point under a decimal comma, no number) until the field is left with a value; `text` is the state's text it gave
  const [draft, setDraft] = useState<{ raw: string; text: string }>()
  // a pasted text that could be read two ways, worded where it shows
  const [refused, setRefused] = useState<Extract<ParsedNumber, { kind: 'ambiguous' }>>()
  const [pick, setPick] = useState<UnitPick>()
  const [said, setSaid] = useState('')
  // the field's own unit, held in memory: gone with a change of the Settings or a reload
  if (livePick(pick, system) !== pick) setPick(undefined)
  const shown = pickedSystem(spec.quantity, system, pick)
  const own = shown !== system
  const shownValue = own ? { ...value, text: pickedText(spec.quantity, shown, value, pick) } : value
  const { step } = shown[spec.quantity]
  const range = rangeOf(spec)
  const label = shown[spec.quantity].symbol
  const symbol = unit === 'none' ? '' : label
  const at = <T,>(v: OfShown<T>): T =>
    typeof v === 'function' ? (v as (s: UnitSystem) => T)(shown) : v
  const helpText = help ? help(shown) : spec.help && specText(spec.help, i18n)
  const markText = at(mark)
  const actionText = action && at(action.text)
  const shownFlag = flagBeside(action, flag)
  const markers = (action ? 1 : 0) + (shownFlag ? 1 : 0)
  const marker = markers ? (
    <FieldMarker action={action} actionText={actionText} flag={shownFlag} />
  ) : undefined
  const describedBy = describedByOf(helpText, markText, flag, hint)
  const units = unitList(spec.quantity)
  const switchable = unit === 'switch' && units.length > 1
  const longest = Math.max(...units.map(([, u]) => u.symbol.length))
  const common = {
    label: fieldLabel(specLabel, label),
    description: describedBy,
    // the dense workbench grid hides the description: the label shows it on hover
    labelProps: { title: [helpText, markText].filter(Boolean).join(' ') || undefined },
    required: spec.required,
    disabled: disabled === true,
    placeholder: typeof placeholder === 'function' ? placeholder(shown) : placeholder,
    withAsterisk: false,
    error: refused ? ambiguousMessage(refused, i18n) : at(error),
    onBlur: () => {
      setRefused(undefined)
      if (value.si !== undefined) setDraft(undefined)
      const text = retypedTwist(spec.quantity, shownValue.text, value.si)
      if (text !== undefined && value.si !== undefined) {
        if (pick && own) setPick({ ...pick, typed: { text, si: value.si } })
        else onChange({ text, si: value.si })
      }
      onBlur?.()
    },
    onKeyDown: onEnter && ((e: { key: string }) => e.key === 'Enter' && onEnter()),
    min: spec.min,
    max: spec.max,
    // a note of the result finds the input it concerns by this
    'data-field': spec.key,
    'data-defaulted': defaulted,
    ...startProps(hint),
    ...endProps({
      marker,
      markers,
      symbol,
      switchable,
      longest,
      q: spec.quantity,
      unit: shown[spec.quantity],
      label: specLabel,
      onPick: (id) => {
        setSaid('')
        setPick(pickUnit(spec.quantity, system, id))
      },
    }),
    ...errorProps(muted, hiddenError),
    ...containerProps(
      beside,
      stepper !== undefined &&
        ((input: ReactNode) => (
          <Stepper label={specLabel} down={nudge(-1)} up={nudge(1)} input={input} said={said} />
        )),
      confidence,
    ),
  }
  const change = (raw: string, typed: boolean) => {
    const v = typed
      ? typedFieldValue(spec.quantity, shown, raw, range)
      : fieldValueFromText(spec.quantity, shown, raw)
    setRefused(undefined)
    if (typed) setSaid('')
    setDraft(typed && raw !== localizeNumber(v.text) ? { raw, text: v.text } : undefined)
    if (!own) return onChange(v)
    const next =
      v.si === undefined
        ? { value: v, typed: undefined }
        : pickedTyped(spec.quantity, system, shown, v.text)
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
        // the sentence of the tap: a later unit or language change does not reword a value said
        setSaid(`${specLabel}: ${localizeNumber(String(next))} ${label}`)
      },
    )
  return (
    <FieldInput
      common={common}
      quantity={spec.quantity}
      range={range}
      text={draft?.text === shownValue.text ? draft.raw : localizeNumber(shownValue.text)}
      step={step}
      onText={change}
      onRefused={(p) => {
        setRefused(p)
        setDraft(undefined)
      }}
    />
  )
}
