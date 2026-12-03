import type { I18n, MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import {
  ActionIcon,
  Anchor,
  Button,
  Loader,
  NumberInput,
  Paper,
  Popover,
  Switch,
  Text,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { boreArea, cylinderGapDischarge } from '@rangefoundry/ballistics'
import { type Bullet, toSi } from '@rangefoundry/schema'
import { Ellipsis } from 'lucide-react'
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import dynamic from '@/platform/dynamic.tsx'
import Link from '@/platform/link.tsx'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { apiFetch } from '../lib/api-fetch.ts'
import type { BulletSummary, CartridgeSummary, PowderSummary } from '../lib/api-types.ts'
import {
  bandCount,
  baseDimensionKeys,
  baseTypeKey,
  boatTailed,
  hollowBased,
  recordBulletValues,
} from '../lib/bullet.ts'
import { fitOf, summaryFitSource } from '../lib/bullet-fit.ts'
import type { BulletRow } from '../lib/bullet-rows.ts'
import { findBullets } from '../lib/bullet-search.ts'
import type { CartridgeRow } from '../lib/cartridge-rows.ts'
import {
  bulletIncomplete,
  completeFirst,
  powderIncomplete,
  shotgunOnly,
} from '../lib/complete-records.ts'
import { heldRefusalText, translateMessage } from '../lib/core-messages.ts'
import { dayText } from '../lib/dates.ts'
import { capacityGuide } from '../lib/docs-url.ts'
import { quickCartridges } from '../lib/examples.ts'
import { fieldError } from '../lib/field-error.ts'
import { type FieldSpec, type FieldValue, siValues, specText } from '../lib/field-spec.ts'
import { type Cylinder, type FirearmRow, gunPicker, landsFor } from '../lib/firearm.ts'
import { type FollowKey, followKeys } from '../lib/input-defaults.ts'
import {
  bulletFields,
  burnFormError,
  interiorFields,
  lengthNeededMessage,
  specFields,
} from '../lib/interior-input.ts'
import { hasSensitivity } from '../lib/interior-request.ts'
import { productLabel } from '../lib/manufacturers.ts'
import { newerFit } from '../lib/powder-designs.ts'
import { loadFitMark, recordMark } from '../lib/powder-record.ts'
import { constructionRows, structureText } from '../lib/record-fields.ts'
import { type SpecKey, typedCaseLength } from '../lib/record-specs.ts'
import {
  type LadderDirection,
  ladderKinds,
  runKindOf,
  temperatureLadderBlockReason,
} from '../lib/seating-ladder.ts'
import { shortcutAriaKeys, shortcutLabel } from '../lib/shortcuts.ts'
import { userBulletRows, userRecordId } from '../lib/sources.ts'
import { cartridgeOptionText } from '../lib/standards.ts'
import { controlSize } from '../lib/theme.ts'
import {
  fixedFieldText,
  formatQuantity,
  inchText,
  lengthText,
  type UnitSystem,
} from '../lib/units.ts'
import { catalogueRef, userRef } from '../lib/variants.ts'
import type { InputPanel } from '../lib/workbench.ts'
import { type DefaultKey, defaultSource } from '../lib/workbench-defaults.ts'
import englishMessages from '../locales/en/components/workbench-inputs.json' with { type: 'json' }
import { AppPopover, popoverWidth } from './app-popover.tsx'
import { BaseFormField } from './bullet-base.tsx'
import { Noted } from './field-table.tsx'
import { LotField } from './load-notes.tsx'
import { NavIcon } from './nav-icons.tsx'
import { type FieldHint, HintIcon, NumberField } from './number-field.tsx'
import { PrimerChoice } from './primer-choice.tsx'
import { RecordSearch, useChooser } from './record-search.tsx'
import { SegmentedRow } from './segmented-row.tsx'
import { useCompleteOnly } from './use-complete-only.ts'
import { useManufacturerNames } from './use-manufacturer-names.ts'
import { useLoad, useResult } from './workbench-context.ts'
import { CartridgeFigure } from './workbench-figure.tsx'
import { isPreviewKey, notReached, type Outcome } from './workbench-outcome.ts'
// oxlint-disable-next-line import/no-cycle -- workbench-results imports Checklist back; moving one of them breaks the cycle
import { BurnFigure } from './workbench-results.tsx'

loadEnglish(englishMessages)

/** Interior fields of each panel, in reading order. */
const panelFields: Record<InputPanel, readonly string[]> = {
  cartridge: ['volume', 'boreDiameter', 'boreArea'],
  bullet: ['bulletMass'],
  powder: ['charge', 'propellantTemperature'],
  firearm: ['travel', 'twist'],
}
/** The Powder panel's collapsed group "Model parameters". */
export const modelFields = [
  'propellantEnergy',
  'gamma',
  'density',
  'covolume',
  'vivacity',
  'exponent',
  'referencePressure',
  'ignitionPressure',
  'startPressure',
  'sebert',
  'formA',
  'formM',
  'formQ',
  'formZ1',
] as const
/** The Gun card's optional throat wear, in its More popover. */
export const firearmMoreFields = ['throatWear'] as const
/** The Powder card's optional leak and bore resistance fields, rows of the card. */
export const powderMoreFields = [
  'leakArea',
  'boreFriction',
  'engravingPressure',
  'engravingLength',
] as const
/** Model parameters a run needs (the burn form and the Sébert factor are optional). */
export const requiredModelKeys: readonly string[] = modelFields.filter((k) =>
  interiorFields.some((f) => f.key === k && 'required' in f && f.required),
)
/** The two-stage burn form fields, checked together. */
const burnFormKeys = ['formA', 'formM', 'formQ', 'formZ1']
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

/** Steps the API accepts at most (`caps.ladderSteps`). */
export const maxLadderSteps = 21
/** A link's or file's direction; anything else is up. */
export const directionOf = (v: string | null): LadderDirection =>
  v === 'down' || v === 'around' ? v : 'up'
export const emptyStep: FieldValue = { text: '', si: undefined }
/** The Gun card's gun weight: not an interior input, it only feeds the free recoil readout. */
export const firearmMassSpec = {
  key: 'firearmMass',
  label: /*i18n*/ { id: 'workbenchInputs.firearmMass', message: 'Gun weight' },
  help: /*i18n*/ {
    id: 'workbenchInputs.firearmMassHelp',
    message: 'With scope and attachments; used only for free recoil.',
  },
  quantity: 'firearmMass',
  positive: true,
} as const satisfies FieldSpec

/** In a window lower than 45em the burn-rate figure takes the cartridge figure's place, which moves to the result tab Cartridge (`FigureTab`); below 75em the columns have no box, one flow in this order with the figure last. Powder ends its column, so the rows that open in it move no card; from 150em Bullet and Powder stand side by side in this order, the DOM's order too, so Tab follows the screen. */
const panelColumns: InputPanel[][] = [
  ['cartridge', 'firearm'],
  ['bullet', 'powder'],
]

/** From 75em the figure stands under the first column, below it after the cards (`panelColumns`). */
const columnsFrame = '(width >= 75em)'
/** A window this high lists the Powder card's model parameters without a click; a lower one keeps them behind one row. */
const tallFrame = '(height >= 62em)'

/** The desktop frame of a window lower than 45em (`panelColumns`). */
export const shortFrame = '(width >= 75em) and (height < 45em)'
const panelTitles: Record<InputPanel, Message> = {
  cartridge: msg('Cartridge'),
  bullet: msg('Bullet'),
  powder: msg('Powder'),
  firearm: msg('Gun'),
}

/** Panel icons, as the sidebar's (`nav-icons.tsx`); the heading names the panel. */
const panelIcon: Record<InputPanel, string> = {
  cartridge: '/cartridges',
  bullet: '/bullets',
  powder: '/powders',
  firearm: '/firearms',
}

function PanelIcon({ panel }: { panel: InputPanel }) {
  return <NavIcon name={panelIcon[panel]} size={18} />
}

/** `g1`, `land`, `groove`: the cartridge-side G1 and chamber-side F and Z of the CIP record, mm. */
export type CartridgeChoice = {
  id: string
  name: string
  g1?: number | undefined
  land?: number | undefined
  groove?: number | undefined
}

/** What the simulation reads, not typed; the unit in its own column, as the fields'. */
const recordRow = (label: string, value: ReactNode, unit?: string) =>
  value != null && (
    <div key={label} className="record-row wide">
      <span>{label}</span>
      <span>{value}</span>
      {unit && <span className="record-unit">{unit}</span>}
    </div>
  )

/** A length in mm as the cards show it: the number in the length unit, inches below 1 as ".3". */
const lengthCell = (system: UnitSystem, mm: number) =>
  inchText(lengthText('diameter', system, toSi('length', mm)), system.length.symbol)

/** The construction on one line: the structure, the full wording on hover; else the wording. */
function constructionCell(c: Bullet['construction'], i18n: I18n) {
  const text = constructionRows(c, i18n)[0]?.text
  const short = c?.structure && structureText(c.structure, i18n)
  return short && short !== text ? <Noted value={short} notes={[text as string]} inline /> : text
}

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
    ladderKind === 'seating'
      ? seatingStepSpec
      : ladderKind === 'temperature'
        ? temperatureStepSpec
        : ladderSpec
  const value =
    ladderKind === 'seating'
      ? seatStep.seatStep
      : ladderKind === 'temperature'
        ? tempStep.tempStep
        : ladder.ladderStep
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
  const {
    direction,
    ladderSteps,
    stepsDraft,
    markChanged,
    setLadderSteps,
    setLadderError,
    setStepsDraft,
  } = useLoad()
  const { t } = useTranslation()
  const around = direction === 'around'
  return (
    <NumberInput
      className="ladder-steps"
      label={around ? t('Steps each side') : t('Ladder steps')}
      labelProps={{ className: 'visually-hidden' }}
      hideControls
      // around, 0 steps each side is the charge alone
      min={around ? 0 : 1}
      max={around ? (maxLadderSteps - 1) / 2 : maxLadderSteps}
      allowDecimal={false}
      clampBehavior="strict"
      value={stepsDraft ?? (around ? (ladderSteps - 1) / 2 : ladderSteps)}
      onChange={(v) => {
        setStepsDraft(v)
        // an empty field keeps the count
        if (typeof v !== 'number') return
        markChanged()
        setLadderSteps(around ? 2 * v + 1 : v)
        setLadderError(undefined)
      }}
      onBlur={() => setStepsDraft(undefined)}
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

/** The ladder kind and direction, once there is more than one step. */
function LadderChoices() {
  const {
    direction,
    ladderSteps,
    ladderKind,
    seatingBlock,
    powderLabel,
    powder,
    setLadderKind,
    markChanged,
    setLadderSteps,
    setLadderError,
    setDirection,
  } = useLoad()
  const id = useId()
  const { t } = useTranslation()
  return (
    <>
      <SegmentedRow
        legend={t('Ladder')}
        name={`${id}-kind`}
        value={ladderKind}
        segments={ladderKinds.map((k) => ({
          value: k.value,
          label: t(k.label),
          reason: ladderKindReason(
            k,
            ladderKind,
            powderLabel,
            hasSensitivity(powder),
            seatingBlock,
            t,
          ),
        }))}
        onChange={(v) => {
          markChanged()
          setLadderKind(runKindOf(v))
          setLadderError(undefined)
        }}
      />
      <SegmentedRow
        legend={t('Direction')}
        name={`${id}-direction`}
        value={direction}
        segments={directions.map((d) => ({ value: d.value, label: t(d.label) }))}
        onChange={(next) => {
          markChanged()
          // around the charge needs an odd count of charges
          if (next === 'around' && ladderSteps % 2 === 0) setLadderSteps(ladderSteps + 1)
          setDirection(next)
        }}
      />
    </>
  )
}

function LadderInputs() {
  const { direction, ladderSteps } = useLoad()
  const { t } = useTranslation()
  const stepsLabel = direction === 'around' ? t('Steps each side') : t('Ladder steps')
  return (
    <>
      {/* the count and, with more than one step, the step size in one row of one unit */}
      <div className="pair-row wide">
        <span
          aria-hidden="true"
          title={
            direction === 'around'
              ? t('The charge is the middle step.')
              : t('The charge is step 1.')
          }
        >
          {/* around, the longer label alone fits the row */}
          {direction === 'around' ? stepsLabel : t('Ladder steps, size')}
        </span>
        {/* the state is the number of charges; around the charge the field counts the steps per side */}
        <StepCountInput />
        {ladderSteps > 1 && <StepSizeField />}
      </div>
      {ladderSteps > 1 && <LadderChoices />}
    </>
  )
}

/** What a run still needs, in the order of the cards; `next` is the first open step. */
export function Checklist({
  todo,
  next,
}: {
  todo: { label: MessageDescriptor; done: boolean; value?: string | undefined }[]
  next: number
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  return (
    <section aria-labelledby="next-steps" className="next-steps">
      <h2 id="next-steps">{t('Before the first run')}</h2>
      <ol>
        {todo.map((s, i) => (
          <li key={s.label.id} data-done={s.done || undefined} data-next={i === next || undefined}>
            <span aria-hidden="true">{s.done ? '✓' : i + 1}</span> {i18n._(s.label)}
            {s.value && <span className="next-steps-value">: {s.value}</span>}
            {i === next && <span className="visually-hidden"> {t('(next)')}</span>}
          </li>
        ))}
      </ol>
      <p>
        {next === -1
          ? t('Ready: press Run simulation or {shortcut}.', { shortcut: shortcutLabel('run') })
          : t('Run simulation needs every step.')}
      </p>
    </section>
  )
}

/** A new load with nothing chosen or typed: the start card replaces the cards. `onAct` hears a click or key in the card. */
export function StartCard({ onAct }: { onAct?: () => void }) {
  const { chooseCartridge: onCartridge, setByHand } = useLoad()
  const { t } = useTranslation()
  return (
    <Paper
      component="section"
      withBorder
      className="start-card"
      aria-labelledby="start-title"
      onClickCapture={onAct}
      onKeyDownCapture={onAct}
    >
      <h2 id="start-title">{t('Start a load')}</h2>
      <p>{t('Step 1: choose the cartridge.')}</p>
      <CardPicker panel="cartridge" />
      <p className="start-label">{t('Common cartridges')}</p>
      <div className="start-picks">
        {quickCartridges.map((c) => (
          <Button
            key={c.id}
            variant="default"
            size={controlSize.row.button}
            onClick={() => onCartridge(c)}
          >
            {c.name}
          </Button>
        ))}
      </div>
      <div className="start-actions">
        <Button variant="subtle" onClick={() => setByHand(true)}>
          {t('Enter values by hand')}
        </Button>
      </div>
      <p className="start-label">{t('A saved load opens from Open in the page bar.')}</p>
    </Paper>
  )
}

/** The input cards Cartridge, Bullet, Gun, Powder with the figure, and the Run bar. */
export function InputCards() {
  const {
    inputs,
    more,
    setMore,
    nextPanel,
    pending,
    cartridge,
    cartridgeDesign,
    bullet,
    bulletDesign,
    powder,
    firearm,
    linkedBullet,
    linkedPowder,
  } = useLoad()
  // the server and the first render lay out a tall window; a low one swaps the figure once mounted
  const { t } = useTranslation()
  const short = useMediaQuery(shortFrame, false) ?? false
  const columns = useMediaQuery(columnsFrame, false) ?? false
  const [figureCard, setFigureCard] = useState<HTMLDivElement | null>(null)
  const { figureTab } = useLoad()
  /** The card's record is chosen: the head shows its name as text. */
  const chosen: Record<InputPanel, boolean> = {
    cartridge: !!(cartridge || cartridgeDesign),
    bullet: !!(bullet || bulletDesign || linkedBullet?.name),
    powder: !!(powder || linkedPowder?.name),
    firearm: !!firearm,
  }
  // in the DOM where it shows, so the tab order follows the screen
  const figure = short ? <BurnFigure /> : <div ref={setFigureCard} className="figure-host" />
  return (
    <form ref={inputs} noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('Load')}>
      {/* fixed cards: icon and title in the heading, the record in its picker */}
      <div className="panels">
        {panelColumns.map((column, i) => (
          <div key={column.join()} className="panel-column">
            {column.map((p) => (
              <Paper
                key={p}
                component="section"
                withBorder
                className="panel"
                data-panel={p}
                aria-labelledby={`panel-${p}`}
                data-next={p === nextPanel || undefined}
              >
                <div className="panel-head" data-chosen={chosen[p] || undefined}>
                  <PanelIcon panel={p} />
                  {/* the title, then the record's name in its search field */}
                  <h2 id={`panel-${p}`} className="panel-title">
                    {t(panelTitles[p])}
                  </h2>
                  <CardPicker panel={p} />
                  {morePanels.includes(p) && (
                    <AppPopover
                      opened={more === p}
                      onChange={(o) => setMore(o ? p : undefined)}
                      position="bottom-end"
                      width={popoverWidth.fields}
                      keepMounted
                      trapFocus
                    >
                      <Popover.Target>
                        <ActionIcon
                          size={controlSize.row.icon}
                          variant="subtle"
                          color="gray"
                          aria-label={t('More of {panel}', { panel: t(panelTitles[p]) })}
                          aria-expanded={more === p}
                          onClick={() => setMore(more === p ? undefined : p)}
                        >
                          <Ellipsis size={18} strokeWidth={2.25} aria-hidden="true" />
                        </ActionIcon>
                      </Popover.Target>
                      <Popover.Dropdown>
                        <div className="panel-fields more-fields" data-panel={p}>
                          <CardMore panel={p} />
                        </div>
                      </Popover.Dropdown>
                    </AppPopover>
                  )}
                </div>
                <CardBody panel={p} />
              </Paper>
            ))}
            {i === 0 && columns && figure}
          </div>
        ))}
        {!columns && figure}
      </div>
      <LoadFigure host={short ? figureTab : figureCard} />
      <div className="run-bar">
        <RunButton />
        <span className="run-hint">{t('or {shortcut}', { shortcut: shortcutLabel('run') })}</span>
        {pending && <Loader size="xs" aria-hidden="true" />}
      </div>
    </form>
  )
}

/** The Cartridge card's last row: the choices that depend on the cartridge, one click away; brass and capacity record go in the `choices` slot. */
function KeepingRow() {
  const { primerId, primerDefault, setPrimerChoice, system } = useLoad()
  const { t } = useTranslation()
  return (
    <details
      className="keeping wide"
      // the choices float above the row: from a row at the top of a scrolled panel they open out of view
      onToggle={(e) => {
        if (e.currentTarget.open)
          e.currentTarget.lastElementChild?.scrollIntoView({ block: 'nearest' })
      }}
    >
      <summary>{t('Primer, brass, lots')}</summary>
      <div className="keeping-fields">
        <PrimerChoice
          id={primerId}
          generic={primerDefault}
          onChange={setPrimerChoice}
          system={system}
        />
        <LotField lot="primer" />
        <SeatingSlot name="choices" />
      </div>
    </details>
  )
}

/** The seating preview's slots in the cards. */
export const seatingSlotNames = ['cartridge', 'gun', 'choices', 'more', 'moreValues'] as const
export type SeatingSlotName = (typeof seatingSlotNames)[number]

/** `cartridge` holds capacity and seating, `gun` the barrel length, `choices` the brass and capacity records, `more` the notes, `moreValues` a `dl` of further values. */
function SeatingSlot({ name }: { name: SeatingSlotName }) {
  const { slotRefs } = useLoad()
  if (name === 'moreValues') return <dl ref={slotRefs[name]} className="seating-more wide" />
  if (name === 'choices') return <div ref={slotRefs[name]} className="keeping-slot" />
  return <div ref={slotRefs[name]} className="seating-slot wide" />
}

/** The Powder card lists its rarely needed rows itself. */
const morePanels: readonly InputPanel[] = ['cartridge', 'bullet', 'firearm']

type LoadValues = ReturnType<typeof useLoad>
type InteriorSpec = (typeof interiorFields)[number]

/** What an optional empty field stands for. */
function fieldPlaceholder(
  key: string,
  quantity: InteriorSpec['quantity'],
  fromRecord: number | undefined,
  boreDiameter: number | undefined,
  bore: {
    cartridgeBoreArea: LoadValues['cartridgeBoreArea']
    grooveDiameter: LoadValues['grooveDiameter']
  },
  t: Translator['t'],
) {
  if (key === 'boreArea' && boreDiameter)
    return (s: UnitSystem) =>
      formatQuantity(
        'area',
        s,
        boreArea({
          area: bore.cartridgeBoreArea,
          boreDiameter: boreDiameter ?? 0,
          grooveDiameter: bore.grooveDiameter,
        }),
      )
  if (key === 'sebert') return 'Lagrange'
  if (key.startsWith('form')) return t('constant')
  if (fromRecord !== undefined) return (s: UnitSystem) => formatQuantity(quantity, s, fromRecord)
  return
}

/** The note of a field that holds a Settings or cited default. */
function defaultMark(key: string, defaults: LoadValues['defaults'], t: Translator['t']) {
  return t('Default: {source}.', { source: defaultSource(key as DefaultKey, defaults, t) })
}

/** A value of a field with its unit, as a mark or an action text names it. */
const valueWithUnit = (quantity: FieldSpec['quantity'], s: UnitSystem, si: number) =>
  [formatQuantity(quantity, s, si), s[quantity].symbol].filter(Boolean).join(' ')

/** The restore action of a field changed over its record's value: the record's value comes back. */
function changeAction(
  spec: Pick<FieldSpec, 'key' | 'label' | 'quantity'>,
  from: number | undefined,
  resetKeys: LoadValues['resetKeys'],
  t: Translator['t'],
  i18n: I18n,
) {
  if (from === undefined) return
  return {
    kind: 'restore' as const,
    text: (s: UnitSystem) =>
      t('Reset {label} to the record value {value}', {
        label: specText(spec.label, i18n),
        value: valueWithUnit(spec.quantity, s, from),
      }),
    onClick: () => resetKeys([spec.key]),
  }
}

type LoadFieldMarkArgs = {
  key: string
  spec: InteriorSpec
  fields: LoadValues['fields']
  defaulted: LoadValues['defaulted']
  defaults: LoadValues['defaults']
  given: ReturnType<LoadValues['defaultOf']>
  fromRecord: number | undefined
  powder: LoadValues['powder']
  powderDesign: LoadValues['powderDesign']
  origin: LoadValues['origin']
  /** The record's value where the user changed it. */
  changed: number | undefined
  i18n: I18n
}

/** The mark of a field in the units it shows: where its value comes from. */
function loadFieldMark(
  s: UnitSystem,
  {
    key,
    spec,
    fields,
    defaulted,
    defaults,
    given,
    fromRecord,
    powder,
    powderDesign,
    origin,
    changed,
    i18n,
  }: LoadFieldMarkArgs,
  t: Translator['t'],
) {
  // a default that follows the load (`input-defaults.ts`) says where its value comes from now
  if (given?.fromFirearm)
    return given.record === undefined
      ? t('From {source}.', { source: given.source })
      : t('From {source}. The cartridge record gives {value}.', {
          source: given.source,
          value: valueWithUnit(spec.quantity, s, given.record),
        })
  if (given) return t('Default: {source}.', { source: given.source })
  if (defaulted.has(key)) return defaultMark(key, defaults, t)
  if (fromRecord !== undefined)
    return fields[key]?.si === undefined
      ? t("From the powder record's bore-resistance law. A typed value replaces it.")
      : t('Typed. The powder record gives {value} {unit}.', {
          value: formatQuantity(spec.quantity, s, fromRecord),
          unit: s[spec.quantity].symbol,
        })
  return (
    (powder &&
      origin &&
      recordMark(
        powder,
        origin,
        key,
        fields[key]?.si,
        (si) => valueWithUnit(spec.quantity, s, si),
        powderDesign ? 'user design' : 'record',
        i18n,
        loadFitMark(powderDesign, origin, siValues(fields), s, dayText, i18n),
      )) ||
    (changed === undefined
      ? undefined
      : t('Changed from the record value {value}.', {
          value: valueWithUnit(spec.quantity, s, changed),
        }))
  )
}

/** The shown run's peak pressure travel, m, where its cylinder gap leak opened before it: the peak holds the gap's relief. */
function gapReliefPeak(outcome: Outcome | undefined) {
  if (outcome?.kind !== 'ok' || !outcome.printed.gapLeak) return
  const opens = outcome.load.leakage?.area[0]?.travel
  const peak = outcome.body.result.maxPressureTravel
  return opens !== undefined && opens < peak ? peak : undefined
}

/** The leak area at a revolver: the firearm's cylinder gap leaks from where the bullet leaves the cylinder, a typed constant area from travel 0 instead. */
function leakAreaMark(
  s: UnitSystem,
  o: {
    typed: boolean
    gun: { revolver: boolean; cylinder?: Cylinder | undefined } | undefined
    seated: LoadValues['seated']
    /** The Travel to the muzzle field, m. */
    travel: number | undefined
    /** The shown run's peak pressure travel, m, when its gap leak opened before it. */
    reliefPeak: number | undefined
  },
  t: Translator['t'],
) {
  const { typed, gun, seated, travel, reliefPeak } = o
  if (!gun?.revolver) return
  const gap = gun.cylinder?.gap
  if (typed)
    return gap
      ? t(
          'A constant leak area leaks from the start of travel, before the bullet leaves the cylinder, and replaces the cylinder gap of the firearm: the simulated pressure can come out too low. Empty the field to take the cylinder gap of the firearm.',
        )
      : t(
          'A constant leak area leaks from the start of travel, before the bullet leaves the cylinder: the simulated pressure can come out too low. Enter the cylinder gap in the firearm and empty this field to leak from where the bullet leaves the cylinder.',
        )
  if (!gap) return
  const c = seated.cylinder
  if (!c)
    return t(
      'The cylinder gap of the firearm leaks only with a bullet seated in the Cartridge card; without one, no leak.',
    )
  const gapText = valueWithUnit('length', s, c.gap)
  // as `cylinderGapLeakage`: no leak unless the base crosses the whole gap before the muzzle
  if (travel !== undefined && !(c.exit + c.gap < travel))
    return t(
      'The bullet base does not cross the cylinder gap of the firearm {gap} before the muzzle at this travel: no leak.',
      { gap: gapText },
    )
  const leak = t(
    'From the cylinder gap of the firearm {gap}: pi × bore diameter × gap, opening as the bullet base leaves the cylinder at {exit} of travel, discharge coefficient {cd}.',
    { gap: gapText, exit: valueWithUnit('length', s, c.exit), cd: cylinderGapDischarge },
  )
  if (reliefPeak === undefined) return leak
  const relief = t(
    'The gap opened before the simulated peak pressure at {peak} of travel, so the peak includes its relief. The cylinder face is taken at the larger of cartridge L6 and the COAL: a longer cylinder opens the gap later and keeps the peak higher.',
    { peak: valueWithUnit('length', s, reliefPeak) },
  )
  return `${leak} ${relief}`
}

/** The flag of a field that holds the seated bullet's value. */
function seatingFlag(
  key: string,
  seated: LoadValues['seated'],
  previewed: LoadValues['previewed'],
  fields: LoadValues['fields'],
  sources: LoadValues['seatedSources'],
  t: Translator['t'],
) {
  if (!isPreviewKey(key) || seated[key] === undefined || previewed[key] === undefined) return
  if (fields[key]?.si !== previewed[key]) return
  return {
    kind: 'seating' as const,
    text: t('{source} A typed value replaces it; an emptied field follows it again.', {
      source: sources[key] ?? t('Approximate, from the seated bullet in the Cartridge card.'),
    }),
  }
}

/** The action of a field that holds another value than the seated bullet's: use it again. */
function seatingAction(
  key: string,
  spec: InteriorSpec,
  seated: LoadValues['seated'],
  previewed: LoadValues['previewed'],
  fields: LoadValues['fields'],
  takeSeated: LoadValues['takeSeated'],
  t: Translator['t'],
  i18n: I18n,
) {
  if (!isPreviewKey(key) || seated[key] === undefined || fields[key]?.si === previewed[key]) return
  return {
    kind: 'restore' as const,
    text: (s: UnitSystem) =>
      t('Use seating: {label} {value} {unit} from the seated bullet, and follow it again', {
        label: specText(spec.label, i18n),
        value: formatQuantity(spec.quantity, s, seated[key] as number),
        unit: s[spec.quantity].symbol,
      }),
    onClick: () => takeSeated(key),
  }
}

/** The notes of the shown result about one input, as its hint. */
function useFieldHint(field: string): FieldHint | undefined {
  const notes = useResult().resultNotes?.filter((n) => n.field === field) ?? []
  if (notes.length === 0) return
  return {
    kind: notes.some((n) => n.kind === 'warning') ? 'warning' : 'message',
    text: notes.map((n) => n.line).join(' '),
  }
}

/** The name of the Model parameters row, with the hint of the notes about the model. */
function ModelName() {
  const { t } = useTranslation()
  const hint = useFieldHint('model')
  return (
    <span>
      {t('Model parameters')}
      {hint && <HintIcon hint={hint} />}
      {hint && <span className="visually-hidden">{hint.text}</span>}
    </span>
  )
}

/** One interior field of the load, with its marks, flag, hint, restore action and error. */
function LoadField({ name: key }: { name: string }) {
  const {
    form,
    fields,
    system,
    defaulted,
    defaultOf,
    defaults,
    grooveDiameter,
    cartridgeBoreArea,
    setFollowed,
    powder,
    powderDesign,
    origin,
    seated,
    seatedSources,
    previewed,
    takeSeated,
    follow,
    markChanged,
    setDefaulted,
    markTyped,
    printing,
    printMedia,
    recordBore,
    changes,
    resetKeys,
    firearmList,
    firearm,
    outcome,
    refusals,
  } = useLoad()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const hint = useFieldHint(key)
  const spec = interiorFields.find((s) => s.key === key)
  if (!spec) throw new Error(`no field ${key}`)
  const gun = firearmList.find((f) => f.id === firearm)?.data
  const props = form.getInputProps(key)
  const value = fields[key]
  /** The default this field holds, with where it comes from (`input-defaults.ts`). */
  const given = defaultOf(key)
  const followable = (followKeys as readonly string[]).includes(key)
  /** What the powder record's bore-resistance law gives this field, SI. */
  const fromRecord = recordBore?.[key as keyof typeof recordBore]
  return (
    <NumberField
      spec={spec}
      system={system}
      // print writes inches below 1 as the readouts do, ".3"; the field keeps its text
      value={
        (printing || printMedia) && value
          ? { ...value, text: inchText(value.text, system[spec.quantity].symbol) }
          : value
      }
      placeholder={fieldPlaceholder(
        key,
        spec.quantity,
        fromRecord,
        fields.boreDiameter?.si,
        { cartridgeBoreArea, grooveDiameter },
        t,
      )}
      muted={given !== undefined && !given.fromFirearm}
      // texts naming a unit follow the units the field shows
      mark={(s) =>
        (key === 'leakArea'
          ? leakAreaMark(
              s,
              {
                typed: value?.si !== undefined,
                gun,
                seated,
                travel: fields.travel?.si,
                reliefPeak: gapReliefPeak(outcome),
              },
              t,
            )
          : undefined) ??
        loadFieldMark(
          s,
          {
            key,
            spec,
            fields,
            defaulted,
            defaults,
            given,
            fromRecord,
            powder,
            powderDesign,
            origin,
            changed: changes[key],
            i18n,
          },
          t,
        )
      }
      // in the units the field shows, so a unit switch rewrites a shown message
      error={
        props.error &&
        ((s) =>
          fieldError(spec, fields[key], s, i18n) ??
          burnFormError(siValues(fields), key, t) ??
          // a message a run set, as the engraving values needing each other
          (typeof props.error === 'string'
            ? translateMessage(heldRefusalText(props.error, refusals[key]), i18n)
            : undefined))
      }
      flag={seatingFlag(key, seated, previewed, fields, seatedSources, t)}
      hint={hint}
      action={
        seatingAction(key, spec, seated, previewed, fields, takeSeated, t, i18n) ??
        changeAction(spec, changes[key], resetKeys, t, i18n)
      }
      onBlur={() => {
        // an emptied field takes its default again
        if (followable && !fields[key]?.text.trim())
          setFollowed((s) => new Set([...s, key as FollowKey]))
        // an emptied volume or travel follows the seated bullet again
        if (key in seated && !fields[key]?.text.trim()) {
          follow(seated)
          form.clearFieldError(key)
        } else props.onBlur()
      }}
      onChange={(value) => {
        markChanged()
        if (defaulted.has(key)) setDefaulted((s) => new Set([...s].filter((k) => k !== key)))
        if (followable) setFollowed((s) => new Set([...s].filter((k) => k !== key)))
        markTyped(key)
        form.setFieldValue(key, value)
        // once a field shows an error it is checked on each change; a burn form value checks the other three
        for (const k of key.startsWith('form') ? burnFormKeys : [key])
          if (form.errors[k]) form.validateField(k)
      }}
    />
  )
}

const fieldsOf = (keys: readonly string[]) => keys.map((k) => <LoadField key={k} name={k} />)

type BulletKey = (typeof bulletFields)[number]['key']

/** Muted until the user types over it, an emptied field gives the record's value again; a BC of a record with several bands has no single value, so the field is empty until one replaces them. */
function BulletValueField({ name: key }: { name: BulletKey }) {
  const {
    system,
    bulletRecord,
    typedBulletFields,
    setTypedBullet,
    markChanged,
    printing,
    printMedia,
    changes,
    resetKeys,
    lengthAsked,
    lengthNeeded,
  } = useLoad()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const hint = useFieldHint(key)
  const spec = bulletFields.find((s) => s.key === key)
  if (!spec) throw new Error(`no field ${key}`)
  const typed = typedBulletFields[key]
  const recorded = recordBulletValues(bulletRecord)[key]
  const value =
    typed ??
    (recorded === undefined
      ? undefined
      : { text: fixedFieldText(spec.quantity, system, recorded), si: recorded })
  const model = key === 'bulletBcG1' ? 'G1' : key === 'bulletBcG7' ? 'G7' : undefined
  const bands = model ? bandCount(bulletRecord, model) : 0
  return (
    <NumberField
      spec={spec}
      system={system}
      value={
        (printing || printMedia) && value
          ? { ...value, text: inchText(value.text, system[spec.quantity].symbol) }
          : value
      }
      placeholder={bands > 1 ? t('{count} bands', { count: bands }) : undefined}
      muted={typed === undefined}
      hint={hint}
      error={
        typed?.text.trim()
          ? (s) => fieldError(spec, typed, s, i18n)
          : lengthAsked && lengthNeeded === key
            ? t(lengthNeededMessage)
            : undefined
      }
      mark={(s) =>
        changes[key] === undefined
          ? missingValueMark(bulletRecord, value === undefined, t)
          : t('Changed from the record value {value}.', {
              value: valueWithUnit(spec.quantity, s, changes[key]),
            })
      }
      action={changeAction(spec, changes[key], resetKeys, t, i18n)}
      onChange={(v) => {
        markChanged()
        setTypedBullet((f) => ({ ...f, [key]: v }))
      }}
      // an emptied field follows the record again once it is left
      onBlur={() =>
        setTypedBullet((f) => {
          if (f[key]?.text.trim() !== '') return f
          const { [key]: _, ...rest } = f
          return rest
        })
      }
    />
  )
}

/** Muted until typed, an emptied field gives the record's value again; a typed Pmax is the user's own limit, no CIP value. */
function SpecValueField({ name: key }: { name: SpecKey }) {
  const {
    system,
    recordSpecs,
    typedSpecFields,
    setTypedSpec,
    markChanged,
    printing,
    printMedia,
    changes,
    resetKeys,
    caseLengthBrass,
  } = useLoad()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const spec = specFields.find((s) => s.key === key)
  if (!spec) throw new Error(`no field ${key}`)
  const typed = typedSpecFields[key]
  const recorded = recordSpecs[key]
  const value =
    typed ??
    (recorded === undefined
      ? undefined
      : { text: fixedFieldText(spec.quantity, system, recorded), si: recorded })
  return (
    <NumberField
      spec={spec}
      system={system}
      value={
        (printing || printMedia) && value
          ? { ...value, text: inchText(value.text, system[spec.quantity].symbol) }
          : value
      }
      muted={typed === undefined}
      error={typed?.text.trim() ? (s) => fieldError(spec, typed, s, i18n) : undefined}
      mark={(s) =>
        changes[key] === undefined
          ? brassMark(key, typed === undefined ? caseLengthBrass : undefined, s, t)
          : t('Changed from the record value {value}.', {
              value: valueWithUnit(spec.quantity, s, changes[key]),
            })
      }
      action={changeAction(spec, changes[key], resetKeys, t, i18n)}
      onChange={(v) => {
        markChanged()
        setTypedSpec((f) => ({ ...f, [key]: v }))
      }}
      // an emptied field follows the record again once it is left
      onBlur={() =>
        setTypedSpec((f) => {
          if (f[key]?.text.trim() !== '') return f
          const { [key]: _, ...rest } = f
          return rest
        })
      }
    />
  )
}

/** The case length's mark while it holds the chosen brass's trim length, with the sheet's L3. */
function brassMark(
  key: SpecKey,
  brass: LoadValues['caseLengthBrass'],
  s: UnitSystem,
  t: Translator['t'],
) {
  if (key !== 'caseLength' || !brass) return
  return brass.cip === undefined
    ? t('Trim length of your brass group {name}.', { name: brass.name })
    : t('Trim length of your brass group {name}. The CIP L3 is {value}.', {
        name: brass.name,
        value: valueWithUnit('length', s, toSi('length', brass.cip)),
      })
}

/** The spec rows of a card once its record is chosen, or while a value is typed. */
function SpecValueFields({ keys, chosen }: { keys: readonly SpecKey[]; chosen: boolean }) {
  const { typedSpecFields } = useLoad()
  return keys
    .filter((k) => chosen || k in typedSpecFields)
    .map((k) => <SpecValueField key={k} name={k} />)
}

/** BC rows G7 before G1; the card's height is fixed by the window of 1280 x 650, so the second BC row is the More popover's (`more`). */
function BulletValueFields({ more }: { more?: boolean }) {
  const { bulletRecord, typedBulletFields } = useLoad()
  const shown = (key: BulletKey) => {
    const model = key === 'bulletBcG1' ? 'G1' : key === 'bulletBcG7' ? 'G7' : undefined
    if (key in typedBulletFields) return true
    if (!bulletRecord) return false
    // a name-only record asks for one BC to type
    if (bulletIncomplete(bulletRecord) && key === 'bulletBcG1') return true
    return model ? bandCount(bulletRecord, model) > 0 : true
  }
  const [first, second] = bulletFields.filter((s) => s.key.includes('Bc') && shown(s.key))
  const own = (s: { key: string }) => !s.key.includes('Bc') && !baseDimensionKeys.includes(s.key)
  const keys = more ? [second] : [...bulletFields.filter((s) => own(s) && shown(s.key)), first]
  return keys.map((s) => s && <BulletValueField key={s.key} name={s.key} />)
}

/** In the More popover, as the card is as high as the window of 1280 x 650 allows; a flat base has no dimension row. */
function BaseFormFields() {
  const { bulletRecord, bulletBaseType } = useLoad()
  const type = bulletBaseType ?? bulletRecord?.base?.type
  return (
    <>
      <BaseFormField />
      {boatTailed(type) && <BulletValueField name="bulletBaseLength" />}
      {boatTailed(type) && <BulletValueField name="bulletBaseDiameter" />}
      {hollowBased(type) && <BulletValueField name="bulletCavityDiameter" />}
      {hollowBased(type) && <BulletValueField name="bulletCavityDepth" />}
    </>
  )
}

/** The note on a powder record without burn values: it cannot run, and the two ways on. */
function BurnlessNote() {
  const { burnless } = useLoad()
  const { t } = useTranslation()
  if (!burnless) return null
  return (
    <p className="note wide">
      {t('{name} has no burn values, so it cannot run.', { name: burnless })}{' '}
      <Anchor component={Link} href="/powders/burn-rates" size="sm">
        {t('Choose a similar powder on the burn-rate chart')}
      </Anchor>
      {' · '}
      <Anchor component={Link} href="/powders/tune" size="sm">
        {t('Fit the values from your chronograph strings')}
      </Anchor>
    </p>
  )
}

/** The note on a load whose powder design has a newer fit, with the switch to it. */
function NewerFitNote() {
  const { powderDesign, powderDesigns, pickPowderDesign } = useLoad()
  const { t } = useTranslation()
  const newer = powderDesign && newerFit(powderDesigns, powderDesign.id)
  if (!newer) return null
  return (
    <p className="note wide">
      {t('A newer fit of this powder exists.')}{' '}
      <Button
        size={controlSize.row.button}
        variant="default"
        onClick={() => pickPowderDesign(newer.id)}
      >
        {t('Use the refit')}
      </Button>
    </p>
  )
}

function CardBody({ panel }: { panel: InputPanel }) {
  const {
    system,
    cartridge,
    powder,
    recordSpecs,
    typedSpecFields,
    bulletNote,
    modelShown,
    setModelShown,
    printing,
    printMedia,
    gunWeight,
    setGunWeight,
    markChanged,
    changes,
    resetKeys,
  } = useLoad()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  // the gun weight's message waits for the end of the typing, as "0." on the way to "0.5" is no error
  const [gunLeft, setGunLeft] = useState(false)
  const tall = useMediaQuery(tallFrame, false) ?? false
  if (panel === 'cartridge')
    return (
      <div className="panel-fields">
        <ReplacedNote panel={panel} />
        <SpecValueFields keys={['pmax', 'caseLength']} chosen={cartridge !== undefined} />
        {fieldsOf(panelFields.cartridge)}
        {/* case capacity, COAL or CBTO and the seating values of the figure */}
        <SeatingSlot name="cartridge" />
        <KeepingRow />
      </div>
    )
  if (panel === 'bullet')
    return (
      <div className="panel-fields">
        <LotField lot="bullet" />
        <ReplacedNote panel={panel} />
        {bulletNote && <p className="note wide">{bulletNote}</p>}
        {fieldsOf(panelFields.bullet)}
        <BulletValueFields />
      </div>
    )
  if (panel === 'powder')
    return (
      <div className="panel-fields">
        <LotField lot="powder" />
        <ReplacedNote panel={panel} />
        {/* a record's, or a typed one without a record (a link): either is in use, so it shows */}
        {(recordSpecs.bulkDensity !== undefined ||
          (powder === undefined && 'bulkDensity' in typedSpecFields)) && (
          <SpecValueField name="bulkDensity" />
        )}
        <BurnlessNote />
        <NewerFitNote />
        {fieldsOf(panelFields.powder)}
        <LadderInputs />
        {fieldsOf(powderMoreFields)}
        {/* a window from 62em high lists the model parameters, a lower one behind one row; an invalid one opens it */}
        {/* a note of the result about the model finds this row: its button, or the row where the parameters are always listed */}
        <div className="model-row wide" {...(tall && { 'data-field': 'model', tabIndex: -1 })}>
          <ModelName />
          {!tall && (
            <Button
              size={controlSize.row.button}
              variant="default"
              data-field="model"
              aria-expanded={modelShown}
              onClick={() => setModelShown((v) => !v)}
            >
              {modelShown ? t('Hide') : t('Show')}
            </Button>
          )}
        </div>
        {(modelShown || tall || printing || printMedia) && (
          <>
            {/* a powder record without a bulk density has no row of its own in the card */}
            {powder !== undefined && recordSpecs.bulkDensity === undefined && (
              <SpecValueField name="bulkDensity" />
            )}
            {fieldsOf(modelFields)}
          </>
        )}
        <ResetCard panel="powder" />
      </div>
    )
  return (
    <div className="panel-fields">
      <ReplacedNote panel={panel} />
      <GoneFirearmNote />
      {fieldsOf(panelFields.firearm)}
      {/* the barrel length of the figure */}
      <SeatingSlot name="gun" />
      <NumberField
        spec={firearmMassSpec}
        system={system}
        value={gunWeight}
        error={gunLeft ? (s) => fieldError(firearmMassSpec, gunWeight, s, i18n) : undefined}
        mark={(s) =>
          changes.firearmMass === undefined
            ? undefined
            : t('Changed from the record value {value}.', {
                value: valueWithUnit(firearmMassSpec.quantity, s, changes.firearmMass),
              })
        }
        action={changeAction(firearmMassSpec, changes.firearmMass, resetKeys, t, i18n)}
        onBlur={() => setGunLeft(true)}
        onChange={(value) => {
          markChanged()
          setGunLeft(false)
          setGunWeight(value)
        }}
      />
    </div>
  )
}

// one module for every chooser, so their shared dialog is one chunk
const BulletSearchDialog = dynamic(() =>
  import('./record-choosers.tsx').then((m) => m.BulletSearchDialog),
)

const PowderChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.PowderChooser))

const CartridgeChooser = dynamic(() =>
  import('./record-choosers.tsx').then((m) => m.CartridgeChooser),
)

const FirearmChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.FirearmChooser))

/** The Bullet card's picker: the inline quick search, and a button that opens the search dialog. */
function BulletPicker() {
  const {
    bulletLabel,
    bulletDesign,
    designs,
    bulletParams,
    describeBullet,
    pickBullet,
    pickDesign,
    readDesigns,
    linkedBullet,
    cartridge,
    system,
  } = useLoad()
  const { t } = useTranslation()
  const dialog = useChooser()
  const [completeOnly] = useCompleteOnly()
  const designRows = useMemo(() => userBulletRows(designs), [designs])
  const fit = useMemo(
    () => (bulletParams ? fitOf(cartridge) : undefined),
    [bulletParams, cartridge],
  )
  // the card's field and the dialog rank the same way; the list lasts while its inputs do
  const find = useMemo(
    () => (text: string, limit: number) => findBullets(designRows, text, limit, fit),
    [designRows, fit],
  )
  return (
    <>
      <RecordSearch<BulletRow>
        size={controlSize.row.input}
        chevron
        kind="bullets"
        label={t('Search bullets by manufacturer and name')}
        chosen={
          bulletLabel
            ? bulletLabel
            : bulletDesign
              ? t('{name} (your design)', { name: bulletDesign.name })
              : linkedBullet?.name
                ? t('{name} (from the link)', { name: linkedBullet.name })
                : t('Search bullets')
        }
        describe={(b) =>
          b.origin
            ? t('{name} (your design)', { name: b.name })
            : missingMark(describeBullet(b as BulletSummary), bulletIncomplete(b), t)
        }
        arrange={(items) => completeFirst(items, bulletIncomplete, completeOnly)}
        onSelect={(b) => {
          const design = userRecordId(b.id)
          if (design) pickDesign(design)
          else pickBullet(b.id)
        }}
        noneText={t('No bullet found')}
        unreachableText={t(notReached)}
        find={find}
        browse={{
          label: t('Browse bullets'),
          onOpen: (typed) => {
            readDesigns()
            dialog.open(typed)
          },
        }}
      />
      <BulletSearchDialog
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        designs={designRows}
        fit={fit}
        fitName={cartridge?.name}
        system={system}
        onChoose={(row) => {
          const design = userRecordId(row.id)
          if (design) pickDesign(design)
          else pickBullet(row.id)
          dialog.close()
        }}
      />
    </>
  )
}

/** The cartridge search: the browser's cartridge designs in the same list, first. */
function CartridgePicker() {
  const {
    cartridge,
    cartridgeDesign,
    cartridgeDesigns,
    pickCartridgeDesign,
    searchKey,
    pickCartridge,
    readDesigns,
    system,
  } = useLoad()
  const { t } = useTranslation()
  const dialog = useChooser()
  const choose = (c: CartridgeRow) => {
    const design = userRecordId(c.id)
    if (design) pickCartridgeDesign(design)
    else pickCartridge({ id: c.id, name: c.name, ...summaryFitSource(c) })
  }
  return (
    <>
      <RecordSearch<CartridgeSummary>
        size={controlSize.row.input}
        chevron
        key={searchKey}
        kind="cartridges"
        name="cartridge-search"
        label={t('Search cartridges by name')}
        picked={!!(cartridge || cartridgeDesign)}
        chosen={
          cartridge?.name ??
          (cartridgeDesign
            ? t('{name} (your design)', { name: cartridgeDesign.name })
            : t('Search cartridges'))
        }
        describe={cartridgeOptionText}
        onSelect={choose}
        extra={cartridgeDesigns.map((d) => ({
          id: d.id,
          label: t('{name} (your design)', { name: d.name }),
        }))}
        onExtra={pickCartridgeDesign}
        noneText={t('No cartridge found')}
        unreachableText={t(notReached)}
        browse={{
          label: t('Browse cartridges'),
          onOpen: (typed) => {
            readDesigns()
            dialog.open(typed)
          },
        }}
      />
      <CartridgeChooser
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        designs={cartridgeDesigns}
        system={system}
        onChoose={(c) => {
          choose(c)
          dialog.close()
        }}
      />
    </>
  )
}

/** The mark of a value a name-only bullet record lacks and nobody typed: a field to type. */
const missingValueMark = (
  record: { nameOnly?: true | undefined } | undefined,
  empty: boolean,
  t: Translator['t'],
) =>
  record && bulletIncomplete(record) && empty
    ? t('Not in this record, which only names the bullet: type the value.')
    : undefined

/** A chooser entry's name with the mark of a record that misses values. */
const missingMark = (name: string, incomplete: boolean, t: Translator['t']) =>
  incomplete ? t('{name} (values missing)', { name }) : name

/** True once the API answers that the catalogue holds no powder; false while it asks or cannot tell. */
export function useNoCataloguePowders(): boolean {
  const [none, setNone] = useState(false)
  useEffect(() => {
    const ask = new AbortController()
    // no `q`: both APIs refuse an empty one
    apiFetch('powders?limit=1', { signal: ask.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ total: number }>) : undefined))
      .then((list) => setNone(list?.total === 0))
      .catch(() => setNone(false))
    return () => ask.abort()
  }, [])
  return none
}

/** What the powder field says when the catalogue has no powder: where a powder comes from instead. */
function NoCataloguePowders() {
  const { t } = useTranslation()
  return (
    <Text size="xs" c="dimmed">
      {t(
        'The catalogue has no powders. Choose one of your powder designs, make one in the powder designer, import a table of your powders with Import, or type the model values of your powder.',
      )}
    </Text>
  )
}

/** The powder search, with the chosen powder, the link's name or the typed parameters as its text. */
function PowderPicker({ names }: { names: ReturnType<typeof useManufacturerNames> }) {
  const {
    fields,
    powderLabel,
    pickPowder,
    linkedPowder,
    powderDesign,
    powderDesigns,
    pickPowderDesign,
    readDesigns,
    system,
  } = useLoad()
  const { t } = useTranslation()
  const dialog = useChooser()
  const noCatalogue = useNoCataloguePowders()
  const [completeOnly] = useCompleteOnly()
  const chosen = (() => {
    if (powderDesign) return t('{name} (your design)', { name: powderDesign.name })
    if (powderLabel) return powderLabel
    if (linkedPowder?.name) return t('{name} (from the link)', { name: linkedPowder.name })
    return requiredModelKeys.every((k) => fields[k]?.si !== undefined)
      ? t('Typed model parameters, no powder record')
      : t('Search powders')
  })()
  return (
    <>
      <RecordSearch<PowderSummary>
        size={controlSize.row.input}
        chevron
        kind="powders"
        label={t('Search powders by manufacturer and name')}
        chosen={chosen}
        describe={(p) =>
          shotgunOnly(p)
            ? t('{name} (not a metallic-cartridge powder)', { name: productLabel(p, names) })
            : missingMark(productLabel(p, names), powderIncomplete(p), t)
        }
        arrange={(items) => completeFirst(items, powderIncomplete, completeOnly)}
        unavailable={shotgunOnly}
        onSelect={(p) => pickPowder(p.id)}
        // the browser's powder designs in the same list, first
        extra={powderDesigns.map((d) => ({
          id: d.id,
          label: t('{name} (your design)', { name: d.name }),
        }))}
        onExtra={pickPowderDesign}
        noneText={t('No powder found')}
        unreachableText={t(notReached)}
        browse={{
          label: t('Browse powders'),
          onOpen: (typed) => {
            readDesigns()
            dialog.open(typed)
          },
        }}
      />
      {noCatalogue && <NoCataloguePowders />}
      <PowderChooser
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        designs={powderDesigns}
        system={system}
        onChoose={(p) => {
          if (p.origin) pickPowderDesign(p.id)
          else pickPowder(p.id)
          dialog.close()
        }}
      />
    </>
  )
}

/** The note on a load or link whose firearm this browser does not hold. */
function GoneFirearmNote() {
  const { firearmGone } = useLoad()
  const { t } = useTranslation()
  return (
    <p role="status" className="note wide">
      {firearmGone && t('The chosen firearm is no longer in this browser; its values stay.')}
    </p>
  )
}

/** The Gun card's picker: the library's firearms, in the field and the dialog. */
function GunPicker() {
  const { pickFirearm, firearm, firearms, readDesigns, system } = useLoad()
  const { t } = useTranslation()
  const dialog = useChooser()
  const { rows, placeholder } = useMemo(() => gunPicker(firearms, t), [firearms, t])
  const find = useMemo(
    () => async (text: string, limit: number) => {
      const { firearmKeys, listMatches } = await import('../lib/record-choosers.ts')
      return listMatches(rows, text, limit, firearmKeys)
    },
    [rows],
  )
  const chosen = rows.find((r) => r.id === firearm)
  return (
    <>
      <RecordSearch<FirearmRow>
        size={controlSize.row.input}
        chevron
        label={t('Firearm from your library')}
        picked={!!chosen}
        chosen={chosen?.name ?? placeholder}
        describe={(f) => f.name}
        onSelect={(f) => pickFirearm(f.id)}
        noneText={t('No firearm found')}
        unreachableText={t(notReached)}
        find={find}
        browse={{
          label: t('Browse firearms'),
          onOpen: (typed) => {
            readDesigns()
            dialog.open(typed)
          },
        }}
        clear={{ label: t('Clear the firearm'), onClear: () => pickFirearm(null) }}
      />
      <FirearmChooser
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        catalogue={rows}
        add={firearms.length === 0}
        system={system}
        onChoose={(f) => {
          pickFirearm(f.id)
          dialog.close()
        }}
      />
    </>
  )
}

/** A card's record picker, its heading: the chosen record shows in the field. */
function CardPicker({ panel }: { panel: InputPanel }) {
  const names = useManufacturerNames()
  if (panel === 'cartridge') return <CartridgePicker />
  if (panel === 'bullet') return <BulletPicker />
  if (panel === 'powder') return <PowderPicker names={names} />
  return <GunPicker />
}

/** The values of each card a record gives and the user may change. */
export const cardKeys: Record<InputPanel, readonly string[]> = {
  cartridge: [...panelFields.cartridge, 'pmax', 'caseLength'],
  bullet: ['bulletMass', ...bulletFields.map((s) => s.key)],
  powder: [...modelFields, ...powderMoreFields, 'bulkDensity'],
  firearm: ['twist', 'firearmMass'],
}

/** The note that a record pick replaced the card's changed values. */
function ReplacedNote({ panel }: { panel: InputPanel }) {
  const { replaced } = useLoad()
  const { tn } = useTranslation()
  if (replaced?.panel !== panel) return null
  return (
    <p className="note wide">
      {tn(
        replaced.count,
        'The new record replaced {count} changed value.',
        'The new record replaced {count} changed values.',
      )}
    </p>
  )
}

/** Gives the card's changed values their record's values again. */
function ResetCard({ panel }: { panel: InputPanel }) {
  const { changes, resetKeys, baseChanged } = useLoad()
  const { t } = useTranslation()
  const keys = [
    ...cardKeys[panel].filter((k) => changes[k] !== undefined),
    ...(panel === 'bullet' && baseChanged ? [baseTypeKey] : []),
  ]
  return (
    <Button
      className="wide"
      size={controlSize.row.button}
      variant="default"
      disabled={keys.length === 0}
      onClick={() => resetKeys(keys)}
    >
      {t('Reset card')}
    </Button>
  )
}

/** Rarely needed rows of a card, in its More popover: no accordion moves the layout. */
function CardMore({ panel }: { panel: InputPanel }) {
  return (
    <>
      <MoreRows panel={panel} />
      <ResetCard panel={panel} />
    </>
  )
}

function MoreRows({ panel }: { panel: InputPanel }) {
  const { specValue, system, allDiameters, setAllDiameters, bullet } = useLoad()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const l6 = specValue('cartridge', 'L6')
  if (panel === 'cartridge')
    return (
      <>
        {recordRow(
          t('COAL, CIP maximum L6'),
          l6 === undefined ? undefined : lengthCell(system, l6),
          system.length.symbol,
        )}
        <SeatingSlot name="more" />
        <SeatingSlot name="moreValues" />
        {capacityGuide && (
          <p className="note">
            <Anchor href={capacityGuide} target="_blank" rel="noopener" size="sm">
              {t('How to measure case capacity')}
            </Anchor>
          </p>
        )}
      </>
    )
  if (panel === 'firearm') return <>{fieldsOf(firearmMoreFields)}</>
  return (
    <>
      <BulletValueFields more />
      <BaseFormFields />
      {recordRow(t('Construction'), constructionCell(bullet?.construction, i18n))}
      <Switch
        className="wide"
        label={t('Bullets of all diameters')}
        checked={allDiameters}
        onChange={(e) => setAllDiameters(e.currentTarget.checked)}
      />
    </>
  )
}

/** The case length the seating reads, mm: the typed L3, else the chosen brass group's trim length, named. */
const linkedCaseLength = (typed: number | undefined, brass: LoadValues['caseLengthBrass']) =>
  typed === undefined
    ? { caseLength: brass?.mm, caseLengthBrass: brass?.name }
    : { caseLength: typed }

/** The lands contact of the chosen firearm as it applies to the chosen bullet record or design. */
function landsChoice(
  lands: Parameters<typeof landsFor>[0],
  bullet: { id: string } | undefined,
  design: { id: string } | undefined,
) {
  const ref = design ? userRef(design.id) : bullet && catalogueRef(bullet.id)
  return landsFor(lands, ref)
}

/** The selected step of a seating ladder, which the figure draws while its result is current. */
function ladderStepOf(ok: ReturnType<typeof useResult>['ok'], stale: boolean) {
  const seatingStep = ok?.steps[ok.selected]?.seating
  return !stale && ok?.ladder.seatingBy && ok.steps.length > 1 && seatingStep
    ? { by: ok.ladder.seatingBy, value: seatingStep.value }
    : undefined
}

/** The charge the figure fills and the usable case volume the run uses: the field, none on a shown seating ladder step, which runs with its own seated volume (`stepLoad`). */
const figurePowder = (
  fields: ReturnType<typeof useLoad>['fields'],
  bulkDensity: number | undefined,
  ladderStep: ReturnType<typeof ladderStepOf>,
) => ({
  charge: fields.charge?.si,
  bulkDensity,
  volume: ladderStep ? undefined : fields.volume?.si,
})

/** The cards' seating slots, null where no card holds one. */
const slotsOf = (s: ReturnType<typeof useLoad>['seatingSlots']) => ({
  cartridge: s.cartridge ?? null,
  gun: s.gun ?? null,
  choices: s.choices ?? null,
  more: s.more ?? null,
  moreValues: s.moreValues ?? null,
})

/** One node moves between hosts, so the preview and its seating stay; without a host it is out of the page and keeps filling the cards' slots. */
function LoadFigure({ host }: { host: HTMLElement | null }) {
  const {
    cartridge,
    cartridgeDesign,
    designLoad,
    figureView,
    setFigureView,
    searchKey,
    system,
    previewInitial,
    firearmList,
    firearm,
    bullet,
    bulletDesign,
    seatingSlots,
    more,
    follow,
    measured,
    measuredFor,
    typeMeasured,
    setMeasuredFor,
    capacityId,
    setCapacityChoice,
    caseId,
    setCaseChoice,
    ownCases,
    ownCaseId,
    chooseOwnCase,
    setSeatAt,
    suggestions,
    fields,
    bulletValues,
    bulletRecord,
    bulletBaseType,
    specs,
    typedSpecFields,
    caseLengthBrass,
    capacityError,
  } = useLoad()
  const { ok, stale } = useResult()
  // the figure draws the record's shape at the typed diameter and base; its other dimensions add up to the record's length, so a typed length enters only where the record has none
  const {
    bulletDiameter,
    bulletBaseLength,
    bulletBaseDiameter,
    bulletCavityDiameter,
    bulletCavityDepth,
  } = bulletValues
  const bulletLength = bulletRecord?.length ? undefined : bulletValues.bulletLength
  const seatValues = useMemo(
    () => ({
      bulletDiameter,
      bulletLength,
      bulletBaseLength,
      bulletBaseDiameter,
      bulletCavityDiameter,
      bulletCavityDepth,
    }),
    [
      bulletDiameter,
      bulletLength,
      bulletBaseLength,
      bulletBaseDiameter,
      bulletCavityDiameter,
      bulletCavityDepth,
    ],
  )
  const ladderStep = ladderStepOf(ok, stale)
  // a card moved or left out of a layout drops the seating controls it held, which development reports once settled; the More slots attach only while the Cartridge card's More is open (a hidden Activity detaches refs)
  const [missing, setMissing] = useState<string[]>([])
  const [node, setNode] = useState<HTMLDivElement>()
  useEffect(() => {
    const div = document.createElement('div')
    div.className = 'figure-node'
    setNode(div)
  }, [])
  useEffect(() => {
    if (node && host) host.append(node)
  }, [node, host])
  const gun = firearmList.find((f) => f.id === firearm)?.data
  const lands = landsChoice(gun?.lands, bullet, bulletDesign)
  const shown = cartridge !== undefined || cartridgeDesign !== undefined
  const moreOpen = more === 'cartridge'
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' || !shown) return
    const needed = seatingSlotNames.filter((name) => moreOpen || !name.startsWith('more'))
    const timer = setTimeout(() => setMissing(needed.filter((name) => !seatingSlots[name])), 1000)
    return () => clearTimeout(timer)
  }, [shown, moreOpen, seatingSlots])
  if (missing.length > 0)
    throw new Error(
      `Seating slot not mounted: ${missing.join(', ')}. Every slot the seating preview fills needs its <SeatingSlot> in a card.`,
    )
  if (!(cartridge || cartridgeDesign) || !node) return null
  const measuredId = cartridge?.id ?? (cartridgeDesign as { id: string }).id
  return createPortal(
    <CartridgeFigure
      view={figureView}
      onView={setFigureView}
      previewKey={`${measuredId} ${searchKey}`}
      cartridge={cartridge}
      draft={designLoad && { spec: designLoad.spec, title: designLoad.title, card: true }}
      system={system}
      initial={previewInitial}
      barrelLength={gun?.barrelLength}
      cylinder={gun?.cylinder}
      lands={lands.contact}
      landsOther={lands.other}
      freebore={gun?.freebore}
      barrelDefault={suggestions.barrelLength}
      linked={{
        bullet: bullet?.id,
        design: bulletDesign?.id,
        values: seatValues,
        baseType: bulletBaseType,
        ...linkedCaseLength(typedCaseLength(typedSpecFields), caseLengthBrass),
      }}
      slots={slotsOf(seatingSlots)}
      onSeated={follow}
      onSeatLadder={setSeatAt}
      ladderStep={ladderStep}
      powder={figurePowder(fields, specs.bulkDensity, ladderStep)}
      measuredWaterCapacity={
        measuredFor === measuredId ? measured.measuredWaterCapacity : emptyStep
      }
      capacityError={capacityError}
      capacityId={capacityId}
      onCapacityId={(id) =>
        cartridge && setCapacityChoice(id ? { cartridge: cartridge.id, id } : undefined)
      }
      caseId={caseId}
      caseLot={<LotField lot="case" />}
      onCaseId={(id) =>
        cartridge && setCaseChoice(id ? { cartridge: cartridge.id, id } : undefined)
      }
      ownCases={ownCases}
      ownCaseId={ownCaseId}
      onOwnCaseId={chooseOwnCase}
      onMeasuredWaterCapacity={(v) => {
        typeMeasured(v)
        setMeasuredFor(measuredId)
      }}
    />,
    node,
  )
}

function RunButton() {
  const { run, pending } = useLoad()
  const { t } = useTranslation()
  return (
    <Button
      onClick={() => run()}
      loading={pending}
      loaderProps={{ type: 'dots' }}
      aria-keyshortcuts={shortcutAriaKeys('run')}
    >
      {t('Run simulation')}
    </Button>
  )
}
