import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import {
  SegmentedControl,
  Select,
  Table,
  TableTbody,
  TableTd,
  TableTh,
  TableThead,
  TableTr,
  Tooltip,
} from '@mantine/core'
import type { Provenance, SpecValue } from '@rangefoundry/schema'
import { Crosshair, Cylinder, Gauge, Ruler } from 'lucide-react'
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import {
  type CombinedRow,
  clearanceLine,
  clearanceMeaning,
  converted,
  defaultVariantIndex,
  groupLabel,
  type MatrixRow,
  rowGroups,
  sideHint,
  signedLength,
  specValueText,
  toleranceText,
} from '../lib/cartridge-record.ts'
import { recordFieldConfidence, type ValueConfidence } from '../lib/confidence.ts'
import { caseTypeText } from '../lib/list-values.ts'
import { controlSize, tipEvents } from '../lib/theme.ts'
import { drawingLengthUnit, type UnitSystem } from '../lib/units.ts'
import { type LinguiWording, sayLingui } from '../lib/wording.ts'
import englishMessages from '../locales/en/components/cartridge-record.json' with { type: 'json' }
import { ConfidenceMark } from './confidence-mark.tsx'
import { Countries } from './countries.tsx'
import { Fact, FactCard, FactCards, Label, Sized, slotUnits } from './fact-cards.tsx'
import { arrowStops, Noted, SymbolStop } from './field-table.tsx'
import { Panel } from './panel.tsx'
import { ScrollRegion } from './scroll-region.tsx'
import { LengthOverride, useUnits } from './units-settings.tsx'

loadEnglish(englishMessages)

/** The unit after a number; lengths carry theirs in the column head. */
const unitAfter = (q: string, system: UnitSystem) =>
  converted(q) && q !== 'length' ? ` ${system[q].symbol}` : ''

/** A value, then its tolerance and limit, muted (or the text as printed where nothing is stored); the unit is in its row's label. */
function Value({ v, system }: { v: SpecValue; system: UnitSystem }) {
  if (v.value === undefined) return v.raw
  const tolerance = toleranceText(v, system)
  return (
    <>
      {specValueText(v.quantity, v.value, system)}
      {tolerance && <span className="tolerance"> {tolerance}</span>}
    </>
  )
}

/** The slot's two notes: the tolerance or limit, then the clearance (chamber rows that are a fit). */
const slotNotes = (v: SpecValue, clearance: number | undefined, system: UnitSystem) => [
  toleranceText(v, system),
  clearance === undefined ? '' : signedLength(clearance, system),
]

/** The clearance note: hover (and the symbol's hint for the keyboard), a screen reader reads "Clearance"; a negative one is red. */
function Clearance({ text, negative }: { text: string; negative: boolean }) {
  const { i18n } = useLingui()
  return (
    <Tooltip label={clearanceLine(i18n._(clearanceMeaning), i18n)} events={tipEvents}>
      <span
        className={negative ? 'clearance conflict' : 'clearance'}
        role="note"
        aria-label={i18n._({
          id: 'cartridgeRecord.clearance',
          message: 'Clearance {value}',
          values: { value: text },
        })}
      >
        {text}
      </span>
    </Tooltip>
  )
}

/** The value in a fixed width and its tolerance, limit or clearance in a fixed slot, so the decimals of a column line up and a unit switch moves nothing. */
function SlotCells({
  v,
  clearance,
  system,
  confidence,
}: {
  v: SpecValue | undefined
  clearance?: number | undefined
  system: UnitSystem
  confidence?: ValueConfidence | undefined
}) {
  const text = (u: UnitSystem) =>
    v?.value === undefined
      ? ''
      : `${specValueText(v.quantity, v.value, u)}${unitAfter(v.quantity, u)}`
  const [tolerance, gap] = v?.value === undefined ? [] : slotNotes(v, clearance, system)
  return (
    <>
      <TableTd className="num">
        {v && (
          <span className="dim-value">
            {v.value === undefined ? (
              v.raw
            ) : (
              <Sized now={text(system)} also={slotUnits.map(text)} />
            )}
          </span>
        )}
      </TableTd>
      <TableTd className="dim-slot-cell">
        <span className="dim-slot tolerance">
          {tolerance}
          {tolerance && gap && ' '}
          {gap && <Clearance text={gap} negative={(clearance ?? 0) < 0} />}
        </span>
        {v && confidence && <ConfidenceMark info={confidence} compact />}
      </TableTd>
    </>
  )
}

/** The record's own length unit (the switch beside the facts), the shotshell variant shown, and their setters. */
const RecordView = createContext<{
  unit?: 'mm' | 'in' | undefined
  setUnit: (u: 'mm' | 'in') => void
  variant: number
  setVariant: (k: number) => void
}>({ setUnit: () => {}, variant: 0, setVariant: () => {} })

/** A mark's two ends: the symbol and the part of the page whose elements carry it. */
interface Link {
  symbol: string
  scope: Element
}

/** The link at `t`: its symbol and its own panel (else the whole scope). */
function linkIn(box: HTMLElement | null, t: EventTarget | null): Link | undefined {
  const symbol = t instanceof Element && t.closest('[data-symbol]')?.getAttribute('data-symbol')
  if (!box || !symbol) return undefined
  return { symbol, scope: (t as Element).closest('.side-panel') ?? box }
}

/** Marks the table row and the drawn dimension of `link`, nothing for none. */
function markLink(box: HTMLElement | null, link: Link | undefined) {
  if (!box) return
  for (const el of box.querySelectorAll('.is-hi')) el.classList.remove('is-hi')
  if (!link) return
  // the whole symbol: "delta L" is one, not "delta" and "L"
  const ends = [...link.scope.querySelectorAll('[data-symbol]')].filter(
    (el) => el.getAttribute('data-symbol') === link.symbol,
  )
  // a row and a drawn dimension, else nothing to link
  if (ends.some((el) => el.tagName === 'TR') && ends.some((el) => el.tagName !== 'TR'))
    for (const el of ends) el.classList.add('is-hi')
}

/** A click on the pinned link again drops it, else the link is pinned. */
function pinnedAfter(pinned: Link | undefined, link: Link | undefined) {
  const same = link && pinned?.symbol === link.symbol && pinned.scope === link.scope
  return link && !same ? link : undefined
}

/** Keeps the rows of the pinned link marked. */
function pinRows(pinned: Link | undefined) {
  if (!pinned) return
  for (const el of pinned.scope.querySelectorAll('tr[data-symbol]'))
    if (el.getAttribute('data-symbol') === pinned.symbol) el.classList.add('is-pin')
}

/** Length unit (from the Settings, not stored), shotshell variant and linked hover; a row and the drawn dimension with its `data-symbol` mark together within their panel, as classes, so nothing re-renders. */
export function RecordScope({
  variants = [],
  children,
}: {
  /** The shotshell case length variants; the select starts on `defaultVariantIndex`. */
  variants?: string[]
  children: ReactNode
}) {
  const { choice } = useUnits()
  const [unit, setUnit] = useState<'mm' | 'in'>()
  const [variant, setVariant] = useState(() => defaultVariantIndex(variants))
  // a change in Settings wins over the switch
  useEffect(() => setUnit(undefined), [choice])
  const root = useRef<HTMLDivElement>(null)
  const pinned = useRef<Link>(undefined)
  // a touch on a table symbol opens its notes and marks nothing, as any change after the tap closes them again (the emulated hover leaves); a tapped dimension marks
  const touch = useRef(false)
  const linkAt = (t: EventTarget | null) => linkIn(root.current, t)
  const mark = (link: Link | undefined) => markLink(root.current, link)
  const pin = (link: Link | undefined) => {
    pinned.current = pinnedAfter(pinned.current, link)
    for (const el of root.current?.querySelectorAll('tr.is-pin') ?? [])
      el.classList.remove('is-pin')
    pinRows(pinned.current)
    mark(pinned.current)
  }
  return (
    <RecordView value={{ unit, setUnit, variant, setVariant }}>
      <LengthOverride unit={unit}>
        <div
          ref={root}
          role="presentation"
          className="record-scope"
          onPointerDown={(e) => {
            touch.current = e.pointerType === 'touch'
          }}
          onPointerOver={(e) => {
            if (e.pointerType !== 'touch') mark(linkAt(e.target) ?? pinned.current)
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== 'touch') mark(pinned.current)
          }}
          onFocus={(e) => {
            if (!touch.current) mark(linkAt(e.target) ?? pinned.current)
          }}
          onBlur={() => {
            if (!touch.current) mark(pinned.current)
          }}
          onClick={(e) => {
            const link = linkAt(e.target)
            if (!link || (touch.current && e.target instanceof Element && e.target.closest('tr')))
              return
            pin(link)
          }}
          // in the capture phase: a tooltip open on the focused symbol takes Escape for itself
          onKeyDownCapture={(e) => {
            if (e.key === 'Escape' && pinned.current) pin(pinned.current)
          }}
          // Enter and Space on a symbol click it
          onKeyDown={() => {
            touch.current = false
          }}
        >
          {children}
        </div>
      </LengthOverride>
    </RecordView>
  )
}

/** The record's mm or inch switch, named by `label` where a page has more than one. */
export function UnitSwitch({ label }: { label?: string | undefined }) {
  const { i18n } = useLingui()
  const { system } = useUnits()
  const { setUnit } = useContext(RecordView)
  return (
    <SegmentedControl
      aria-label={label ?? i18n._({ id: 'cartridgeRecord.lengthUnit', message: 'Length unit' })}
      size={controlSize.row.toggle}
      data={[
        { label: 'mm', value: 'mm' },
        { label: 'in', value: 'in' },
      ]}
      value={drawingLengthUnit(system)}
      onChange={(v) => setUnit(v as 'mm' | 'in')}
    />
  )
}

/** The names of a record's two sides, with the labels built on them: whole messages, as word order differs. */
const sideTitle = {
  cartridge: /*i18n*/ { id: 'cartridgeRecord.side.cartridge', message: 'Cartridge' },
  chamber: /*i18n*/ { id: 'cartridgeRecord.side.chamber', message: 'Chamber' },
} as const
const sideUnitLabel = {
  cartridge: /*i18n*/ { id: 'cartridgeRecord.unit.cartridge', message: 'Cartridge length unit' },
  chamber: /*i18n*/ { id: 'cartridgeRecord.unit.chamber', message: 'Chamber length unit' },
} as const
const sideDimensions = {
  cartridge: /*i18n*/ {
    id: 'cartridgeRecord.dimensions.cartridge',
    message: 'Cartridge dimensions',
  },
  chamber: /*i18n*/ { id: 'cartridgeRecord.dimensions.chamber', message: 'Chamber dimensions' },
} as const

/** After the CIP data sheets: the cartridge's values are its maximum, the chamber's its minimum, each with its tolerance; the clearance a note where both sides give one; rows run from the mouth to the head. */
export function CartridgeSides({
  pairs,
  rows,
  table,
  drawn,
  provenance,
}: {
  pairs: { variant?: string | undefined; cartridge: ReactNode; chamber: ReactNode }[]
  rows: CombinedRow[]
  table?: string | undefined
  /** The sides with a drawing; a panel without one takes its table's width, the reason under it. */
  drawn: ('cartridge' | 'chamber')[]
  provenance?: Provenance | undefined
}) {
  const { variant } = useContext(RecordView)
  const valuesConfidence = recordFieldConfidence(provenance, 'values')
  return (
    <div className="cartridge-sides">
      {(['cartridge', 'chamber'] as const).map((side) => (
        <SidePanel
          key={side}
          side={side}
          undrawn={!drawn.includes(side)}
          rows={rows.filter((r) => r[side])}
          table={table}
          confidence={valuesConfidence}
          figures={pairs.map((p, i) => (
            <div
              key={p.variant ?? i}
              className="figure-variant"
              data-shown={i === variant || undefined}
            >
              {p[side]}
            </div>
          ))}
        />
      ))}
    </div>
  )
}

function SidePanel({
  side,
  undrawn,
  rows,
  table,
  confidence,
  figures,
}: {
  side: 'cartridge' | 'chamber'
  undrawn: boolean
  rows: CombinedRow[]
  table?: string | undefined
  confidence?: ValueConfidence | undefined
  figures: ReactNode
}) {
  const { i18n } = useLingui()
  const { system } = useUnits()
  const id = `record-${side}`
  const length = system.length.symbol
  const limit = (unit: string) =>
    i18n._(
      side === 'cartridge'
        ? /*i18n*/ { id: 'cartridgeRecord.max', message: 'Max ({unit})', values: { unit } }
        : /*i18n*/ { id: 'cartridgeRecord.min', message: 'Min ({unit})', values: { unit } },
    )
  const slotTitle =
    side === 'cartridge'
      ? i18n._({ id: 'cartridgeRecord.tolerance', message: 'Tolerance' })
      : i18n._({ id: 'cartridgeRecord.toleranceClearance', message: 'Tolerance, clearance' })
  // the characters of the longest tolerance or limit with its clearance in either unit: the slot of every row
  const slot = Math.max(
    0,
    ...rows.flatMap((r) => {
      const v = r[side]
      return v
        ? slotUnits.map(
            (u) =>
              slotNotes(v, side === 'chamber' ? r.clearance : undefined, u)
                .filter(Boolean)
                .join(' ').length,
          )
        : []
    }),
  )
  // one tab stop per table, the arrow keys move between the symbols (the symbol last focused)
  const [active, setActive] = useState(rows[0]?.key)
  const groups = rows.reduce<CombinedRow[][]>((all, r) => {
    const last = all.at(-1)
    if (last?.[0]?.group === r.group) last.push(r)
    else all.push([r])
    return all
  }, [])
  return (
    <Panel
      id={id}
      title={i18n._(sideTitle[side])}
      className={undrawn ? 'side-panel side-undrawn' : 'side-panel'}
      // the record's one length unit: both panels switch it
      controls={<UnitSwitch label={i18n._(sideUnitLabel[side])} />}
    >
      <div className="side-body">
        <ScrollRegion label={i18n._(sideDimensions[side])}>
          <Table
            className="cartridge-values side-values"
            aria-label={i18n._(sideDimensions[side])}
            stickyHeader
            style={{ '--slot': slot } as CSSProperties}
            onFocus={(e) => {
              const key = (e.target as Element).closest('tr[data-row]')?.getAttribute('data-row')
              if (key) setActive(key)
            }}
            onKeyDown={(e) => arrowStops(e, 'tbody th [tabindex]')}
          >
            <TableThead>
              <TableTr>
                <TableTh scope="col" className="dim-symbol">
                  {i18n._({ id: 'cartridgeRecord.symbol', message: 'Symbol' })}
                </TableTh>
                <TableTh scope="col" className="dim-name">
                  {i18n._({ id: 'cartridgeRecord.quantity', message: 'Quantity' })}
                </TableTh>
                <TableTh scope="col" className="num">
                  <Sized now={limit(length)} also={slotUnits.map((u) => limit(u.length.symbol))} />
                </TableTh>
                <TableTh scope="col" className="dim-slot-cell">
                  <span className="dim-slot-head">{slotTitle}</span>
                </TableTh>
              </TableTr>
            </TableThead>
            {/* a group per tbody: named for a screen reader, a heavier rule above it on screen */}
            {groups.map((group) => (
              <TableTbody
                key={group[0]?.group}
                aria-label={groupLabel(
                  rowGroups.find(([g]) => g === group[0]?.group)?.[1] ?? '',
                  i18n,
                )}
              >
                {group.map((r) => (
                  <SideRow
                    key={r.key}
                    row={r}
                    side={side}
                    table={table}
                    tabbable={r.key === active}
                    system={system}
                    confidence={confidence}
                  />
                ))}
              </TableTbody>
            ))}
          </Table>
        </ScrollRegion>
        <div className="side-figure">{figures}</div>
      </div>
    </Panel>
  )
}

function SideRow({
  row: r,
  side,
  table,
  tabbable,
  system,
  confidence,
}: {
  row: CombinedRow
  side: 'cartridge' | 'chamber'
  table?: string | undefined
  tabbable: boolean
  system: UnitSystem
  confidence?: ValueConfidence | undefined
}) {
  const { i18n } = useLingui()
  const hint = sideHint(r, side, table, i18n)
  const value = r[side]
  const tabIndex = tabbable ? 0 : -1
  return (
    <TableTr data-symbol={r.storedSymbol} data-row={r.key}>
      <TableTh scope="row" className="dim-symbol">
        {hint.length > 0 ? (
          <Noted value={r.symbol} notes={hint} inline tabIndex={tabIndex} />
        ) : (
          <SymbolStop tabIndex={tabIndex}>{r.symbol}</SymbolStop>
        )}
      </TableTh>
      <TableTd className="dim-name">{r.description}</TableTd>
      <SlotCells
        v={value}
        clearance={side === 'chamber' ? r.clearance : undefined}
        system={system}
        confidence={confidence}
      />
    </TableTr>
  )
}

const matrixText = (v: SpecValue, system: UnitSystem) =>
  v.value === undefined
    ? (v.raw ?? '')
    : `${specValueText(v.quantity, v.value, system)} ${toleranceText(v, system)}`.trim()

const matrixLabel = (r: MatrixRow, system: UnitSystem) =>
  `${r.label}${converted(r.quantity) ? ` (${system[r.quantity].symbol})` : ''}`

/** A table VII record's values by case length variant: a row per value, a column per variant. */
export function VariantMatrix({
  variants,
  rows,
  labelledBy,
  provenance,
}: {
  variants: string[]
  rows: MatrixRow[]
  labelledBy: string
  provenance?: Provenance | undefined
}) {
  const { i18n } = useLingui()
  const { system } = useUnits()
  const { variant } = useContext(RecordView)
  const valuesConfidence = recordFieldConfidence(provenance, 'values')
  return (
    <ScrollRegion
      label={i18n._({ id: 'cartridgeRecord.variantsTable', message: 'Variants table' })}
    >
      <Table className="cartridge-values variant-matrix" aria-labelledby={labelledBy}>
        <TableThead>
          <TableTr>
            <TableTh scope="col">
              {i18n._({ id: 'cartridgeRecord.value', message: 'Value' })}
            </TableTh>
            {variants.map((v, i) => (
              <TableTh key={v} scope="col" className="num" data-shown={i === variant || undefined}>
                {v}
              </TableTh>
            ))}
          </TableTr>
        </TableThead>
        <TableTbody>
          {rows.map((r) => (
            <TableTr key={r.key}>
              <TableTh scope="row">
                <Sized
                  now={<Label text={matrixLabel(r, system)} notes={r.notes} />}
                  also={slotUnits.map((u) => matrixLabel(r, u))}
                />
              </TableTh>
              {r.cells.map((c, i) => (
                <TableTd key={variants[i]} className="num" data-shown={i === variant || undefined}>
                  {c && (
                    <>
                      <Sized
                        now={<Value v={c} system={system} />}
                        also={slotUnits.map((u) => matrixText(c, u))}
                      />
                      {valuesConfidence && <ConfidenceMark info={valuesConfidence} compact />}
                    </>
                  )}
                </TableTd>
              ))}
            </TableTr>
          ))}
        </TableTbody>
      </Table>
    </ScrollRegion>
  )
}

/** A strip value as its number and unit in one unit system; text as printed where nothing is stored. */
function factParts(v: SpecValue, system: UnitSystem) {
  if (v.value === undefined) return { number: v.raw ?? '', unit: '', tolerance: '' }
  return {
    number: specValueText(v.quantity, v.value, system),
    unit: converted(v.quantity) ? system[v.quantity].symbol : '',
    tolerance: toleranceText(v, system),
  }
}

/** The fact strip's symbols by name; the symbol as the sheet prints it is the hover note's first word. */
const factNames: Record<string, MessageDescriptor> = {
  Pmax: /*i18n*/ { id: 'cartridgeRecord.factName.pmax', message: 'Max. mean pressure' },
  PK: /*i18n*/ { id: 'cartridgeRecord.factName.pk', message: 'Max. individual pressure' },
  PE: /*i18n*/ { id: 'cartridgeRecord.factName.pe', message: 'Proof pressure' },
  M: /*i18n*/ { id: 'cartridgeRecord.factName.m', message: 'Measuring position' },
  EE: /*i18n*/ { id: 'cartridgeRecord.factName.ee', message: 'Energy' },
}

/** The hover help of the facts that are not symbols of the record. */
const factMeanings = {
  table: /*i18n*/ {
    id: 'cartridgeRecord.meaning.table',
    message: 'Table: the CIP table of the record, I to XI, by cartridge class',
  },
  case: /*i18n*/ {
    id: 'cartridgeRecord.meaning.case',
    message: 'Case: the case type, derived from the record',
  },
  method: /*i18n*/ {
    id: 'cartridgeRecord.meaning.method',
    message: 'Method: the pressure measuring method',
  },
}

/** Each fact keeps a fixed minimum width, so the preset applying after mounting moves nothing; table, date, country and measuring method are in `StandardFacts`. */
export function RecordFacts({
  values,
  notes,
  caseType,
  provenance,
  children,
}: {
  values: SpecValue[]
  notes: string[][]
  caseType?: string | undefined
  provenance?: Provenance | undefined
  children?: ReactNode
}) {
  const { i18n } = useLingui()
  const { system } = useUnits()
  const valuesConfidence = recordFieldConfidence(provenance, 'values')
  const caseTypeConfidence = recordFieldConfidence(provenance, 'caseType')
  const items = values.map((v, i) => ({ v, notes: notes[i] ?? [] }))
  const pressures = items.filter(({ v }) => !v.side && v.quantity === 'pressure')
  const test = items.filter(({ v }) => !v.side && v.quantity !== 'pressure')
  const sized = items.filter(({ v }) => v.side)
  const fact = ({ v, notes }: (typeof items)[number], lead = false) => {
    const now = factParts(v, system)
    const also = slotUnits.map((u) => factParts(v, u))
    const text = (p: typeof now) => `${p.number}${p.tolerance ? ` ${p.tolerance}` : ''}`
    const named = factNames[v.symbol]
    return (
      <Fact
        key={`${v.side ?? ''} ${v.symbol}`}
        label={named ? i18n._(named) : v.symbol}
        notes={notes}
        lead={lead}
        unit={{ now: now.unit, also: also.map((p) => p.unit) }}
        confidence={valuesConfidence}
      >
        <Sized
          now={
            <>
              <span className="fact-number">{now.number}</span>
              {now.tolerance && <span className="tolerance"> {now.tolerance}</span>}
            </>
          }
          also={also.map(text)}
        />
      </Fact>
    )
  }
  return (
    <FactCards>
      {pressures.length > 0 && (
        <FactCard icon={Gauge}>{pressures.map((p, i) => fact(p, i === 0))}</FactCard>
      )}
      {test.length > 0 && <FactCard icon={Crosshair}>{test.map((t) => fact(t))}</FactCard>}
      {sized.length > 0 && <FactCard icon={Ruler}>{sized.map((d) => fact(d))}</FactCard>}
      {caseType && (
        <FactCard icon={Cylinder}>
          <Fact
            label={i18n._({ id: 'cartridgeRecord.case', message: 'Case' })}
            notes={[i18n._(factMeanings.case)]}
            confidence={caseTypeConfidence}
          >
            {caseTypeText(i18n, caseType)}
          </Fact>
        </FactCard>
      )}
      {children && <div className="fact-link">{children}</div>}
    </FactCards>
  )
}

/** The revision date, else the publication date; a fact without a value is left out. */
export function StandardFacts({
  table,
  date,
  countries,
  method,
}: {
  table?: string | undefined
  date?: { label: LinguiWording; value: string } | undefined
  countries?: { name: string; code?: string | undefined }[] | undefined
  method?: LinguiWording | undefined
}) {
  const { i18n } = useLingui()
  if (!table && !date && !countries && !method) return null
  return (
    <dl className="standard-facts">
      {table && (
        <div>
          <dt>
            <Label
              text={i18n._({ id: 'cartridgeRecord.table', message: 'Table' })}
              notes={[i18n._(factMeanings.table)]}
            />
          </dt>
          <dd>{table}</dd>
        </div>
      )}
      {date && (
        <div>
          <dt>{sayLingui(i18n, date.label)}</dt>
          <dd>{date.value}</dd>
        </div>
      )}
      {countries && (
        <div>
          <dt>{i18n._({ id: 'cartridgeRecord.country', message: 'Country' })}</dt>
          <dd>
            <Countries items={countries} as="span" />
          </dd>
        </div>
      )}
      {method && (
        <div>
          <dt>
            <Label
              text={i18n._({ id: 'cartridgeRecord.method', message: 'Method' })}
              notes={[i18n._(factMeanings.method)]}
            />
          </dt>
          <dd>{sayLingui(i18n, method)}</dd>
        </div>
      )}
    </dl>
  )
}

/** A shotshell's case length variant whose drawings show, in the Variants title row (every variant stays in the page and prints). */
export function VariantSelect({ variants }: { variants: string[] }) {
  const { i18n } = useLingui()
  const { variant, setVariant } = useContext(RecordView)
  return (
    <Select
      aria-label={i18n._({ id: 'cartridgeRecord.variant', message: 'Variant' })}
      size={controlSize.row.input}
      w="8.5rem"
      allowDeselect={false}
      data={variants}
      {...(variants[variant] !== undefined && { value: variants[variant] })}
      onChange={(v) => setVariant(Math.max(0, variants.indexOf(v ?? '')))}
    />
  )
}
