import type { I18n, MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { Anchor, Button, NumberInput, Paper, SegmentedControl, Switch, Text } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { boreArea, cylinderGapDischarge } from '@rangefoundry/ballistics'
import { type Bullet, shotgunOnly, toSi } from '@rangefoundry/schema'
import { ChevronDown } from 'lucide-react'
import {
  type MouseEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { basePath } from '@/platform/build-env.ts'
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
import { bulletIncomplete, completeFirst, powderIncomplete } from '../lib/complete-records.ts'
import { heldRefusalText, translateMessage } from '../lib/core-messages.ts'
import { checkedBullet, sourceText, useDataSets } from '../lib/data-sets.ts'
import { dayText } from '../lib/dates.ts'
import { capacityGuide } from '../lib/docs-url.ts'
import { quickCartridges } from '../lib/examples.ts'
import { fieldError } from '../lib/field-error.ts'
import { type FieldSpec, type FieldValue, siValues, specText } from '../lib/field-spec.ts'
import { type Cylinder, type FirearmRow, gunPicker, landsFor } from '../lib/firearm.ts'
import { type FollowKey, followKeys } from '../lib/input-defaults.ts'
import { bulletFields, burnFormError, interiorFields, lengthNeededMessage, specFields } from '../lib/interior-input.ts'
import { hasSensitivity } from '../lib/interior-request.ts'
import { productLabel } from '../lib/manufacturers.ts'
import { newerFit } from '../lib/powder-designs.ts'
import { loadFitMark, recordMark } from '../lib/powder-record.ts'
import { printedValue } from '../lib/print-format.ts'
import { resetsToDefault } from '../lib/record-changes.ts'
import { constructionRows, structureText } from '../lib/record-fields.ts'
import { type SpecKey, typedCaseLength } from '../lib/record-specs.ts'
import {
  type LadderDirection,
  ladderKinds,
  ladderValues,
  maxLadderSteps,
  runKindOf,
  stepsError,
  temperatureLadderBlockReason,
} from '../lib/seating-ladder.ts'
import { shortcutAriaKeys, shortcutLabel } from '../lib/shortcuts.ts'
import { userBulletRows, userRecordId } from '../lib/sources.ts'
import { cartridgeOptionText } from '../lib/standards.ts'
import { controlSize } from '../lib/theme.ts'
import { travelCause } from '../lib/travel-cause.ts'
import { fixedFieldText, formatQuantity, inchText, lengthText, type UnitSystem } from '../lib/units.ts'
import { catalogueRef, userRef } from '../lib/variants.ts'
import type { InputPanel } from '../lib/workbench.ts'
import { type DefaultKey, defaultSource } from '../lib/workbench-defaults.ts'
import englishMessages from '../locales/en/components/workbench-inputs.json' with { type: 'json' }
import { BaseFormField } from './bullet-base.tsx'
import { loadUndo, offerUndo } from './confirm.tsx'
import { Noted } from './field-table.tsx'
import { LotField } from './load-notes.tsx'
import { NavIcon } from './nav-icons.tsx'
import { type FieldHint, HintIcon, NumberField } from './number-field.tsx'
import { PrimerChoice } from './primer-choice.tsx'
import { RecordSearch, useChooser } from './record-search.tsx'
import { SegmentedRow } from './segmented-row.tsx'
import { SettingsDialog } from './settings-dialog.ts'
import { RecordSourceMark } from './source-mark.tsx'
import { untypedLines } from './untyped-values.tsx'
import { useRunShown } from './use-auto-run.ts'
import { useCompleteOnly } from './use-complete-only.ts'
import { type DragModel, useDragModel } from './use-drag-model.ts'
import { useManufacturerNames } from './use-manufacturer-names.ts'
import { setMoreOpen, useExpertMode, useMoreOpen } from './use-more-fields.ts'
import { ChargeTargetOpen, useLoad, useResult } from './workbench-context.ts'
import { CartridgeFigure } from './workbench-figure.tsx'
import { isPreviewKey, notReached, type Outcome } from './workbench-outcome.ts'
import { refusalOf } from './workbench-readouts.tsx'

loadEnglish(englishMessages)

/** Interior fields of each panel that always show, in reading order. */
const panelFields: Record<InputPanel, readonly string[]> = {
  cartridge: ['volume'],
  bullet: ['bulletMass'],
  powder: ['propellantTemperature'],
  firearm: ['twist'],
}
/** The Gun card's values few loads change, under its More. */
const firearmMoreFields = ['travel', 'throatWear'] as const
/** The Cartridge card's bore values, under its More. */
const cartridgeMoreFields = ['boreDiameter', 'boreArea'] as const
/** The Powder card's model parameters, under its More. */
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
/** The model parameters by group, as the Powder card's More heads them. */
const gasFields = ['propellantEnergy', 'gamma', 'density', 'covolume', 'sebert']
const burnRateFields = ['vivacity', 'exponent', 'referencePressure', 'ignitionPressure']
const burnFormFields = ['formA', 'formM', 'formQ', 'formZ1']
/** The Powder card's optional leak and bore resistance fields, under its More. */
export const powderMoreFields = ['leakArea', 'boreFriction', 'engravingPressure', 'engravingLength'] as const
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

/** A link's or file's direction; anything else is up. */
export const directionOf = (v: string | null): LadderDirection => (v === 'down' || v === 'around' ? v : 'up')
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
  min: 0,
} as const satisfies FieldSpec

/** One flow in this order, the DOM's order too, so Tab follows the screen; below 75em the cartridge figure ends it, from 75em it is the result tab Cartridge (`FigureTab`). */
const panelOrder: Block[] = ['cartridge', 'firearm', 'bullet', 'length', 'powder', 'charge']
const phoneFilledOrder: Block[] = ['charge', 'powder', 'cartridge', 'firearm', 'bullet', 'length']

/** The cards, and the bullet length and the charge mass in blocks of their own (owner rule). */
type Block = InputPanel | 'length' | 'charge'

/** The desktop frame: the cards in the inspector column, the cartridge figure in the result tab Cartridge (`panelOrder`). */
export const inspectorFrame = '(width >= 75em)'
/** A desktop window too low for the burn-rate figure beside the readouts: it ends the inspector. */
export const shortFrame = '(width >= 75em) and (height < 50em)'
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
function LadderKindChoice() {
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
function DirectionChoice() {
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

function LadderInputs() {
  return (
    <>
      {/* the state is the number of charges; around the charge the field counts the steps per side */}
      <StepCountInput />
      <StepSizeField />
    </>
  )
}

/** Under the ladder row: at one step when the step size applies, else the charges a charge ladder runs, lowest to highest ("40.0 to 41.2 gr in 5 steps"). */
function LadderPreview() {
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

/** Charge for a target in the Charge block's head: the charge for a wanted velocity or pressure. */
function FindCharge() {
  const open = useContext(ChargeTargetOpen)
  const { t } = useTranslation()
  if (!open) return null
  return (
    <Button className="find-charge" size={controlSize.row.button} variant="subtle" onClick={open}>
      {t('Find charge…')}
    </Button>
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
  const runShown = useRunShown(undefined)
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
        {next !== -1
          ? t('Run simulation needs every step.')
          : runShown
            ? t('Ready: press Run simulation or {shortcut}.', { shortcut: shortcutLabel('run') })
            : t('Ready: press {shortcut} to run the simulation.', { shortcut: shortcutLabel('run') })}
      </p>
    </section>
  )
}

/** A new load with nothing chosen or typed: the start card replaces the cards. `onAct` hears a click or key in the card; `onOpen` opens the saved loads. */
export function StartCard({ onAct, onOpen }: { onAct?: () => void; onOpen: () => void }) {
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
      <CartridgePicker />
      <p className="start-label">{t('Common cartridges')}</p>
      <div className="start-picks">
        {quickCartridges.map((c) => (
          <Button key={c.id} variant="default" size={controlSize.row.button} onClick={() => onCartridge(c)}>
            {c.name}
          </Button>
        ))}
      </div>
      <div className="start-actions">
        <Button variant="subtle" onClick={() => setByHand(true)}>
          {t('Enter values by hand')}
        </Button>
        <Button variant="subtle" className="start-open" aria-haspopup="dialog" onClick={onOpen}>
          {t('Open a saved load')}
        </Button>
      </div>
    </Paper>
  )
}

/** The chosen cartridge's name as its pick and its card's head show it. */
function useCartridgeName() {
  const { cartridge, cartridgeDesign } = useLoad()
  const { t } = useTranslation()
  return cartridge?.name ?? (cartridgeDesign ? t('{name} (your design)', { name: cartridgeDesign.name }) : undefined)
}

/** The chosen bullet's name as its pick and its card's head show it. */
function useBulletName() {
  const { bulletLabel, bulletDesign, linkedBullet } = useLoad()
  const { t } = useTranslation()
  if (bulletLabel) return bulletLabel
  if (bulletDesign) return t('{name} (your design)', { name: bulletDesign.name })
  return linkedBullet?.name ? t('{name} (from the link)', { name: linkedBullet.name }) : undefined
}

/** The chosen powder's name, or what stands for it, as its pick and its card's head show it. */
function usePowderName() {
  const { fields, powderLabel, linkedPowder, powderDesign } = useLoad()
  const { t } = useTranslation()
  if (powderDesign) return t('{name} (your design)', { name: powderDesign.name })
  if (powderLabel) return powderLabel
  if (linkedPowder?.name) return t('{name} (from the link)', { name: linkedPowder.name })
  return requiredModelKeys.every((k) => fields[k]?.si !== undefined)
    ? t('Typed model parameters, no powder record')
    : undefined
}

/** The source mark of the catalogue bullet or powder chosen; none for a design, whose name says so. */
function ChosenSource({ list }: { list: 'bullets' | 'powders' }) {
  const { bullet, powder } = useLoad()
  const record = list === 'bullets' ? bullet : powder
  return record ? (
    <RecordSourceMark list={list} id={record.id} checked={list === 'bullets' && checkedBullet(record)} />
  ) : null
}

/** A card's title, a link to the page of its chosen catalogue record while it has one; the load stays as a draft meanwhile. */
function TitleLink({ panel }: { panel: InputPanel }) {
  const { cartridge, cartridgeDesign, bullet, bulletDesign, powder, powderDesign } = useLoad()
  const { t } = useTranslation()
  const title = t(panelTitles[panel])
  const record =
    panel === 'cartridge'
      ? !cartridgeDesign && cartridge && { list: 'cartridges', ...cartridge }
      : panel === 'bullet'
        ? !bulletDesign && bullet && { list: 'bullets', ...bullet }
        : panel === 'powder' && !powderDesign && powder && { list: 'powders', ...powder }
  if (!record) return title
  return (
    <Link
      href={`/${record.list}/${encodeURIComponent(record.id)}`}
      className="panel-title-link"
      title={t('Open the record of {name}', { name: record.name })}
    >
      {title}
    </Link>
  )
}

/** The defaults in the order reloaders override them, the most often first. */
const defaultOrder = [
  'volume',
  'barrel',
  'propellantTemperature',
  'twist',
  'startPressure',
  'boreDiameter',
  'boreArea',
  'ignitionPressure',
]
/** The defaults in rows a card always shows, so the defaults line leaves them out. */
const shownDefaultKeys = new Set([...Object.values(panelFields).flat(), 'barrel', 'startPressure'])
/** A default the order does not list goes last. */
const defaultRank = (key: string) => defaultOrder.indexOf(key) + 1 || defaultOrder.length + 1

/** The values the load uses that nobody typed, each a way to its field; the count changes inside a box of two lines. */
function DefaultsLine() {
  const { untyped, system, focusField, seated, suggestions, cartridge, groove } = useLoad()
  const { t, tn } = useTranslation()
  const { i18n } = useLingui()
  const openSettings = useContext(SettingsDialog)
  const [expert] = useExpertMode()
  // shortcut: the names stay unseen until the cartridge's record and capacity bring theirs, so none moves; show them on a failed fetch once one is seen
  const arriving =
    cartridge !== undefined && (groove?.id !== cartridge.id || (seated.caseVolume === undefined && !seated.noCapacity))
  // the travel follows the barrel length, the value a reloader knows: the line names that, while it is a default
  const barrel = seated.barrelTyped || suggestions.barrelLength?.fromFirearm ? undefined : seated.barrel
  const lines = untypedLines(untyped, system, i18n)
    .flatMap((l) => {
      if (l.key !== 'travel') return [l]
      const value = barrel === undefined ? undefined : printedValue('barrelLength', system, barrel)
      return value === undefined ? [] : [{ ...l, key: 'barrel', label: t('Barrel length'), value }]
    })
    // a default in a shown row says so there: the line names those under More
    .filter((l) => !shownDefaultKeys.has(l.key))
    .sort((a, b) => defaultRank(a.key) - defaultRank(b.key))
  const [first] = lines
  const box = useRef<HTMLParagraphElement>(null)
  const [all, setAll] = useState(false)
  const [more, setMore] = useState(0)
  // the names past the box's two lines are hidden, not clipped, so a changed count moves no row and cuts no name
  useLayoutEffect(() => {
    const line = box.current
    if (!line) return
    const fit = () => {
      const names = [...line.querySelectorAll<HTMLElement>('.default')]
      line.removeAttribute('data-tall')
      for (const name of names) name.hidden = false
      const late = all ? [] : names.slice(1).reverse()
      const over = late.filter((name) => {
        if (line.scrollHeight <= line.clientHeight + 1) return false
        name.hidden = true
        return true
      })
      // the first name alone can be longer than the box (wide text spacing, a narrow phone): the box grows
      line.toggleAttribute('data-tall', line.scrollHeight > line.clientHeight + 1)
      // only a changed count: a set on every render of a units change reaches React's limit of nested updates
      if (over.length !== more) setMore(over.length)
    }
    fit()
    const sizes = new ResizeObserver(fit)
    sizes.observe(line)
    // a wider text spacing grows the first name while the box keeps its size
    const name = line.querySelector('.default > button')
    if (name) sizes.observe(name)
    return () => sizes.disconnect()
  })
  return (
    <>
      <p ref={box} className="defaults-line wide" data-all={all || undefined} data-arriving={arriving || undefined}>
        {first ? (
          <>
            {tn(lines.length, 'Using {count} default:', 'Using {count} defaults:')}{' '}
            {lines.map((l, i) => (
              <span key={l.key} className="default">
                {i > 0 && ', '}
                <button type="button" data-default={l.key} title={l.source} onClick={() => focusField(l.key)}>
                  {l.label} {l.value}
                </button>
              </span>
            ))}
            {(all || more > 0) && (
              <Button size="compact-xs" variant="subtle" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? t('Fewer') : t('{count} more', { count: more })}
              </Button>
            )}
            {/* no tab stop: the first name does the same, and the keyboard order follows the lines */}
            <Button size="compact-xs" variant="default" tabIndex={-1} onClick={() => focusField(first.key)}>
              {t('Change')}
            </Button>
          </>
        ) : (
          t('No defaults in use')
        )}
      </p>
      <p className="defaults-settings wide">
        {expert ? t('Expert mode on:') : t('Defaults and expert mode:')}{' '}
        <button type="button" onClick={() => openSettings('workbench')}>
          {t('Workbench settings')}
        </button>
      </p>
    </>
  )
}

/** Whether each card's record is chosen: its pick shows the name as text. */
function useChosen(): Record<InputPanel, boolean> {
  const {
    cartridge,
    cartridgeDesign,
    bullet,
    bulletDesign,
    powder,
    powderDesign,
    firearm,
    linkedBullet,
    linkedPowder,
  } = useLoad()
  return {
    cartridge: !!(cartridge || cartridgeDesign),
    bullet: !!(bullet || bulletDesign || linkedBullet?.name),
    powder: !!(powder || powderDesign || linkedPowder?.name),
    firearm: !!firearm,
  }
}

/** The defaults line, then the input cards Cartridge, Gun, Bullet and Powder, each with its picker in its head, the blocks Bullet length and Charge, the figure, and the Run bar. */
export function InputCards() {
  const { inputs, nextPanel, todo, outcome } = useLoad()
  const runShown = useRunShown(outcome)
  // the server and the first render lay out a phone; the desktop moves the figure to its tab once mounted
  const { t } = useTranslation()
  const inspector = useMediaQuery(inspectorFrame, false) ?? false
  const [figureCard, setFigureCard] = useState<HTMLDivElement | null>(null)
  const { figureTab } = useLoad()
  const manufacturers = useManufacturerNames()
  const chosen = useChosen()
  // the empty pickers of the steps still open, in the steps' order
  const open = [
    !chosen.cartridge && '[data-panel="cartridge"] > .panel-head input',
    !chosen.bullet && '[data-panel="bullet"] > .panel-head input',
    !chosen.powder && '[data-panel="powder"] > .panel-head input',
    '[data-block="charge"] [data-field="charge"]',
  ].map((field, i) => !todo[i]?.done && field)
  const emptyPick = open.find(Boolean)
  // a record chosen in a picker hands the focus to the next empty picker; typing in a field never moves it
  useEffect(() => {
    if (emptyPick && document.activeElement?.closest('.panel-head'))
      inputs.current?.querySelector<HTMLElement>(emptyPick)?.focus()
  }, [emptyPick, inputs])
  // on a phone a load that opens filled starts with the charge, the value a range day changes most; picking or clearing one card never moves the cards
  const phone = useMediaQuery('(width < 48em)', false) ?? false
  const all = chosen.cartridge && chosen.bullet && chosen.powder
  const none = !chosen.cartridge && !chosen.bullet && !chosen.powder
  const [filled, setFilled] = useState(all)
  useEffect(() => {
    if (none) setFilled(false)
    // filled from within the form, by a card's picker: the cards stay where the user works
    else if (all && !inputs.current?.contains(document.activeElement)) setFilled(true)
  }, [all, none, inputs])
  const order = phone && filled ? phoneFilledOrder : panelOrder
  const pickers: Record<InputPanel, ReactNode> = {
    cartridge: <CartridgePicker />,
    bullet: <BulletPicker names={manufacturers} />,
    powder: <PowderPicker names={manufacturers} />,
    firearm: <GunPicker />,
  }
  return (
    <form ref={inputs} noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('Load')}>
      <Paper withBorder className="load-defaults panel-fields">
        <DefaultsLine />
        <p className="load-reset wide">
          <ResetButton />
        </p>
      </Paper>
      {/* fixed cards: icon and title in the heading, then the card's record picker */}
      <div className="panels">
        {/* keyed by card, so a new order moves the cards and keeps their state and focus */}
        {order.map((p) =>
          p === 'length' ? (
            <BulletLengthBlock key={p} />
          ) : p === 'charge' ? (
            <ChargeBlock key={p} next={nextPanel === 'charge'} />
          ) : (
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
                <h2 id={`panel-${p}`} className="panel-title">
                  <TitleLink panel={p} />
                </h2>
                {(p === 'bullet' || p === 'powder') && <ChosenSource list={`${p}s`} />}
                {pickers[p]}
              </div>
              <CardBody panel={p} />
            </Paper>
          ),
        )}
        {!inspector && <div ref={setFigureCard} className="figure-host" />}
      </div>
      <LoadFigure host={inspector ? figureTab : figureCard} />
      {runShown && (
        <div className="run-bar">
          <RunButton />
          <span className="run-hint">{t('or {shortcut}', { shortcut: shortcutLabel('run') })}</span>
        </div>
      )}
    </form>
  )
}

/** A block of its own beside the cards: a heading and its rows. */
function OwnBlock({
  id,
  title,
  next,
  action,
  children,
}: {
  id: 'length' | 'charge'
  title: string
  next?: boolean
  /** A button at the head's end, as Find charge. */
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Paper
      component="section"
      withBorder
      className="panel"
      data-block={id}
      aria-labelledby={`block-${id}`}
      data-next={next || undefined}
    >
      <div className="panel-head">
        <h2 id={`block-${id}`} className="panel-title">
          {title}
        </h2>
        {action}
      </div>
      <div className="panel-fields">{children}</div>
    </Paper>
  )
}

/** The bullet's length, once a record or a typed value gives the bullet's fields. */
function BulletLengthBlock() {
  const { bulletRecord, typedBulletFields } = useLoad()
  const { t } = useTranslation()
  if (bulletRecord === undefined && !('bulletLength' in typedBulletFields)) return null
  return (
    <OwnBlock id="length" title={t('Bullet length')}>
      <BulletValueField name="bulletLength" />
    </OwnBlock>
  )
}

/** The charge first, the ladder right under it: the values a reloader changes most. */
function ChargeBlock({ next }: { next: boolean }) {
  const { t } = useTranslation()
  return (
    <OwnBlock id="charge" title={t('Charge')} next={next} action={<FindCharge />}>
      <LoadField name="charge" />
      <LadderKindChoice />
      <LadderInputs />
      <DirectionChoice />
      <LadderPreview />
    </OwnBlock>
  )
}

/** The choices that depend on the cartridge, under the card's More: primer and its lot; brass and capacity record go in the `choices` slot. */
function KeepingFields() {
  const { primerId, primerDefault, setPrimerChoice, system } = useLoad()
  return (
    <div className="keeping-fields wide">
      <PrimerChoice id={primerId} generic={primerDefault} onChange={setPrimerChoice} system={system} />
      <LotField lot="primer" />
      <SeatingSlot name="choices" />
    </div>
  )
}

/** Fields a card's More counts: a box to type or choose in; a switch filters a chooser and is no field. */
const moreInputs = 'input:not([type=hidden], [type=checkbox], [type=radio]), select, textarea, fieldset'

/** The card's rarely needed rows under its More button; mounted while closed, so the figure fills its slots and a field in it can be found. */
function MoreSection({ panel, children }: { panel: InputPanel; children: ReactNode }) {
  const { printing, printMedia } = useLoad()
  const { t } = useTranslation()
  const id = useId()
  const tallDesktop = useMediaQuery('(width >= 75em) and (height >= 87.5em)', false, { getInitialValueInEffect: true })
  const open = useMoreOpen(panel, tallDesktop && panel !== 'powder')
  const [all] = useExpertMode()
  const rows = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(0)
  // the figure fills slots of the section through portals, so the count reads the page
  useLayoutEffect(() => {
    const section = rows.current
    if (!section) return
    const read = () => setCount(section.querySelectorAll(moreInputs).length)
    read()
    const changes = new MutationObserver(read)
    changes.observe(section, { childList: true, subtree: true })
    return () => changes.disconnect()
  }, [])
  const listed = all || printing || printMedia
  const label = t('More ({count})', { count })
  return (
    <>
      <div className="more-row wide">
        {!listed && (
          <Button
            className="more-toggle"
            size={controlSize.row.button}
            variant="subtle"
            justify="space-between"
            rightSection={<ChevronDown size={12} aria-hidden="true" />}
            aria-label={`${label}, ${t(panelTitles[panel])}`}
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setMoreOpen(panel, !open)}
          >
            {label}
          </Button>
        )}
        <ResetButton panel={panel} />
      </div>
      <div ref={rows} id={id} className="panel-fields more-fields wide" data-panel={panel} hidden={!(open || listed)}>
        {children}
      </div>
    </>
  )
}

/** The seating preview's slots in the cards. */
export const seatingSlotNames = ['cartridge', 'gun', 'choices'] as const
export type SeatingSlotName = (typeof seatingSlotNames)[number]

/** `cartridge` holds capacity and seating, `gun` the barrel length, `choices` the brass and capacity records. */
function SeatingSlot({ name }: { name: SeatingSlotName }) {
  const { slotRefs } = useLoad()
  if (name === 'choices') return <div ref={slotRefs[name]} className="keeping-slot" />
  return <div ref={slotRefs[name]} className="seating-slot wide" />
}

type LoadValues = ReturnType<typeof useLoad>
type InteriorSpec = (typeof interiorFields)[number]

/** What an empty field stands for: its record or rule value, else "not set". */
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
  if (key === 'sebert') return t('not set')
  if (key.startsWith('form')) return t('constant')
  if (fromRecord !== undefined) return (s: UnitSystem) => formatQuantity(quantity, s, fromRecord)
  return t('not set')
}

/** The note of a field that holds a Settings or cited default. */
function defaultMark(key: string, defaults: LoadValues['defaults'], t: Translator['t']) {
  return t('Default: {source}.', { source: defaultSource(key as DefaultKey, defaults, t) })
}

/** A value of a field with its unit, as a mark or an action text names it. */
const valueWithUnit = (quantity: FieldSpec['quantity'], s: UnitSystem, si: number) =>
  [formatQuantity(quantity, s, si), s[quantity].symbol].filter(Boolean).join(' ')

/** The restore action of a field changed over its record's value or its default: that value comes back. */
function changeAction(
  spec: Pick<FieldSpec, 'key' | 'label' | 'quantity'>,
  from: number | undefined,
  resetKeys: LoadValues['resetKeys'],
  t: Translator['t'],
  i18n: I18n,
  toDefault = false,
) {
  if (from === undefined) return
  return {
    kind: 'restore' as const,
    text: (s: UnitSystem) => {
      const fill = {
        label: specText(spec.label, i18n),
        value: valueWithUnit(spec.quantity, s, from),
      }
      return toDefault
        ? t('Reset {label} to the default {value}', fill)
        : t('Reset {label} to the record value {value}', fill)
    },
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
  /** The record's value or the default where the user changed it. */
  changed: number | undefined
  /** `changed` is a default, not a record's value. */
  toDefault: boolean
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
    toDefault,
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
      : toDefault
        ? t('Changed from the default {value}.', {
            value: valueWithUnit(spec.quantity, s, changed),
          })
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
  resetKeys: LoadValues['resetKeys'],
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
    onClick: () => resetKeys([key]),
  }
}

/** The sentence of a run the model refused, at the field it names; an edit since (`changed`) leaves it to the next run. */
function refusedAt(outcome: Outcome | undefined, changed: boolean, key: string, t: Translator['t'], i18n: I18n) {
  const refused = changed ? undefined : refusalOf(outcome, t, i18n)
  return refused?.field === key ? refused.line : undefined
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

/** Names where the powder model's values come from, as its fields are under More; a note of the result about the model has its hint and its focus here. */
function ModelRow() {
  const { powderLabel, changes } = useLoad()
  const { t } = useTranslation()
  const hint = useFieldHint('model')
  const typed = modelFields.some((k) => changes[k] !== undefined)
  return (
    <div className="model-row wide" data-field="model" tabIndex={-1}>
      {t('Powder model: {name}', {
        name: typed || powderLabel === undefined ? t('typed') : powderLabel,
      })}
      {hint && <HintIcon hint={hint} />}
      {hint && <span className="visually-hidden">{hint.text}</span>}
    </div>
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
    suggestions,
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
    changed,
    refusals,
    untyped,
    ladder,
    ladderKind,
    ladderSteps,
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
  const flag = seatingFlag(key, seated, previewed, fields, seatedSources, t)
  const toDefault = resetsToDefault(key, suggestions, origin)
  const refused = refusedAt(outcome, changed, key, t, i18n)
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
      muted={(given !== undefined && !given.fromFirearm) || defaulted.has(key) || flag !== undefined}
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
            toDefault,
            i18n,
          },
          t,
        )
      }
      // in the units the field shows, so a unit switch rewrites a shown message
      error={
        [props.error, refused].some(Boolean) &&
        ((s) =>
          (key === 'travel'
            ? travelCause({ travel: fields.travel?.si, seated: seated.travel, barrel: seated.barrelField }, s, t)
            : undefined) ??
          fieldError(spec, fields[key], s, i18n) ??
          burnFormError(siValues(fields), key, t) ??
          // a message a run set, as the engraving values needing each other
          (typeof props.error === 'string'
            ? translateMessage(heldRefusalText(props.error, refusals[key]), i18n)
            : undefined) ??
          refused)
      }
      flag={flag}
      hint={hint}
      defaulted={(key !== 'travel' && untyped.some((u) => u.key === key)) || undefined}
      // one charge step per tap: a running charge ladder's step, else the unit's
      stepper={
        key === 'charge'
          ? ((ladderKind === 'charge' && ladderSteps > 1 ? ladder.ladderStep?.si : undefined) ?? true)
          : undefined
      }
      action={
        seatingAction(key, spec, seated, previewed, fields, resetKeys, t, i18n) ??
        changeAction(spec, changes[key], resetKeys, t, i18n, toDefault)
      }
      onBlur={() => {
        // an emptied field takes its default again
        if (followable && !fields[key]?.text.trim()) setFollowed((s) => new Set([...s, key as FollowKey]))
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
        for (const k of key.startsWith('form') ? burnFormKeys : [key]) if (form.errors[k]) form.validateField(k)
      }}
    />
  )
}

const fieldsOf = (keys: readonly string[]) => keys.map((k) => <LoadField key={k} name={k} />)

type BulletKey = (typeof bulletFields)[number]['key']

/** Muted until the user types over it, an emptied field gives the record's value again; a BC of a record with several bands has no single value, so the field is empty until one replaces them. */
function BulletValueField({ name: key, beside }: { name: BulletKey; beside?: ReactNode }) {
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
    (recorded === undefined ? undefined : { text: fixedFieldText(spec.quantity, system, recorded), si: recorded })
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
          ? (missingValueMark(bulletRecord, value === undefined, t) ??
            (model && bulletRecord && value === undefined && bands === 0
              ? t('The record has no {model} BC: type one, or choose the other drag model.', {
                  model,
                })
              : undefined))
          : t('Changed from the record value {value}.', {
              value: valueWithUnit(spec.quantity, s, changes[key]),
            })
      }
      action={changeAction(spec, changes[key], resetKeys, t, i18n)}
      beside={beside}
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
    (recorded === undefined ? undefined : { text: fixedFieldText(spec.quantity, system, recorded), si: recorded })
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
function brassMark(key: SpecKey, brass: LoadValues['caseLengthBrass'], s: UnitSystem, t: Translator['t']) {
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
  return keys.filter((k) => chosen || k in typedSpecFields).map((k) => <SpecValueField key={k} name={k} />)
}

/** The drag model choice in the chosen model's BC row; the other model's BC row is under the card's More (`more`) while the record or the user gives it. */
function BulletValueFields({ more }: { more?: boolean }) {
  const { bulletRecord, typedBulletFields } = useLoad()
  const { t } = useTranslation()
  const [model, setModel] = useDragModel()
  const other = model === 'G7' ? 'G1' : 'G7'
  if (more)
    return (
      (`bulletBc${other}` in typedBulletFields || bandCount(bulletRecord, other) > 0) && (
        <BulletValueField name={`bulletBc${other}`} />
      )
    )
  const typedBc = 'bulletBcG7' in typedBulletFields || 'bulletBcG1' in typedBulletFields
  const own = (s: { key: string }) =>
    !s.key.includes('Bc') &&
    s.key !== 'bulletLength' &&
    !baseDimensionKeys.includes(s.key) &&
    (bulletRecord !== undefined || s.key in typedBulletFields)
  return (
    <>
      {bulletFields.filter(own).map((s) => (
        <BulletValueField key={s.key} name={s.key} />
      ))}
      {(bulletRecord || typedBc) && (
        <BulletValueField
          name={`bulletBc${model}`}
          beside={
            <SegmentedControl
              size={controlSize.row.toggle}
              aria-label={t('Drag model')}
              data={['G7', 'G1']}
              value={model}
              onChange={(v) => setModel(v as DragModel)}
            />
          }
        />
      )}
    </>
  )
}

/** Under the card's More; a flat base has no dimension row. */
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
      <Button size={controlSize.row.button} variant="default" onClick={() => pickPowderDesign(newer.id)}>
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
  if (panel === 'cartridge')
    return (
      <div className="panel-fields">
        <ReplacedNote panel={panel} />
        <SpecValueFields keys={['caseLength']} chosen={cartridge !== undefined} />
        {fieldsOf(panelFields.cartridge)}
        {/* case capacity, COAL or CBTO and the seating values of the figure */}
        <SeatingSlot name="cartridge" />
        <MoreSection panel={panel}>
          <SpecValueFields keys={['pmax']} chosen={cartridge !== undefined} />
          {fieldsOf(cartridgeMoreFields)}
          <KeepingFields />
          <MoreRows panel={panel} />
        </MoreSection>
      </div>
    )
  if (panel === 'bullet')
    return (
      <div className="panel-fields">
        <LotField lot="bullet" head />
        <ReplacedNote panel={panel} />
        {bulletNote && <p className="note wide">{bulletNote}</p>}
        {fieldsOf(panelFields.bullet)}
        <BulletValueFields />
        <MoreSection panel={panel}>
          <MoreRows panel={panel} />
        </MoreSection>
      </div>
    )
  if (panel === 'powder')
    return (
      <div className="panel-fields">
        <LotField lot="powder" head />
        <ReplacedNote panel={panel} />
        <BurnlessNote />
        <NewerFitNote />
        {fieldsOf(panelFields.powder)}
        <LoadField name="startPressure" />
        <ModelRow />
        <MoreSection panel={panel}>
          {/* a record's, a typed one without a record (a link), or the one a record lacks */}
          {(recordSpecs.bulkDensity !== undefined || powder !== undefined || 'bulkDensity' in typedSpecFields) && (
            <SpecValueField name="bulkDensity" />
          )}
          {/* a head every four or five rows, so the long list reads in parts */}
          <h3 className="more-group wide">{t('In the bore')}</h3>
          {fieldsOf(powderMoreFields)}
          <h3 className="more-group wide">{t('Powder gas')}</h3>
          {fieldsOf(gasFields)}
          <h3 className="more-group wide">{t('Burn rate')}</h3>
          {fieldsOf(burnRateFields)}
          <h3 className="more-group wide">{t('Burn form')}</h3>
          {fieldsOf(burnFormFields)}
        </MoreSection>
      </div>
    )
  return (
    <div className="panel-fields">
      <ReplacedNote panel={panel} />
      <GoneFirearmNote />
      {/* the barrel length of the figure */}
      <SeatingSlot name="gun" />
      {fieldsOf(panelFields.firearm)}
      <MoreSection panel={panel}>
        {fieldsOf(firearmMoreFields)}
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
      </MoreSection>
    </div>
  )
}

// one module for every chooser, so their shared dialog is one chunk
const BulletSearchDialog = dynamic(() => import('./record-choosers.tsx').then((m) => m.BulletSearchDialog))

const PowderChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.PowderChooser))

const CartridgeChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.CartridgeChooser))

const FirearmChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.FirearmChooser))

/** The Bullet card's picker: the inline quick search, and a button that opens the search dialog. */
function BulletPicker({ names }: { names: ReturnType<typeof useManufacturerNames> }) {
  const { designs, bulletParams, bulletSize, pickBullet, pickDesign, readDesigns, cartridge, system } = useLoad()
  const { t } = useTranslation()
  const name = useBulletName()
  const dialog = useChooser()
  const [completeOnly] = useCompleteOnly()
  const { listed } = useDataSets()
  const designRows = useMemo(() => userBulletRows(designs), [designs])
  const fit = useMemo(() => (bulletParams ? fitOf(cartridge) : undefined), [bulletParams, cartridge])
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
        chosen={name ?? t('Search bullets')}
        describe={(b) =>
          b.origin === 'user'
            ? t('{name} (your design)', { name: b.name })
            : missingMark(productLabel(b as BulletSummary, names), bulletIncomplete(b), t)
        }
        detail={(b) => (b.origin === 'user' ? undefined : sourceText(bulletSize(b as BulletSummary), b, listed))}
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
  const name = useCartridgeName()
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
        chosen={name ?? t('Search cartridges')}
        describe={cartridgeOptionText}
        onSelect={choose}
        extra={cartridgeDesigns.map((d) => ({
          id: d.id,
          label: t('{name} (your design)', { name: d.name }),
        }))}
        onExtra={pickCartridgeDesign}
        noneText={t('No cartridge found')}
        none={
          <div className="search-next">
            <Button
              variant="subtle"
              size={controlSize.row.button}
              onClick={(e) => {
                readDesigns()
                // the button goes with the query the dialog clears: focus returns to the field
                dialog.open('', e.currentTarget.closest('.search')?.querySelector('input') ?? undefined)
              }}
            >
              {t('Browse all cartridges')}
            </Button>
            <Button component={Link} href="/cartridges/designer" variant="subtle" size={controlSize.row.button}>
              {t('Design a cartridge')}
            </Button>
          </div>
        }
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
const missingValueMark = (record: { nameOnly?: true | undefined } | undefined, empty: boolean, t: Translator['t']) =>
  record?.nameOnly === true && empty ? t('Not in this record, which only names the bullet: type the value.') : undefined

/** A chooser entry's name with the mark of a record that misses values. */
const missingMark = (name: string, incomplete: boolean, t: Translator['t']) =>
  incomplete ? t('{name} (values missing)', { name }) : name

/** A powder entry's name with the mark of a powder without a burn model. */
const noBurnMark = (name: string, incomplete: boolean, t: Translator['t']) =>
  incomplete ? t('{name} (no burn model)', { name }) : name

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
  const { pickPowder, powderDesigns, pickPowderDesign, readDesigns, system } = useLoad()
  const { t } = useTranslation()
  const name = usePowderName()
  const dialog = useChooser()
  const noCatalogue = useNoCataloguePowders()
  const [completeOnly] = useCompleteOnly()
  const { listed } = useDataSets()
  return (
    <>
      <RecordSearch<PowderSummary>
        size={controlSize.row.input}
        chevron
        kind="powders"
        label={t('Search powders by manufacturer and name')}
        chosen={name ?? t('Search powders')}
        describe={(p) =>
          shotgunOnly(p)
            ? t('{name} (not a metallic-cartridge powder)', { name: productLabel(p, names) })
            : noBurnMark(sourceText(productLabel(p, names), p, listed), powderIncomplete(p), t)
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
          if (p.origin === 'user') pickPowderDesign(p.id)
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
        // an empty library: the list offers the way to fill it, in a new tab beside the load
        {...(firearms.length === 0 && {
          extra: [{ id: 'add', label: t('Add a firearm (opens a new tab)') }],
          onExtra: () => {
            window.open(`${basePath}/firearms/`, '_blank', 'noopener')
            // back in this tab, the library holds the firearm added there
            window.addEventListener('focus', () => void readDesigns(), { once: true })
          },
        })}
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

/** The values of each card a record gives and the user may change. */
export const cardKeys: Record<InputPanel, readonly string[]> = {
  cartridge: [...panelFields.cartridge, ...cartridgeMoreFields, 'pmax', 'caseLength'],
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

/** The fields of a card with a reset that no record gives: the default or the seated value comes back. */
const cardDefaultKeys: Partial<Record<InputPanel, readonly string[]>> = {
  powder: ['propellantTemperature'],
  firearm: ['travel', 'barrel'],
}

/** Gives the changed values of one card, or of all four, their record's, default or seated values again; all four can be taken back. */
function ResetButton({ panel }: { panel?: InputPanel }) {
  const load = useLoad()
  const { changes, resetKeys, baseChanged, offSeating, seated } = load
  const { t, tn } = useTranslation()
  const panels = panel ? [panel] : (Object.keys(cardKeys) as InputPanel[])
  const changed = (k: string) =>
    changes[k] !== undefined || offSeating.some((off) => off === k) || (k === 'barrel' && seated.barrelTyped)
  const keys = panels.flatMap((p) => [
    ...[...cardKeys[p], ...(cardDefaultKeys[p] ?? [])].filter(changed),
    ...(p === 'bullet' && baseChanged ? [baseTypeKey] : []),
  ])
  const count = keys.length
  if (panel && count === 0) return null
  const resetCard = (e: MouseEvent<HTMLButtonElement>) => {
    const card = e.currentTarget.closest('section')
    resetKeys(keys)
    // the button goes with the changes, so the focus stays in the card
    const toggle = card?.querySelector<HTMLElement>('.more-toggle')
    // a card without fields behind its More hides the toggle: its picker takes the focus
    const target = toggle?.offsetParent ? toggle : card?.querySelector<HTMLElement>('.panel-head input')
    target?.focus()
  }
  const resetAll = () => {
    // the load as it was, opened again by Undo as a tab switch does
    const before = {
      data: load.fileData,
      custom: load.customName,
      outcome: load.outcome,
      baseline: load.baseline,
      changed: load.changed,
      ladderOpened: load.ladderOpened.current,
    }
    resetKeys(keys)
    offerUndo(
      () => tn(count, 'Reset {count} change.', 'Reset {count} changes.'),
      () => {
        load.onOpenFile(before.data, before.custom)
        load.ladderOpened.current = before.ladderOpened
        load.restoreResult(before.outcome, before.changed, before.baseline)
      },
      loadUndo,
    )
  }
  const label = panel ? t('Reset ({count})', { count }) : t('Reset all changes ({count})', { count })
  return (
    <Button
      className={panel ? 'card-reset' : undefined}
      // the page's Reset all at the row height, past the 24 px target size (WCAG 2.5.8)
      size={panel ? 'compact-xs' : controlSize.row.button}
      variant="default"
      disabled={count === 0}
      // a card's reset names its card, as its More does
      aria-label={panel ? `${label}, ${t(panelTitles[panel])}` : undefined}
      onClick={panel ? resetCard : resetAll}
    >
      {label}
    </Button>
  )
}

/** The rows only the Cartridge and the Bullet card hold under More. */
function MoreRows({ panel }: { panel: 'cartridge' | 'bullet' }) {
  const { specValue, system, allDiameters, setAllDiameters, bullet, cartridge, groove } = useLoad()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const l6 = specValue('cartridge', 'L6')
  // while the cartridge record loads, the L6 row keeps its room without a value, so a reload moves no row
  const recordLoading = cartridge !== undefined && groove?.id !== cartridge.id
  if (panel === 'cartridge')
    return (
      <>
        {recordRow(
          t('COAL, CIP maximum L6'),
          // shortcut: a record that fails to load keeps the empty row; check the failure if that is seen
          l6 === undefined ? (recordLoading ? '' : undefined) : lengthCell(system, l6),
          system.length.symbol,
        )}
        {capacityGuide && (
          <p className="note">
            <Anchor href={capacityGuide} target="_blank" rel="noopener" size="sm">
              {t('How to measure case capacity')}
            </Anchor>
          </p>
        )}
      </>
    )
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
  typed === undefined ? { caseLength: brass?.mm, caseLengthBrass: brass?.name } : { caseLength: typed }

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

/** The cards' seating slots, null where no card holds one, and the slot under the drawing. */
const slotsOf = (s: ReturnType<typeof useLoad>['seatingSlots'], values: HTMLElement | null) => ({
  cartridge: s.cartridge ?? null,
  gun: s.gun ?? null,
  choices: s.choices ?? null,
  values,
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
    barrelResets,
    editBarrel,
    resetKeys,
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
  const { bulletDiameter, bulletBaseLength, bulletBaseDiameter, bulletCavityDiameter, bulletCavityDepth } = bulletValues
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
    [bulletDiameter, bulletLength, bulletBaseLength, bulletBaseDiameter, bulletCavityDiameter, bulletCavityDepth],
  )
  const ladderStep = ladderStepOf(ok, stale)
  // a card moved or left out of a layout drops the seating controls it held, which development reports once settled
  const [missing, setMissing] = useState<string[]>([])
  const [node, setNode] = useState<HTMLDivElement>()
  const [values, setValues] = useState<HTMLDivElement | null>(null)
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
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' || !shown) return
    const timer = setTimeout(() => setMissing(seatingSlotNames.filter((name) => !seatingSlots[name])), 1000)
    return () => clearTimeout(timer)
  }, [shown, seatingSlots])
  if (missing.length > 0)
    throw new Error(
      `Seating slot not mounted: ${missing.join(', ')}. Every slot the seating preview fills needs its <SeatingSlot> in a card.`,
    )
  if (!(cartridge || cartridgeDesign) || !node) return null
  const measuredId = cartridge?.id ?? (cartridgeDesign as { id: string }).id
  return createPortal(
    <>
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
        barrelResets={barrelResets}
        onResetBarrel={() => resetKeys(['barrel'])}
        onBarrelEdit={editBarrel}
        linked={{
          bullet: bullet?.id,
          design: bulletDesign?.id,
          values: seatValues,
          baseType: bulletBaseType,
          ...linkedCaseLength(typedCaseLength(typedSpecFields), caseLengthBrass),
        }}
        slots={slotsOf(seatingSlots, values)}
        onSeated={follow}
        onSeatLadder={setSeatAt}
        ladderStep={ladderStep}
        powder={figurePowder(fields, specs.bulkDensity, ladderStep)}
        measuredWaterCapacity={measuredFor === measuredId ? measured.measuredWaterCapacity : emptyStep}
        capacityError={capacityError}
        capacityId={capacityId}
        onCapacityId={(id) => cartridge && setCapacityChoice(id ? { cartridge: cartridge.id, id } : undefined)}
        caseId={caseId}
        caseLot={<LotField lot="case" />}
        onCaseId={(id) => cartridge && setCaseChoice(id ? { cartridge: cartridge.id, id } : undefined)}
        ownCases={ownCases}
        ownCaseId={ownCaseId}
        onOwnCaseId={chooseOwnCase}
        onMeasuredWaterCapacity={(v) => {
          typeMeasured(v)
          setMeasuredFor(measuredId)
        }}
      />
      {/* under the drawing, outside the card that clips it */}
      <div ref={setValues} className="figure-more" />
    </>,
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
