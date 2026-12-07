import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { NativeSelect, Table, Text, TextInput } from '@mantine/core'
import { useDebouncedValue, useElementSize } from '@mantine/hooks'
import type { UserCartridge } from '@rangefoundry/schema'
import { chamberOf } from '@rangefoundry/svg-drawings/seating'
import { Ruler } from 'lucide-react'
import {
  type CSSProperties,
  memo,
  type ReactNode,
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from 'react'
import dynamic from '@/platform/dynamic.tsx'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { formatNumber, localizeNumber } from '../i18n/number.ts'
import type { Translator } from '../i18n/translate.ts'
import { fetchRecord } from '../lib/api-fetch.ts'
import type { CartridgeDetail, CartridgeSummary } from '../lib/api-types.ts'
import {
  type Action,
  type Derived,
  designFileName,
  draws,
  type Evaluation,
  evaluate,
  type FieldState,
  fieldLabel,
  fileData,
  fromRecord,
  missingHint,
  newDesign,
  reduce,
  tables,
} from '../lib/cartridge-designer.ts'
import {
  type CartridgeFieldSpec,
  type Design,
  fieldSpecs,
  fromUser,
} from '../lib/cartridge-draft.ts'
import { groupLabel, meaningText, symbolText } from '../lib/cartridge-record.ts'
import { type Group, groups } from '../lib/cartridge-symbols.ts'
import { measuredWaterCapacitySpec } from '../lib/case-capacity.ts'
import {
  type ConfidenceClass,
  derivedInputConfidence,
  enteredConfidence,
  recordFieldConfidence,
  type ValueConfidence,
} from '../lib/confidence.ts'
import { fieldError } from '../lib/field-error.ts'
import type { FieldValue } from '../lib/field-spec.ts'
import type { FieldRow } from '../lib/record-fields.ts'
import { drawingLengthUnit, fixedFieldText, formatQuantity, type UnitSystem } from '../lib/units.ts'
import { resolveCartridge } from '../lib/variants.ts'
import { verbatim } from '../lib/wording.ts'
import englishMessages from '../locales/en/components/cartridge-designer.json' with { type: 'json' }
import { CartridgeDrawing, type View } from './cartridge-drawing.tsx'
import { ConfidenceMark } from './confidence-mark.tsx'
import { DesignerField, revertOf } from './designer-field.tsx'
import { DesignerToolbar } from './designer-toolbar.tsx'
import { FieldTable } from './field-table.tsx'
import { FileMenu } from './file-menu.tsx'
import type { FieldFlag } from './number-field.tsx'
import { PageBar } from './page-bar.tsx'
import { PropertyGrid } from './property-grid.tsx'
import { RecordSearch } from './record-search.tsx'
import { EmptyNote, Loading } from './states.tsx'
import { UnitsIconButton, useFieldUnits } from './units-settings.tsx'
import { useDesigner } from './use-designer.ts'
import { Workspace } from './workspace.tsx'

loadEnglish(englishMessages)

const SeatingPreview = dynamic(
  () => import('./seating-preview.tsx').then((m) => m.SeatingPreview),
  { loading: () => <Loading what="the preview" inline /> },
)

type Translate = Translator['t']

const noSeated = () => {}
const noCapacity: FieldValue = { text: '', si: undefined }

const valueText = (q: Derived['quantity'], system: UnitSystem, si: number) => {
  const { symbol, fromSi } = system[q]
  // a body taper is a fraction of a degree: angles with 2 decimals
  const text = q === 'angle' ? formatNumber(fromSi(si), 2) : formatQuantity(q, system, si)
  return `${text}${symbol ? ` ${symbol}` : ''}`
}

/** The field's help: the symbol's meaning, where its value comes from, then its outline notes. */
function helpText(
  s: CartridgeFieldSpec,
  state: FieldState,
  system: UnitSystem,
  notes: string[],
  i18n: I18n,
) {
  const value = (si: number) => valueText(s.quantity as Derived['quantity'], system, si)
  const from = (() => {
    switch (state.kind) {
      case 'record':
        return i18n._({ id: 'cartridgeDesigner.fromRecord', message: 'From the record' })
      case 'entered':
        if (!state.changed) return i18n._({ id: 'cartridgeDesigner.entered', message: 'Entered' })
        return state.record === undefined
          ? i18n._({
              id: 'cartridgeDesigner.changedRecordValueNotPrinted',
              message: 'Changed; record value not printed',
            })
          : i18n._({
              id: 'cartridgeDesigner.changedRecord',
              message: 'Changed; record {value}',
              values: { value: value(state.record) },
            })
      case 'cleared':
        return i18n._({
          id: 'cartridgeDesigner.clearedRecord',
          message: 'Cleared; record {value}',
          values: { value: value(state.record) },
        })
      case 'derived':
        return i18n._({
          id: 'cartridgeDesigner.derivedDrawing',
          message: 'Derived by the drawing: {value}',
          values: { value: value(state.si) },
        })
      case 'notPrinted':
        return i18n._({
          id: 'cartridgeDesigner.notPrintedRecord',
          message: 'Not printed in the record',
        })
      case 'empty':
        return i18n._({ id: 'cartridgeDesigner.notGiven', message: 'Not given' })
    }
  })()
  const text = meaningText(s.meaning, i18n)
  const meaning = text.charAt(0).toUpperCase() + text.slice(1)
  return [`${meaning}. ${from}.`, ...notes].join(' ')
}

/** The flag of a field's state on its input's edge. */
const flagOf: Partial<Record<FieldState['kind'], FieldFlag['kind']>> = {
  record: 'record',
  cleared: 'changed',
  derived: 'derived',
}

/** The grid's rows: one per symbol of a group, its cartridge and chamber fields side by side. */
const rowsOf = (g: Group) => {
  const rows: {
    symbol: string
    meaning: string
    sides: Partial<Record<string, CartridgeFieldSpec>>
  }[] = []
  for (const s of fieldSpecs.filter((f) => f.group === g)) {
    const last = rows.at(-1)
    if (last?.symbol === s.symbol) last.sides[s.side] = s
    else rows.push({ symbol: s.symbol, meaning: s.meaning, sides: { [s.side]: s } })
  }
  return rows
}

const StartSearch = memo(function StartSearch({
  start,
  chosen,
}: {
  start: (id: string) => void
  /** The record the design started from, shown in the empty field. */
  chosen?: string | undefined
}) {
  const { i18n } = useLingui()
  return (
    <RecordSearch<CartridgeSummary>
      kind="cartridges"
      label={i18n._({ id: 'cartridgeDesigner.startFromRecord', message: 'Start from a record' })}
      chosen={
        chosen ??
        i18n._({ id: 'cartridgeDesigner.startFromRecord', message: 'Start from a record' })
      }
      picked={chosen !== undefined}
      describe={(c) =>
        i18n._({
          id: 'cartridgeDesigner.nameCipTable',
          message: '{name}, CIP table {table}',
          values: { name: c.name, table: c.table },
        })
      }
      onSelect={(c) => start(c.id)}
      noneText={i18n._({ id: 'cartridgeDesigner.noCartridgeFound', message: 'No cartridge found' })}
      unreachableText={i18n._({
        id: 'cartridgeDesigner.databaseUnreachableDesignerStill',
        message: 'The database is unreachable. The designer still works.',
      })}
    />
  )
})

/** The design's name: the file's name and the workbench's title of the design. */
const NameField = memo(function NameField({
  value,
  placeholder,
  dispatch,
}: {
  value: string
  /** The name saved while none is typed. */
  placeholder: string
  dispatch: (a: Action) => void
}) {
  const { i18n } = useLingui()
  return (
    <TextInput
      label={i18n._({ id: 'cartridgeDesigner.name', message: 'Name' })}
      maxLength={200}
      value={value}
      placeholder={placeholder}
      onChange={(ev) => dispatch({ type: 'name', value: ev.currentTarget.value })}
    />
  )
})

const TableSelect = memo(function TableSelect({
  value,
  dispatch,
}: {
  value: string
  dispatch: (a: Action) => void
}) {
  // a table VII record keeps its own table: its shotshell symbols are not edited here
  const shotshell = value === 'VII'
  const { i18n } = useLingui()
  return (
    <NativeSelect
      label={i18n._({
        id: 'cartridgeDesigner.drawingRulesCipTable',
        message: 'Drawing rules of CIP table',
      })}
      description={i18n._({
        id: 'cartridgeDesigner.tableIiiDrawsBelt',
        message: 'Table III draws a belt; the other tables draw the same outline.',
      })}
      value={value}
      disabled={shotshell}
      data={(shotshell ? ['VII'] : tables).map((table) => ({
        value: table,
        label: i18n._({
          id: 'cartridgeDesigner.table',
          message: 'Table {table}',
          values: { table },
        }),
      }))}
      onChange={(ev) => dispatch({ type: 'table', value: ev.currentTarget.value })}
    />
  )
})

/** The derived values as a table of label and value; a row's title has the value's basis. */
function DerivedTable({
  rows,
  system,
  confidence,
}: {
  rows: Derived[]
  system: UnitSystem
  confidence?: ValueConfidence | undefined
}) {
  const { i18n } = useLingui()
  if (rows.length === 0) return null
  return (
    <Table
      className="derived-table"
      fz="sm"
      verticalSpacing={2}
      horizontalSpacing="xs"
      withRowBorders={false}
    >
      <Table.Caption>
        {i18n._({ id: 'cartridgeDesigner.derivedDesign', message: 'Derived from the design' })}
      </Table.Caption>
      <Table.Tbody>
        {rows.map((d) => (
          <Table.Tr key={d.key} title={d.basis}>
            <Table.Th scope="row">{d.label}</Table.Th>
            <Table.Td>
              {valueText(d.quantity, system, d.si)}
              {confidence && <ConfidenceMark info={confidence} compact />}
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

const labelOf = (key: string, i18n: I18n) => {
  const s = fieldSpecs.find((f) => f.key === key)
  return s ? fieldLabel(s, i18n) : key
}

const isChanged = (state: FieldState) =>
  state.kind === 'cleared' || (state.kind === 'entered' && state.changed)

const seatMissing = (drawn: boolean, i18n: I18n) =>
  drawn
    ? i18n._({
        id: 'cartridgeDesigner.notGivenCartridgeL3',
        message: 'Not given: the cartridge L3, which the seating needs.',
      })
    : i18n._({
        id: 'cartridgeDesigner.notGivenCartridgeDrawing',
        message: 'Not given: a drawing of the cartridge, which the seating needs.',
      })

const staleText = (refusal: { field: string; reason: string }, drawn: boolean, i18n: I18n) => {
  const values = { label: labelOf(refusal.field, i18n), reason: refusal.reason }
  return drawn
    ? i18n._({
        id: 'cartridgeDesigner.drawingEarlierInputsFix',
        message: 'Drawing for earlier inputs. Fix {label}: {reason}',
        values,
      })
    : i18n._({ id: 'cartridgeDesigner.fix', message: 'Fix {label}: {reason}', values })
}

/** The polite line: the refusal, else the last change, that the drawing updated and the derived values. */
function announcement(
  e: Evaluation,
  changed: CartridgeFieldSpec | undefined | '',
  design: Design,
  derivedText: string,
  i18n: I18n,
) {
  if (e.refusal)
    return i18n._({
      id: 'cartridgeDesigner.drawingNotUpdated',
      message: 'Drawing not updated: {reason}',
      values: { reason: e.refusal.reason },
    })
  const text = changed && design.fields[changed.key]?.text
  const change = !changed
    ? ''
    : text
      ? i18n._({
          id: 'cartridgeDesigner.labelValue',
          message: '{label} {value}.',
          values: { label: fieldLabel(changed, i18n), value: localizeNumber(text) },
        })
      : i18n._({
          id: 'cartridgeDesigner.cleared',
          message: '{label} cleared.',
          values: { label: fieldLabel(changed, i18n) },
        })
  const updated = derivedText
    ? i18n._({
        id: 'cartridgeDesigner.drawingUpdatedDerived',
        message: 'Drawing updated. {derived}.',
        values: { derived: derivedText },
      })
    : i18n._({ id: 'cartridgeDesigner.drawingUpdated', message: 'Drawing updated.' })
  return change ? `${change} ${updated}` : updated
}

/** The Parameters panel's message for a locked, changed-base or started-from design. */
function designMessage(design: Design, i18n: I18n) {
  if (design.locked)
    return i18n._({
      id: 'cartridgeDesigner.readOnly',
      message: 'Read only: {reason}',
      values: { reason: design.locked.reason },
    })
  if (design.baseChanged)
    return i18n._({
      id: 'cartridgeDesigner.baseRecordChangedSince',
      message:
        'The base record {name} changed since this design was saved. Fields you did not change follow it; Save keeps the design against the new base.',
      values: { name: design.origin?.title ?? design.basedOn ?? '' },
    })
  return (
    design.origin &&
    i18n._({
      id: 'cartridgeDesigner.startedFrom',
      message: 'Started from {name}.',
      values: { name: design.origin.title.replace(/\.$/, '') },
    })
  )
}

function DrawingFigure({
  drawn,
  stale,
  refused,
  title,
  view,
  onView,
  controls,
  unit,
}: {
  drawn: Evaluation | undefined
  stale: boolean
  refused: boolean
  title: string
  view: View | undefined
  onView: (v: View) => void
  /** The panel header's slot for the view switch. */
  controls: HTMLElement | null
  unit: ReturnType<typeof drawingLengthUnit>
}) {
  const { i18n } = useLingui()
  if (drawn?.spec)
    return (
      <div className="designer-drawing" data-stale={stale || undefined}>
        <CartridgeDrawing
          spec={drawn.spec}
          list={drawn.figures}
          heading={title}
          caption={i18n._({
            id: 'cartridgeDesigner.changedValuesDrawnEntered',
            message: "Changed values are drawn as entered, without the record's tolerances.",
          })}
          view={view}
          onView={onView}
          controls={controls}
          unit={unit}
        />
      </div>
    )
  if (refused) return null
  return (
    <EmptyNote
      icon={<Ruler size={24} aria-hidden="true" />}
      title={i18n._({ id: 'cartridgeDesigner.noDrawingYet', message: 'No drawing yet' })}
      description={i18n._(missingHint)}
    />
  )
}

/** The drawing a bullet can seat in: not a shotshell, and one whose values give a chamber. */
function seating(drawn: Evaluation | undefined) {
  const seatSpec = drawn?.spec?.table === 'VII' ? undefined : drawn?.spec
  return { seatSpec, canSeat: seatSpec !== undefined && chamberOf(seatSpec.values) !== undefined }
}

/** The instruction for a design missing its base values is not shown as a refusal. */
const withoutHint = (refusal: Evaluation['refusal'], i18n: I18n) =>
  refusal?.reason.endsWith(i18n._(missingHint)) ? undefined : refusal

const fieldFlag = (state: FieldState) => (isChanged(state) ? 'changed' : flagOf[state.kind])

async function loadCartridge(id: string, system: UnitSystem) {
  const record = await fetchRecord<CartridgeDetail>('cartridges', id)
  if (!record) throw new Error('No such cartridge')
  if (!draws(record))
    return {
      loadNote: /*i18n*/ {
        id: 'cartridgeDesigner.noDrawingRecord',
        message: 'This cartridge has no CIP record that draws. The designer still works.',
      },
    }
  return fromRecord(record, system)
}

function fieldErrorText(
  s: CartridgeFieldSpec,
  design: Design,
  system: UnitSystem,
  refusal: { field: string; reason: string } | undefined,
  e: Evaluation,
  t: Translate,
  i18n: I18n,
) {
  return (
    fieldError(s, design.fields[s.key], system, i18n) ??
    (refusal?.field === s.key ? refusal.reason : undefined) ??
    e.checks[s.key]?.join(' ')
  )
}

function ParameterHead({
  start,
  design,
  shotshell,
  dispatch,
  unit,
  seat,
}: {
  start: (id: string) => void
  design: Design
  shotshell: boolean
  dispatch: (a: Action) => void
  unit: string
  /** The Seat a bullet block: the most used fields, before the long CIP groups. */
  seat: ReactNode
}) {
  const { i18n } = useLingui()
  // the column head sticks under the pinned search, whose status line can take one or two lines
  const { ref: startBox, height: startHeight } = useElementSize<HTMLDivElement>()
  return (
    <>
      <div ref={startBox} className="designer-start">
        <StartSearch start={start} chosen={design.origin?.title} />
      </div>
      <div className="prop-grid designer-grid">
        <NameField
          value={design.name ?? ''}
          placeholder={
            design.origin?.title ??
            i18n._({ id: 'cartridgeDesigner.cartridgeDesign', message: 'Cartridge design' })
          }
          dispatch={dispatch}
        />
        <TableSelect value={design.table} dispatch={dispatch} />
      </div>
      {shotshell ? (
        <p className="note">
          {i18n._({
            id: 'cartridgeDesigner.shotshellDimensionsCipTable',
            message:
              'Shotshell dimensions (CIP table VII) are read only; the drawing shows the record.',
          })}
        </p>
      ) : (
        <>
          <div className="designer-seat">
            <h3 className="prop-head">
              {i18n._({ id: 'cartridgeDesigner.seatBullet', message: 'Seat a bullet' })}
            </h3>
            {seat}
          </div>
          {/* the unit once per column; screen readers have it in each field's name */}
          <div
            className="side-row side-head"
            aria-hidden="true"
            style={
              startHeight
                ? ({ '--start-search-height': `${startHeight}px` } as CSSProperties)
                : undefined
            }
          >
            <span>{i18n._({ id: 'cartridgeDesigner.symbol', message: 'Symbol' })}</span>
            <span>
              {i18n._({
                id: 'cartridgeDesigner.cartridgeUnit',
                message: 'Cartridge, {unit}',
                values: { unit },
              })}
            </span>
            <span>
              {i18n._({
                id: 'cartridgeDesigner.chamberUnit',
                message: 'Chamber, {unit}',
                values: { unit },
              })}
            </span>
          </div>
        </>
      )}
    </>
  )
}

/** The design's typed name, else the record it started from, else a new cartridge. */
function designNameOf(design: Design, i18n: I18n) {
  const typed = design.name?.trim()
  if (typed) return typed
  return design.origin
    ? i18n._({
        id: 'cartridgeDesigner.designFrom',
        message: 'design from {name}',
        values: { name: design.origin.title },
      })
    : i18n._({ id: 'cartridgeDesigner.newCartridgeName', message: 'new cartridge' })
}

/** The last valid drawing stays while the input is refused. */
export function CartridgeDesigner() {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  /** The view picked; Combined once both sides draw until one is picked. */
  const [view, setView] = useState<View>()
  // the view switch goes in the Drawing panel's header row
  const [viewSlot, setViewSlot] = useState<HTMLElement | null>(null)
  const {
    system,
    history,
    design,
    dispatch,
    loading,
    fileMenu,
    start,
    opened,
    recordId,
    kept,
    toolbarDispatch,
  } = useDesigner<Design, Action, 'cartridge'>({
    reduce,
    init: () => newDesign(),
    kind: 'cartridge',
    fileData,
    draftName: (d) => designFileName(d, ''),
    fallbackName: 'Cartridge design',
    nameKey: (d) => d.name?.trim() ?? '',
    load: loadCartridge,
    loadingText: /*i18n*/ { id: 'cartridgeDesigner.loading', message: 'Loading the cartridge…' },
    failText: /*i18n*/ {
      id: 'cartridgeDesigner.loadFailed',
      message: 'The cartridge could not be loaded. The designer still works.',
    },
  })

  const e = useMemo(
    () => evaluate(design, system, history.last, t, i18n),
    [design, system, history.last, t, i18n],
  )
  const lastGood = useRef<Evaluation | undefined>(undefined)
  if (e.spec) lastGood.current = e
  // the drawing lays out after the fields have taken the input
  const drawn = useDeferredValue(e.spec ? e : lastGood.current)

  // the bullet seats in the drawing shown, its values the case and chamber; the controls portal into Seat a bullet, the user's measured capacity stays here through a redraw
  const [seatSlot, setSeatSlot] = useState<HTMLElement | null>(null)
  const [capacity, setCapacity] = useState<FieldValue>(noCapacity)
  useFieldUnits(
    [measuredWaterCapacitySpec],
    system,
    (update) => setCapacity((f) => update({ measuredWaterCapacity: f }).measuredWaterCapacity ?? f),
    fixedFieldText,
  )
  const designName = designNameOf(design, i18n)
  const title = i18n._({
    id: 'cartridgeDesigner.outline',
    message: 'Outline, {name}',
    values: { name: designName },
  })
  const { seatSpec, canSeat } = seating(drawn)
  const draft = useMemo(
    () => (seatSpec && canSeat ? { spec: seatSpec, title: designName } : undefined),
    [seatSpec, canSeat, designName],
  )

  // one polite line 500 ms after the last change, with the derived values
  const changed = history.last && fieldSpecs.find((s) => s.key === history.last)
  const derivedText = e.derived
    .map((d) => `${d.label} ${valueText(d.quantity, system, d.si)}`)
    .join(', ')
  // nothing to announce before the first change or start
  const message = history.past.length ? announcement(e, changed, design, derivedText, i18n) : ''
  const [announced] = useDebouncedValue(message, 500)
  // before the first edit a design missing its base values shows the instruction, not a refusal
  const refusal = history.past.length ? e.refusal : withoutHint(e.refusal, i18n)

  const errorOf = (s: CartridgeFieldSpec) => fieldErrorText(s, design, system, refusal, e, t, i18n)

  const shotshell = design.table === 'VII'
  const { fieldConfidences, derivedConfidenceInfo } = useMemo(() => {
    const recordValues = recordFieldConfidence(design.origin?.provenance, 'values')
    const direct = new Map<string, ValueConfidence>()
    for (const s of fieldSpecs) {
      const state = e.states[s.key]
      if (!state) continue
      if (state.kind === 'record' && recordValues) direct.set(s.key, recordValues)
      else if (state.kind === 'entered') direct.set(s.key, enteredConfidence())
    }
    const inputs: ConfidenceClass[] = [...direct.values()].map((c) => c.confidence)
    const derived = derivedInputConfidence(inputs)
    const out = new Map<string, ValueConfidence>(direct)
    for (const s of fieldSpecs) {
      if (e.states[s.key]?.kind === 'derived' && derived) out.set(s.key, derived)
    }
    return { fieldConfidences: out, derivedConfidenceInfo: derived }
  }, [design.origin?.provenance, e.states])

  const field = (s: CartridgeFieldSpec) => {
    const state = e.states[s.key]
    const value = design.fields[s.key]
    if (!(state && value)) return null
    const changed = isChanged(state)
    return (
      <DesignerField
        key={s.key}
        spec={s}
        system={system}
        value={value}
        help={helpText(s, state, system, e.notes[s.key] ?? [], i18n)}
        flag={fieldFlag(state)}
        changed={changed}
        error={errorOf(s)}
        // the column header names the length unit; an angle keeps its own
        unit={s.quantity === 'length' ? 'none' : 'text'}
        confidence={fieldConfidences.get(s.key)}
        revert={revertOf(design, dispatch)}
        dispatch={dispatch}
      />
    )
  }
  const groupFields = (g: Group) => (
    <div className="side-grid">
      {rowsOf(g).map((r) => (
        <div key={r.symbol} className="side-row">
          <span className="prop-label" title={meaningText(r.meaning, i18n)}>
            {symbolText(r.symbol)}
          </span>
          {(['cartridge', 'chamber'] as const).map((side) => {
            const s = r.sides[side]
            return s ? field(s) : <span key={side} />
          })}
        </div>
      ))}
    </div>
  )

  // the File menu renders after an edit's drawing, from the deferred design
  const fileDesign = useDeferredValue(design)
  const fileValue = useMemo(() => fileData(fileDesign), [fileDesign])
  const openFile = useCallback(
    async (d: UserCartridge, name: string, record: { id: string }) =>
      opened(record.id, { ...fromUser(d, await resolveCartridge(d), system), name }),
    [system, opened],
  )

  const toolbar = (
    <DesignerToolbar
      undo={history.past.length > 0}
      redo={history.future.length > 0}
      reset={design.origin !== undefined}
      newLabel={i18n._({ id: 'cartridgeDesigner.newCartridge', message: 'New cartridge' })}
      resetLabel={i18n._({ id: 'cartridgeDesigner.resetRecord', message: 'Reset to record' })}
      system={system}
      dispatch={toolbarDispatch}
    />
  )
  const actions = (
    <>
      <FileMenu
        ref={fileMenu}
        kind="cartridge"
        name={designFileName(
          fileDesign,
          i18n._({ id: 'cartridgeDesigner.cartridgeDesign', message: 'Cartridge design' }),
        )}
        // a name typed is a change to save
        nameKey={fileDesign.name?.trim() ?? ''}
        data={fileValue}
        autosaved={recordId}
        browserList
        kept={kept}
        problem={fileDesign.locked?.reason}
        onOpen={openFile}
        reportBox={i18n._({ id: 'cartridgeDesigner.includeDesign', message: 'Include the design' })}
      />
      <UnitsIconButton />
    </>
  )

  const inputs = (
    <form noValidate onSubmit={(ev) => ev.preventDefault()}>
      {/* a design whose base is gone is shown, not edited */}
      <fieldset disabled={design.locked !== undefined} className="designer-fieldset">
        <PropertyGrid
          title={i18n._({ id: 'cartridgeDesigner.parameters', message: 'Parameters' })}
          head={
            <ParameterHead
              start={start}
              design={design}
              shotshell={shotshell}
              dispatch={dispatch}
              unit={system.length.symbol}
              seat={
                canSeat ? (
                  <div ref={setSeatSlot} className="seating-slot" />
                ) : (
                  <p className="note">{seatMissing(drawn?.spec !== undefined, i18n)}</p>
                )
              }
            />
          }
          message={loading ?? designMessage(design, i18n)}
          sections={
            shotshell
              ? []
              : (Object.keys(groups) as Group[]).map((g) => ({
                  key: g,
                  title: groupLabel(groups[g], i18n),
                  content: groupFields(g),
                }))
          }
        />
      </fieldset>
    </form>
  )

  // print: the drawing and the values, not the form
  const values = fieldSpecs.flatMap((s): FieldRow[] => {
    const si = design.fields[s.key]?.si
    const confidence = fieldConfidences.get(s.key)
    return si === undefined
      ? []
      : [
          {
            label: verbatim(fieldLabel(s, i18n)),
            value: { quantity: s.quantity, si },
            ...(confidence && { confidence }),
          },
        ]
  })

  const results = (
    <>
      <div className="page-panel-head designer-panel-head">
        <h2 className="page-panel-title record-heading">
          {i18n._({ id: 'cartridgeDesigner.drawing', message: 'Drawing' })}
        </h2>
        <div ref={setViewSlot} className="designer-view-slot" />
      </div>
      {/* a slot of its own: a refusal does not move the drawing */}
      <Text component="p" inherit fz="sm" m={0} className="stale-line" title={refusal?.reason}>
        {refusal && staleText(refusal, drawn !== undefined, i18n)}
      </Text>
      <DrawingFigure
        drawn={drawn}
        stale={!e.spec}
        refused={refusal !== undefined}
        title={title}
        view={view}
        onView={setView}
        controls={viewSlot}
        unit={drawingLengthUnit(system)}
      />
      {draft && (
        <SeatingPreview
          draft={draft}
          system={system}
          view="combined"
          slots={{ cartridge: seatSlot, gun: null }}
          onSeated={noSeated}
          measuredWaterCapacity={capacity}
          onMeasuredWaterCapacity={setCapacity}
        />
      )}
      {/* of the drawing shown: a refusal keeps them with the earlier drawing */}
      <DerivedTable
        rows={drawn?.derived ?? []}
        system={system}
        confidence={derivedConfidenceInfo}
      />
      <div className="print-only">
        <FieldTable
          caption={/*i18n*/ { id: 'designer.values', message: 'Values of the design' }}
          groups={[{ rows: values }]}
        />
      </div>
    </>
  )

  return (
    <>
      <PageBar
        title={/*i18n*/ { id: 'page.cartridgesDesigner', message: 'Cartridge designer' }}
        translated
        fold={toolbar}
        actions={actions}
      />
      <div className="designer">
        {/* outside the tabs: the results panel is hidden on the phone Inputs tab */}
        <p role="status" className="status visually-hidden">
          {announced}
        </p>
        {/* on a phone the drawing stays above the fields, no tabs */}
        <Workspace inputs={inputs} results={results} bar={() => null} />
      </div>
    </>
  )
}
