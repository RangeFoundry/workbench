import { Badge as AstryxBadge } from '@astryxdesign/core/Badge'
import { Link as AstryxLink } from '@astryxdesign/core/Link'
import { Selector } from '@astryxdesign/core/Selector'
import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { cartridgeDiameters } from '@rangefoundry/ballistics'
import { type Bullet, defaultCapacity, fromSi, type Provenance, toSi } from '@rangefoundry/schema'
import { fullSection, svgPath, toPartFrame } from '@rangefoundry/svg-drawings'
import { bulletDimensions } from '@rangefoundry/svg-drawings/bullet'
import { drawnTables } from '@rangefoundry/svg-drawings/cartridge'
import {
  bulletOutline,
  chamberOf,
  coalRange,
  jumpNote,
  landsContactCoal,
  leadeContact,
  previewDrawn,
  type RevolverCylinder,
  type Seating,
  seat,
  type Tagged,
} from '@rangefoundry/svg-drawings/seating'
import {
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  startTransition,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import dynamic from '@/platform/dynamic.tsx'
import { storedRecords } from '@/platform/user-store.ts'
import { useTranslation } from '../i18n/language.ts'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { apiFetch } from '../lib/api-fetch.ts'
import type { BulletSummary, CartridgeDetail, CaseSummary } from '../lib/api-types.ts'
import type { StripFigure } from '../lib/barrel-strip.ts'
import { type BaseType, type BulletValues, typedBullet } from '../lib/bullet.ts'
import { type BelowMouth, belowMouth, unseatedBecause } from '../lib/bullet-below-mouth.ts'
import { designShape } from '../lib/bullet-designer.ts'
import { drawable, withCaseLength } from '../lib/cartridge-sheet.ts'
import { measuredWaterCapacitySpec, type UsedWater, usedWater } from '../lib/case-capacity.ts'
import type { OwnCase } from '../lib/case-group.ts'
import {
  type Confidence,
  computedConfidence,
  measuredConfidence,
  recordConfidence,
  typedConfidence,
  unknownConfidence,
} from '../lib/confidence.ts'
import { translateMessage } from '../lib/core-messages.ts'
import { capacityGuide } from '../lib/docs-url.ts'
import { fieldError } from '../lib/field-error.ts'
import type { FieldSpec, FieldValue } from '../lib/field-spec.ts'
import { figureViewBuilder } from '../lib/figure-views.ts'
import type { Cylinder, LandsContact } from '../lib/firearm.ts'
import { genericCase } from '../lib/generic-case.ts'
import type { Suggestion } from '../lib/input-defaults.ts'
import { productLabel, refName } from '../lib/manufacturers.ts'
import { nth } from '../lib/nth.ts'
import type { CaseRow } from '../lib/record-choosers.ts'
import { type CavityRange, type SeatingLengths, seatingLengthName } from '../lib/seating-ladder.ts'
import { type ChargeFill, fillPercent, seatedFill, seatingValueRows } from '../lib/seating-values.ts'
import { controlSize } from '../lib/theme.ts'
import { trailing } from '../lib/trailing.ts'
import {
  drawingLengthUnit,
  fixedFieldText,
  formatQuantity,
  type UnitSystem,
  unitsOf,
  waterDensityGramsPerCm3,
  waterGrams,
  waterVolume,
  withUnit,
} from '../lib/units.ts'
import { type UserBulletView, userBullets } from '../lib/variants.ts'
import { type CapacityRule, capacityFraction } from '../lib/volume-tolerance.ts'
import englishMessages from '../locales/en/components/seating-preview.json' with { type: 'json' }
import { AppModal } from './app-modal.tsx'
import { NumberField } from './number-field.tsx'
import { RecordSearch, useChooser } from './record-search.tsx'
import { PanelTable } from './scroll-region.tsx'
import { SegmentedRow } from './segmented-row.tsx'
import { RecordSourcesLink } from './sources.tsx'
import { ErrorNote, Loading } from './states.tsx'
import { TechnicalDrawing } from './technical-drawing.tsx'
import { useManufacturerNames } from './use-manufacturer-names.ts'
import { notReached } from './workbench-outcome.ts'

loadEnglish(englishMessages)

type Load<T> = { status: 'none' } | { status: 'loading' } | { status: 'ok'; value: T } | { status: 'error' }

type Mode = 'overallLength' | 'baseToOgive'

type T = Translator['t']

// in the module of every chooser, so their shared dialog is one chunk
const CaseChooser = dynamic(() => import('./record-choosers.tsx').then((m) => m.CaseChooser))

const modeHelp = {
  overallLength: /*i18n*/ {
    id: 'seatingPreview.overallLengthHelp',
    message: 'Cartridge overall length.',
  },
  baseToOgive: /*i18n*/ {
    id: 'seatingPreview.baseToOgiveHelp',
    message: 'Cartridge base to ogive.',
  },
}
// COAL and CBTO read the same in every language
const modeName = /*i18n*/ { id: 'seatingPreview.modeName', message: '{name}' }
const tagText: Record<Tagged['tag'], Message> = {
  entered: msg('entered'),
  sourced: msg('sourced'),
  derived: msg('derived'),
  approximate: msg('approximate'),
}

/** Its values give the case and the chamber; what it lacks is shown as not given, and no seating starts by itself. */
interface DraftCartridge {
  spec: ReturnType<typeof drawable>
  /** Names the design in the drawing's title and description. */
  title: string
  /** The page's fields show what the rows leave out and the figure draws the design with the cartridge and chamber views; without it the page is the designer, whose own drawing is above. */
  card?: true
}

/** The seated bullet's volume (m³), travel, COAL and CBTO (m), for the page's fields and print. */
export type Seated = {
  /** The case volume to the mouth, m³ (the capacity record or the measured one), seated or not. */
  caseVolume?: number
  volume?: number | undefined
  /** Bounds of `volume` over the depth bracket of a hollow base's cavity of assumed depth, m³. */
  cavityRange?: CavityRange
  travel?: number | undefined
  overallLength?: number
  baseToOgive?: number
  /** Seating depth and the barrel length of the seating, m, for print. */
  depth?: number
  /** Jump to the lands or the leade, m, below 0 into them: the engraving ramp of a run starts there. */
  jump?: number
  /** The tolerance of the case capacity, relative to it, and its rule (`volume-tolerance.ts`). */
  capacity?: { fraction: number; rule: CapacityRule }
  barrel?: number
  /** The barrel length of the preview's field, m, seated or not: the start pressure rule reads it. */
  barrelField?: number
  /** The barrel length field holds a value its rule refuses: no run may start on the travel it leaves. */
  barrelInvalid?: boolean
  /** The length the bullet is seated by; the other one is derived. */
  mode?: Mode | undefined
  /** The seating is the preview's own start (initial, L6 or mid-range), not a user move. */
  atStart?: boolean
  /** A revolver's cylinder, m: the travel `exit` at which the bullet base leaves it, the `gap`, and the `run` the travel includes, from the `from` length. */
  cylinder?: { gap: number; exit: number; run?: number; from: 'L6' | 'COAL' }
  /** What the chart's barrel strip draws. */
  figure?: StripFigure
  /** The bullet volume below the mouth where a chosen bullet is not seated: estimated or refused. */
  unseated?: BelowMouth
  /** The cartridge record is read and gives no case capacity: no capacity record, no brass record with one, none measured. */
  noCapacity?: true
  /** Where `caseVolume` comes from, with the titles of a capacity record's sources and the capacity's confidence class. */
  water?: { from: UsedWater['source']; sources?: string[]; confidence: Confidence }
  /** The seating's confidence class: worked out from the sheet at the preview's start, else the user's own. */
  seatingConfidence?: Confidence
  /** The user typed the barrel length, seated or not, or an opened load holds one: neither the default nor the firearm's. */
  barrelTyped?: true
}

/** A record fetched through `apiFetch`; a later id aborts the earlier request. */
function useRecord<T>(url: string | undefined): Load<T> {
  const [state, setState] = useState<Load<T>>({ status: 'none' })
  useEffect(() => {
    if (!url) {
      setState({ status: 'none' })
      return
    }
    const controller = new AbortController()
    setState({ status: 'loading' })
    apiFetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const value = (await res.json()) as T
        if (!controller.signal.aborted) setState({ status: 'ok', value })
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'error' })
      })
    return () => controller.abort()
  }, [url])
  return state
}

function Badge({ tag }: { tag: Tagged['tag'] }) {
  const { t } = useTranslation()
  const variant = tag === 'approximate' ? 'warning' : tag === 'sourced' ? 'info' : 'neutral'
  return (
    <span className={`flag flag-${tag}`}>
      <AstryxBadge variant={variant} label={t(tagText[tag])} />
    </span>
  )
}

function Row({
  term,
  value,
  unit,
  tag,
  note,
}: {
  term: string
  value: string
  /** The unit of `value`, in a column of its own in the workbench card. */
  unit?: string | undefined
  tag?: Tagged['tag'] | undefined
  note?: ReactNode
}) {
  return (
    <div className="seating-row">
      <dt>{term}</dt>
      <dd>
        <span className="num">{value}</span>
        {unit && <span className="row-unit"> {unit}</span>} {tag && <Badge tag={tag} />}
        {note && <span className="seating-basis">{note}</span>}
      </dd>
    </div>
  )
}

/** A value the inputs do not give: no number and no default, and what it needs. */
function NotGiven({ term, why }: { term: string; why: Message }) {
  const { t } = useTranslation()
  return <Row term={term} value={t('not given')} note={t('needs {why}', { why: t(why) })} />
}

/** The seated bullet over the drawing, in the part frame (mm): inside the case mouth dimmed and dashed. */
function SeatedBullet({
  id,
  s,
  caseLength,
  leade,
  g1,
}: {
  id: string
  s: Seating
  caseLength: number
  leade?: number | undefined
  g1?: number | undefined
}) {
  const { outline, basePosition: base } = s
  const body = svgPath(fullSection(outline.points), true)
  const strokes = (approximate: boolean) =>
    outline.segments
      .filter((g) => g.approximate === approximate)
      .map((g) => svgPath(toPartFrame(g.points)) + svgPath(toPartFrame(g.points, -1)))
      .join('')
  const shape = (
    <>
      <path className="body" d={body} />
      <path className="line" d={strokes(false)} />
      <path className="line approx" d={strokes(true)} />
    </>
  )
  // the clips stay at the mouth while the bullet moves: in the bullet's frame the mouth is at caseLength - base
  const mouth = caseLength - base
  const r = Math.max(...outline.points.map(([y]) => y)) + 1
  const z = nth(outline.points, outline.points.length - 1)[1] + 1
  return (
    <g className="seating">
      {leade !== undefined && g1 !== undefined && (
        <path
          className="seating-leade"
          d={`M${leade} ${g1 / 2}V${g1 / 2 + 2.5}M${leade} ${-g1 / 2}V${-g1 / 2 - 2.5}`}
        />
      )}
      <g className="seating-bullet" transform={`translate(${base.toFixed(3)} 0)`}>
        <clipPath id={`${id}-out`}>
          <rect x={mouth} y={-r} width={Math.max(z - mouth, 0)} height={2 * r} />
        </clipPath>
        <clipPath id={`${id}-in`}>
          <rect x={-1} y={-r} width={Math.max(mouth + 1, 0)} height={2 * r} />
        </clipPath>
        <g className="seating-in" clipPath={`url(#${id}-in)`}>
          {shape}
        </g>
        <g clipPath={`url(#${id}-out)`}>{shape}</g>
      </g>
    </g>
  )
}

/** The powder charge in the case, in the part frame (mm): from the head to its level, tinted and hatched; a compressed one in the flag color. */
function ChargeLevel({ id, level, compressed }: { id: string; level: number; compressed: boolean }) {
  return (
    <g className={compressed ? 'seating-charge compressed' : 'seating-charge'} clipPath={`url(#${id}-cartridge)`}>
      <pattern id={`${id}-hatch`} width="1" height="1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0V1" />
      </pattern>
      <rect className="tint" x={0} y={-50} width={level} height={100} />
      <rect x={0} y={-50} width={level} height={100} fill={`url(#${id}-hatch)`} />
    </g>
  )
}

type PreviewProps = {
  /** The catalogue record to seat in; none for a `draft`. */
  cartridge?: { id: string; name: string } | undefined
  /** The cartridge design to seat in, instead of a record. */
  draft?: DraftCartridge | undefined
  system: UnitSystem
  /** The seating and the typed barrel length of a link or an opened load (m). */
  initial?: { seating?: { by: Mode; value: number } | undefined; barrel?: number | undefined } | undefined
  /** The chosen firearm's barrel length, m: a new one replaces the field's value, the seating stays. */
  barrelLength?: number | undefined
  /** The barrel length used until one is typed or a gun gives one, m, with where it comes from. */
  barrelDefault?: Suggestion | undefined
  /** A new count gives the barrel length the gun's value or the default again. */
  barrelResets?: number | undefined
  /** Asks the page for that reset: with it a typed barrel length has the reset at its field. */
  onResetBarrel?: (() => void) | undefined
  /** The user typed or emptied the barrel length. */
  onBarrelEdit?: (() => void) | undefined
  /** The chosen revolver's cylinder, the gap in m: the travel adds the cylinder run to a barrel from the forcing cone. */
  cylinder?: Cylinder | undefined
  /** Volume (m³) and travel (m) of the seated bullet, on every change: the interior fields follow them. */
  onSeated: (values: Seated) => void
  /** Measured with the bullet seated, m: the jump follows it instead of the C.I.P. chamber; `landsOther` marks a contact of another bullet, not used. */
  lands?: LandsContact | undefined
  landsOther?: boolean | undefined
  /** The chosen firearm's measured freebore, m: the leade starts there past the chamber L3 instead of at the CIP s. */
  freebore?: number | undefined
  /** The seating at another length, for a seating ladder; undefined while no bullet is seated. */
  onSeatLadder?: (seatAt: SeatingLengths | undefined) => void
  /** Water to the mouth, m³, held by the page so a remount keeps it; replaces the record's. */
  measuredWaterCapacity?: FieldValue | undefined
  onMeasuredWaterCapacity?: (value: FieldValue) => void
  /** The message of the measured capacity field, for a run refused for want of a capacity. */
  capacityError?: string | undefined
  /** The capacity record chosen, held by the page so a load keeps it; without it the choice is the figure's own. */
  capacityId?: string | undefined
  onCapacityId?: (id: string | undefined) => void
  /** The case record chosen, held by the page so a load keeps it: its stated capacity is the default of the capacity. */
  caseId?: string | undefined
  onCaseId?: (id: string | undefined) => void
  /** The field of the case lot, after the case record choice in the `choices` slot. */
  caseLot?: ReactNode
  /** The user's groups of cases of this cartridge, and the one chosen: its measured capacity is the page's measured capacity. */
  ownCases?: readonly OwnCase[] | undefined
  ownCaseId?: string | undefined
  onOwnCaseId?: (id: string | undefined) => void
  /** The preview seats it and shows no bullet search or design choice of its own. */
  linked?: {
    bullet?: string | undefined
    design?: string | undefined
    /** The values typed over the record or design: the preview draws and seats the bullet with them. */
    values?: BulletValues | undefined
    /** The base form typed over the record's. */
    baseType?: BaseType | undefined
    /** The case length L3 typed over the sheet's, or the trim length of the chosen brass, mm. */
    caseLength?: number | undefined
    /** The name of the brass whose trim length `caseLength` is; none: the length was typed. */
    caseLengthBrass?: string | undefined
  }
  /** Case capacity, seating and the values go in `cartridge`, the barrel length in `gun`; the figure keeps the drawing. */
  slots?: {
    cartridge: HTMLElement | null
    gun: HTMLElement | null
    /** The brass and capacity record choices (`choices`); the drawing's values, further seating values and notes (`values`). */
    choices?: HTMLElement | null
    values?: HTMLElement | null
  }
  /** Combined: both outlines, no dimensions; Cartridge or Chamber: that side's dimensioned record figure. */
  view?: 'cartridge' | 'chamber' | 'combined' | undefined
  /** A seating ladder step to draw instead of the field's seating, m; the fields keep theirs. */
  ladderStep?: { by: Mode; value: number } | undefined
  /** The figure's full view: the same drawing in a modal at the window's height. */
  fullView?: { opened: boolean; onClose: () => void }
  /** Charge (kg), bulk density (kg/m³) and the run's usable case volume (m³, none: the seated one) for the powder fill; a page without a charge shows no fill. */
  powder?: { charge: number | undefined; bulkDensity: number | undefined; volume?: number | undefined } | undefined
}

/** The lands contact in mm, as `seat` takes it. */
type LandsMm = { baseToOgive?: number | undefined; overallLength?: number | undefined }

const landsMm = (cbto: number | undefined, coal: number | undefined): LandsMm | undefined =>
  cbto === undefined && coal === undefined
    ? undefined
    : {
        baseToOgive: cbto === undefined ? undefined : fromSi('length', cbto),
        overallLength: coal === undefined ? undefined : fromSi('length', coal),
      }

type Spec = NonNullable<ReturnType<typeof specOf>>
type Chamber = NonNullable<ReturnType<typeof chamberOf>>
type Shape = NonNullable<ReturnType<typeof shapeOf>>
type Capacity = CartridgeDetail['capacities'][number]
/** A record whose provenance classes its values. */
type Recorded = { provenance?: Provenance | undefined }
type Slots = PreviewProps['slots']

const emptyValue = (): FieldValue => ({ text: '', si: undefined })

/** The barrel length field for `m`, its text in the units shown; empty without a value. */
function barrelFieldValue(units: UnitSystem, m: number | undefined): FieldValue {
  return m === undefined ? emptyValue() : { text: fixedFieldText('barrelLength', units, m), si: m }
}

const detailUrl = (cartridge: PreviewProps['cartridge'], draft: DraftCartridge | undefined) =>
  cartridge && !draft ? `cartridges/${encodeURIComponent(cartridge.id)}` : undefined

const casesUrl = (cartridge: PreviewProps['cartridge'], draft: DraftCartridge | undefined) =>
  cartridge && !draft ? `cases?${new URLSearchParams({ cartridge: cartridge.id, limit: '200' })}` : undefined

const bulletUrl = (id: string | undefined) => (id ? `bullets/${encodeURIComponent(id)}` : undefined)

const nameOf = (draft: DraftCartridge | undefined, cartridge: PreviewProps['cartridge']) =>
  draft?.title ?? cartridge?.name ?? ''

/** The bullet record or design the preview seats: the page's own when linked, else the one searched or picked. */
function useBulletChoice(linked: PreviewProps['linked']) {
  const [bulletId, setBulletId] = useState<string>()
  const [designs, setDesigns] = useState<UserBulletView[]>([])
  /** A bullet design of this browser seated instead of a record. */
  const [design, setDesign] = useState<UserBulletView>()
  const readDesigns = () => {
    storedRecords()
      .then(({ records }) => userBullets(records))
      .then(setDesigns)
      .catch(() => {})
  }
  useEffect(readDesigns, [])
  // a linked preview follows the page's bullet record or design
  const [linkedBullet, linkedDesign] = [linked?.bullet, linked?.design]
  const isLinked = Boolean(linked)
  useEffect(() => {
    if (!isLinked) return
    if (linkedBullet) setBulletId(linkedBullet)
    setDesign(linkedDesign ? designs.find((d) => d.id === linkedDesign) : undefined)
  }, [isLinked, linkedBullet, linkedDesign, designs])
  const record = useRecord<Bullet>(bulletUrl(bulletId))
  return { setBulletId, designs, design, setDesign, readDesigns, record }
}

/** The barrel length field: the gun's or typed, else the default. */
function useBarrel(o: {
  barrelLength: number | undefined
  /** A link's or an opened load's start, with the barrel length it holds as typed, m. */
  initial: PreviewProps['initial']
  barrelDefault: Suggestion | undefined
  resets: number | undefined
  /** The gun's barrel length is measured from a revolver's forcing cone, not the breech face. */
  fromForcingCone: boolean
  system: UnitSystem
  shown: RefObject<UnitSystem>
}) {
  const { barrelLength, barrelDefault, resets, fromForcingCone, system, shown } = o
  const initialBarrel = o.initial?.barrel
  const [barrel, setBarrel] = useState<FieldValue>(() => barrelFieldValue(system, barrelLength))
  /** The barrel length is the gun's or typed: no longer the default. */
  const [barrelTyped, setBarrelTyped] = useState(() => barrelLength !== undefined)
  /** The user typed the barrel length; the firearm's is not typed. */
  const [barrelByUser, setBarrelByUser] = useState(false)
  const defaultBarrel = barrelDefault?.si
  useEffect(() => {
    if (barrelLength === undefined) return
    setBarrel(barrelFieldValue(shown.current, barrelLength))
    setBarrelTyped(true)
    setBarrelByUser(false)
  }, [barrelLength, shown])
  const reference = useRef(fromForcingCone)
  // a length kept from the other end would change the travel by the cylinder run: the default takes over
  useEffect(() => {
    if (reference.current === fromForcingCone) return
    reference.current = fromForcingCone
    if (barrelLength !== undefined || initialBarrel !== undefined) return
    setBarrelTyped(false)
    setBarrelByUser(false)
  }, [fromForcingCone, barrelLength, initialBarrel])
  const resetsSeen = useRef(resets)
  // a reset of the page takes a typed length back to the gun's, else to the default
  useEffect(() => {
    if (resetsSeen.current === resets) return
    resetsSeen.current = resets
    if (barrelLength !== undefined) setBarrel(barrelFieldValue(shown.current, barrelLength))
    setBarrelTyped(barrelLength !== undefined)
    setBarrelByUser(false)
  }, [resets, barrelLength, shown])
  // the default follows the cartridge's class and the Settings until one is typed
  useEffect(() => {
    if (barrelTyped) return
    setBarrel(barrelFieldValue(shown.current, defaultBarrel))
  }, [barrelTyped, defaultBarrel, shown])
  // last: an opened load's typed length stays over the default and over its firearm's, read later
  useEffect(() => {
    if (initialBarrel === undefined) return
    setBarrel(barrelFieldValue(shown.current, initialBarrel))
    setBarrelTyped(true)
    setBarrelByUser(true)
  }, [initialBarrel, barrelLength, shown])
  return { barrel, setBarrel, barrelTyped, setBarrelTyped, barrelByUser, setBarrelByUser }
}

/** A unit switch rewrites the texts from the SI values. */
function useUnitRewrite(
  system: UnitSystem,
  shown: RefObject<UnitSystem>,
  setBarrel: Dispatch<SetStateAction<FieldValue>>,
  setPos: Dispatch<SetStateAction<FieldValue>>,
) {
  useEffect(() => {
    const was = shown.current
    shown.current = system
    const rewrite = (q: 'length' | 'barrelLength') => (f: FieldValue) =>
      f.si === undefined ? f : { text: fixedFieldText(q, system, f.si), si: f.si }
    if (was.barrelLength !== system.barrelLength) setBarrel(rewrite('barrelLength'))
    if (was.length !== system.length) setPos(rewrite('length'))
  }, [system, shown, setBarrel, setPos])
}

/** The record when its table draws, or the design's own. */
function specOf(draftSpec: DraftCartridge['spec'] | undefined, detail: Load<CartridgeDetail>) {
  if (draftSpec) return draftSpec
  return detail.status === 'ok' && drawnTables.has(detail.value.table) ? drawable(detail.value) : undefined
}

/** The bullet's shape in mm whatever the units: a unit switch must not move the bullet. */
function shapeOf(design: UserBulletView | undefined, bulletRecord: Bullet | undefined, units: UnitSystem) {
  return design ? designShape(design.resolved, units) : bulletRecord && bulletDimensions(bulletRecord)
}

/** Why a record whose dimensions cannot form an outline is not seated. */
function refusalOf(shaped: ReturnType<typeof shapeOf>, unit: ReturnType<typeof drawingLengthUnit>) {
  const o = shaped && bulletOutline(shaped, 'sourced', unit)
  return o && 'reason' in o ? o.reason : undefined
}

/** The slider range and the drawing: they depend on the records only, never on the position. */
function fixedOf(
  spec: Spec | undefined,
  chamber: Chamber | undefined,
  shape: Shape | undefined,
  lands: LandsMm | undefined,
) {
  if (!spec || !chamber || !shape) return
  const contact = leadeContact(chamber, shape.diameter)
  const outline = bulletOutline(shape)
  const chamberCoal =
    'z' in contact && 'noseLength' in outline && !outline.noseAssumed ? contact.z + outline.noseLength : undefined
  const contactCoal = landsContactCoal(shape, lands) ?? chamberCoal
  const range = coalRange(chamber, shape, contactCoal)
  const drawn = previewDrawn(spec.values, spec.table, range[1] + 2)
  if ('missing' in drawn) return { range, missing: drawn.missing }
  return { range, drawn }
}

/** The records the seating reads: cartridge, capacity, bullet, the shape and its outline. */
function useGeometry(o: {
  draft: DraftCartridge | undefined
  detail: Load<CartridgeDetail>
  record: Load<Bullet>
  design: UserBulletView | undefined
  values: BulletValues | undefined
  baseType: BaseType | undefined
  caseLength: number | undefined
  shown: RefObject<UnitSystem>
  lands: LandsMm | undefined
  /** The firearm's freebore, mm: the chamber's leade start s. */
  freebore: number | undefined
  /** The page's length unit, for the lengths in a refusal's reason. */
  unit: ReturnType<typeof drawingLengthUnit>
}) {
  const { draft, detail, record, design: chosen, values, baseType, caseLength, shown, lands, freebore, unit } = o
  const draftSpec = draft?.spec
  // the record's own spec, apart from a typed L3: the seating starts again only when it changes
  const own = useMemo(() => specOf(draftSpec, detail), [draftSpec, detail])
  const spec = useMemo(
    () => (own && caseLength !== undefined ? withCaseLength(own, caseLength) : own),
    [own, caseLength],
  )
  const chamber = useMemo(() => {
    const c = spec && chamberOf(spec.values)
    return c && freebore !== undefined ? { ...c, leadeStart: freebore } : c
  }, [spec, freebore])
  const capacities = capacitiesOf(detail)
  // the typed values in place, one object per record, design or values, so the shape is not rebuilt for each render
  const design = useMemo(
    () =>
      chosen && values
        ? {
            ...chosen,
            resolved: {
              ...chosen.resolved,
              record: typedBullet(chosen.resolved.record, values, baseType),
            },
          }
        : chosen,
    [chosen, values, baseType],
  )
  const bulletRecord = useMemo(
    () =>
      record.status === 'ok' && !chosen
        ? values
          ? typedBullet(record.value, values, baseType)
          : record.value
        : undefined,
    [record, chosen, values, baseType],
  )
  const shaped = useMemo(() => shapeOf(design, bulletRecord, shown.current), [design, bulletRecord, shown])
  // a record whose dimensions cannot form an outline is not seated; its reason is shown
  const refused = useMemo(() => refusalOf(shaped, unit), [shaped, unit])
  const shape = refused ? undefined : shaped
  const fixed = useMemo(() => fixedOf(spec, chamber, shape, lands), [spec, chamber, shape, lands])
  /** The record or design with the typed values in place. */
  const bulletNow = design ? design.resolved.record : bulletRecord
  return { spec, own, chamber, capacities, bulletRecord, bulletNow, shaped, refused, shape, fixed }
}

const capacitiesOf = (detail: Load<CartridgeDetail>): Capacity[] =>
  detail.status === 'ok' ? detail.value.capacities : []

/** The seating a new bullet or cartridge starts at: the given one, else L6, else the middle of the range. */
function startOf(
  range: readonly [number, number],
  chamber: Chamber,
  by: Mode | undefined,
  value: number | undefined,
  canCbto: boolean,
) {
  // CBTO only with a base to ogive
  const given = value !== undefined && (by === 'overallLength' || canCbto)
  const si = given ? value : toSi('length', chamber.cartridgeL6 ?? (range[0] + range[1]) / 2)
  const mode: Mode = given && by === 'baseToOgive' ? 'baseToOgive' : 'overallLength'
  return { si, mode }
}

/** Starts the position at a new bullet or cartridge; a design starts empty. */
function useStart(o: {
  range: readonly [number, number] | undefined
  chamber: Chamber | undefined
  /** What the seating starts for, apart from a typed L3: the same one keeps the position. */
  startFor: unknown
  designed: boolean
  shape: Shape | undefined
  canCbto: boolean
  mode: Mode
  initial: PreviewProps['initial']
  shown: RefObject<UnitSystem>
  setMode: Dispatch<SetStateAction<Mode>>
  setPos: Dispatch<SetStateAction<FieldValue>>
  setStarted: Dispatch<SetStateAction<{ si: number; mode: Mode } | undefined>>
}) {
  const { range, chamber, designed, shape, canCbto, mode, shown, setMode, setPos, setStarted } = o
  const [initialBy, initialValue] = [o.initial?.seating?.by, o.initial?.seating?.value]
  const { startFor } = o
  const startedFor = useRef<unknown[]>(undefined)
  useEffect(() => {
    // a design starts empty: a seating the user did not enter would be a default
    if (!range || !chamber || designed) return
    // a typed L3 rebuilds the chamber: the chosen position stays, its depth and volume follow
    const key = [startFor, shape, initialBy, initialValue, canCbto]
    const same = startedFor.current?.every((v, i) => v === key[i])
    startedFor.current = key
    if (same) return
    const start = startOf(range, chamber, initialBy, initialValue, canCbto)
    setMode(start.mode)
    setPos({ text: fixedFieldText('length', shown.current, start.si), si: start.si })
    setStarted(start)
  }, [range, chamber, startFor, shape, designed, initialBy, initialValue, canCbto, shown, setMode, setPos, setStarted])
  // a bullet without a base-to-ogive cannot keep a CBTO entered for the one before
  useEffect(() => {
    if (!designed || !shape || canCbto || mode !== 'baseToOgive') return
    setMode('overallLength')
    setPos(emptyValue())
  }, [designed, shape, canCbto, mode, setMode, setPos])
}

const positive = (si: number | undefined) => (si !== undefined && si > 0 ? si : undefined)

/** The bullet seated by a length (mm), for the preview's position and each step of a seating ladder. */
function seatBuilder(o: {
  chamber: Chamber | undefined
  shape: Shape | undefined
  mode: Mode
  canCbto: boolean
  /** The water (g) the case holds. */
  water: number | undefined
  barrel: number | undefined
  cylinder: RevolverCylinder | undefined
  lands: LandsMm | undefined
  /** The page's length unit, for the lengths in the outline's notes. */
  unit: ReturnType<typeof drawingLengthUnit>
}) {
  const { chamber, shape, mode, canCbto, water, barrel, cylinder, lands, unit } = o
  if (!chamber || !shape || (mode === 'baseToOgive' && !canCbto)) return
  return (by: number) =>
    seat({
      bullet: shape,
      chamber,
      waterCapacity: water,
      waterDensity: waterDensityGramsPerCm3,
      barrelLength: barrel === undefined ? undefined : fromSi('length', barrel),
      cylinder,
      by: { kind: mode, value: by },
      lands,
      unit,
    })
}

/** The case volume to the mouth, m³: the measured one, else the water of the capacity record or the case record. */
const caseVolumeOf = (measured: number | undefined, water: UsedWater | undefined) =>
  measured !== undefined ? measured : water && waterVolume(water.grams)

type SeatFn = ReturnType<typeof seatBuilder>

/** The seating of the figure: a seating ladder step in the field's mode, else the field's seating. */
function ladderSeating(
  seatBy: SeatFn,
  ladder: { by: Mode | undefined; value: number | undefined },
  mode: Mode,
  seating: Seating | undefined,
) {
  return seatBy && ladder.by === mode && ladder.value !== undefined ? seatBy(fromSi('length', ladder.value)) : seating
}

type Seated3 = { coal: number; cbto: number | undefined } | undefined

/** The views laid out for the seated lengths; the part that does not follow them is built once. */
type ViewsAt = (seated: Seated3) => ReturnType<ReturnType<typeof figureViewBuilder>>

const noViews: ViewsAt = () => ({})

/** The card's Cartridge, Chamber and Combined views; the Cartridge view's L6 is the seated COAL. */
function cardViewsOf(
  spec: Spec | undefined,
  designer: boolean,
  drawn: Parameters<typeof figureViewBuilder>[1],
  unit: Parameters<typeof figureViewBuilder>[2],
): ViewsAt {
  return spec && !designer ? figureViewBuilder(spec, drawn, unit) : noViews
}

/** Level where the card's panel is wider than tall; a design draws it level only, in the room under its own drawing, framed to the combined view. */
function levelViewsOf(
  spec: Spec | undefined,
  drawIt: boolean,
  designer: boolean,
  drawn: Parameters<typeof figureViewBuilder>[1],
  unit: Parameters<typeof figureViewBuilder>[2],
): ViewsAt {
  return spec && drawIt ? figureViewBuilder(spec, drawn, unit, 'print', designer ? ['combined'] : undefined) : noViews
}

/** The seating mode's length minus COAL: the slider and the ladder show the mode's length. */
const ladderShiftOf = (shape: Shape | undefined, mode: Mode) =>
  shape?.baseToOgive !== undefined && mode === 'baseToOgive' ? shape.baseToOgive - shape.length : 0

function seatAtOf(
  seatBy: SeatFn,
  range: readonly [number, number] | undefined,
  mode: Mode,
  shift: number,
): SeatingLengths | undefined {
  if (!seatBy || !range) return undefined
  return {
    lengthKind: mode,
    range: [toSi('length', range[0] + shift), toSi('length', range[1] + shift)],
    at: (by) => {
      const s = seatBy(fromSi('length', by))
      const cylinder = cylinderSi(s)
      return {
        volume: s.volumeBehindBullet && unitsOf.capacity.cm3.toSi(s.volumeBehindBullet.value),
        travel: s.travel && toSi('length', s.travel.value),
        jump: s.jump.value === undefined ? undefined : toSi('length', s.jump.value),
        cavityRange: cavityRangeOf(s),
        cylinderGap: cylinder && { gap: cylinder.gap, exit: cylinder.exit },
        cylinderRun: cylinder?.run,
      }
    },
  }
}

/** The seating's cavity bracket in m³. */
const cavityRangeOf = (s: Seating | undefined): CavityRange | undefined =>
  s?.cavityRange && {
    low: unitsOf.capacity.cm3.toSi(s.cavityRange.low),
    high: unitsOf.capacity.cm3.toSi(s.cavityRange.high),
  }

const figureOf = (spec: Spec | undefined, seating: Seating | undefined) =>
  spec && seating
    ? {
        values: spec.values,
        table: spec.table,
        bullet: seating.outline.points,
        base: seating.basePosition,
      }
    : undefined

/** A measured capacity takes the spread of the chosen brass group when the measured value is the group's. */
function capacityOf(
  water: { grams: number; source: 'measured' | 'capacity' | 'case' } | undefined,
  records: readonly Capacity[],
  own: readonly OwnCase[] | undefined,
  ownId: string | undefined,
) {
  if (!water) return
  const group = own?.find((c) => c.id === ownId)
  const theirs = group?.grams !== undefined && Math.abs(group.grams - water.grams) <= 1e-9 * water.grams
  return capacityFraction({ ...water, spread: theirs ? group.spread : undefined, records })
}

/** The seating's revolver cylinder in m. */
const cylinderSi = (s: Seating | undefined): Seated['cylinder'] => {
  const c = s?.cylinder
  if (!c) return
  const run = c.run === undefined ? undefined : toSi('length', c.run)
  const [gap, exit] = [toSi('length', c.gap), toSi('length', c.exit)]
  return { gap, exit, from: c.from, ...(run !== undefined && { run }) }
}

/** The seated volume, cavity and lengths in SI, each where the seating has it. */
function seatedValues(seating: Seating | undefined) {
  const [volume, travel] = [seating?.volumeBehindBullet?.value, seating?.travel?.value]
  const [coal, cbto, depth] = [seating?.coal.value, seating?.cbto?.value, seating?.depth.value]
  const jump = seating?.jump.value
  const cavityRange = cavityRangeOf(seating)
  const cylinder = cylinderSi(seating)
  return {
    ...(cylinder && { cylinder }),
    ...(volume !== undefined && { volume: unitsOf.capacity.cm3.toSi(volume) }),
    ...(cavityRange && { cavityRange }),
    ...(travel !== undefined && { travel: toSi('length', travel) }),
    ...(coal !== undefined && { overallLength: toSi('length', coal) }),
    ...(cbto !== undefined && { baseToOgive: toSi('length', cbto) }),
    ...(depth !== undefined && { depth: toSi('length', depth) }),
    ...(jump !== undefined && { jump: toSi('length', jump) }),
  }
}

/** Where the water comes from and its class; `maker` is the name of the case maker of the record it comes from, `brass` the chosen brass record once read. */
const waterFrom = (
  water: UsedWater,
  maker: string | undefined,
  brass: Recorded | undefined,
): NonNullable<Seated['water']> => {
  const record = water.source === 'case' ? brass : water.record
  const sources = record?.provenance?.sources.flatMap((s) => s.title ?? s.publisher ?? [])
  const confidence =
    water.source === 'measured'
      ? measuredConfidence
      : ((record && recordConfidence(record, 'waterCapacity', maker)) ?? unknownConfidence)
  return { from: water.source, ...(sources?.length && { sources }), confidence }
}

/** The seating's class: worked out from the sheet at the start, else the user's own. */
const seatingConfidenceOf = (atStart: boolean | undefined, sheet: Confidence | undefined) =>
  (atStart && sheet && computedConfidence([sheet])) || typedConfidence

/** The class of the cartridge sheet's values the start seating is worked out from; none for a design or a saved seating. */
const sheetConfidence = (designed: boolean, saved: unknown, detail: Load<CartridgeDetail>) =>
  !designed && !saved && detail.status === 'ok' ? recordConfidence(detail.value, 'values') : undefined

/** What the page's fields follow, from the seating; none seated reports `{}`. */
function seatedReport(o: {
  caseVolume: number | undefined
  unseated: BelowMouth | undefined
  seating: Seating | undefined
  barrel: number | undefined
  mode: Mode
  atStart: boolean
  figure: Seated['figure']
  capacity: Seated['capacity']
  noCapacity: boolean
  water: UsedWater | undefined
  /** The name of the case maker of the capacity or brass record the water comes from. */
  capacityMaker: string | undefined
  /** The chosen brass record, read in full for the provenance of its stated capacity. */
  brass: Recorded | undefined
  barrelByUser: boolean
  barrelInvalid: boolean
  /** The confidence class of the sheet the start seating is worked out from; none for a design or a saved seating. */
  sheet: Confidence | undefined
}): Seated {
  const { caseVolume, unseated, seating, barrel, mode, atStart, figure, capacity } = o
  const coal = seating?.coal.value
  return {
    ...(caseVolume !== undefined && { caseVolume }),
    ...(o.noCapacity && { noCapacity: true }),
    ...(caseVolume !== undefined && capacity && { capacity }),
    ...(caseVolume !== undefined && o.water && { water: waterFrom(o.water, o.capacityMaker, o.brass) }),
    ...(unseated && { unseated }),
    ...seatedValues(seating),
    ...(coal !== undefined && barrel !== undefined && { barrel }),
    ...(barrel !== undefined && o.barrelByUser && { barrelTyped: true }),
    ...(barrel !== undefined && { barrelField: barrel }),
    ...(o.barrelInvalid && { barrelInvalid: true }),
    ...(coal !== undefined && {
      mode,
      atStart,
      seatingConfidence: seatingConfidenceOf(atStart, o.sheet),
    }),
    ...(figure && { figure }),
  }
}

/** The wait after the last slider move before the page gets the seated values, ms. */
const slideWait = 150

/** The page recomputes from the report, so it goes in a transition behind the next slider move; while sliding only the last report goes, after `slideWait` ms or at once on release. */
function useReportSeated(onSeated: (values: Seated) => void, o: Parameters<typeof seatedReport>[0], sliding: boolean) {
  const seated = useRef(onSeated)
  seated.current = onSeated
  const send = useMemo(() => trailing<Seated>((values) => startTransition(() => seated.current(values)), slideWait), [])
  useEffect(() => () => send.cancel(), [send])
  const { caseVolume, unseated, seating, barrel, mode, atStart, figure, capacity, noCapacity } = o
  const { barrelByUser, barrelInvalid, sheet, capacityMaker, brass } = o
  const water = o.water && waterFrom(o.water, capacityMaker, brass)
  const key = [
    caseVolume,
    noCapacity,
    JSON.stringify(water),
    capacity?.fraction,
    JSON.stringify(unseated),
    seating?.volumeBehindBullet?.value,
    seating?.cavityRange?.low,
    seating?.cavityRange?.high,
    seating?.travel?.value,
    seating?.coal.value,
    seating?.cbto?.value,
    seating?.depth.value,
    seating?.jump.value,
    JSON.stringify(seating?.cylinder),
    barrel,
    barrelByUser,
    barrelInvalid,
    mode,
    atStart,
    sheet?.class,
  ]
  // no seated bullet reports {}: the page forgets the earlier seating
  useEffect(() => {
    const values = seatedReport({
      caseVolume,
      unseated,
      seating,
      barrel,
      mode,
      atStart,
      figure,
      capacity,
      noCapacity,
      water: o.water,
      capacityMaker,
      brass,
      barrelByUser,
      barrelInvalid,
      sheet,
    })
    if (sliding) return send.push(values)
    send.cancel()
    startTransition(() => seated.current(values))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the reported values only, not the seating object
  }, [...key, figure, sliding])
}

/** The seated lengths; while the slider moves, as they were `slideWait` ms after its last move. */
function useRestedLengths(s: Seating | undefined, sliding: boolean) {
  const [coal, cbto] = [s?.coal.value, s?.cbto?.value]
  const [rested, setRested] = useState({ coal, cbto })
  useEffect(() => {
    const rest = () => setRested((r) => (r.coal === coal && r.cbto === cbto ? r : { coal, cbto }))
    if (!sliding) return rest()
    const timer = setTimeout(rest, slideWait)
    return () => clearTimeout(timer)
  }, [coal, cbto, sliding])
  return sliding ? rested : { coal, cbto }
}

function useLive(announce: string) {
  const { language } = useTranslation()
  const [live, setLive] = useState('')
  const wordedIn = useRef(language)
  useEffect(() => {
    // a language switch words the same values again: no wait for the values to rest
    if (wordedIn.current !== language) {
      wordedIn.current = language
      return setLive(announce)
    }
    const timer = setTimeout(() => setLive(announce), 600)
    return () => clearTimeout(timer)
  }, [announce, language])
  return live
}

type UnseatedArgs = {
  chosenBullet: Partial<Bullet> | undefined
  seating: unknown
  cartridgeRead: boolean
  detail: Load<CartridgeDetail>
  shape: Shape | undefined
  chamber: Chamber | undefined
  shaped: boolean
  refused: boolean
  seatMode: Mode
  seatValue: number | undefined
  initialSeat: NonNullable<PreviewProps['initial']>['seating']
  canCbto: boolean
}

/** A bullet chosen and not seated takes an estimated volume below the mouth, never none. */
function useUnseated(a: UnseatedArgs): BelowMouth | undefined {
  const { chosenBullet, seating, cartridgeRead, detail, shape, chamber } = a
  const { shaped, refused, seatMode, seatValue, initialSeat, canCbto } = a
  const cbtoMissing = seatMode === 'baseToOgive' && !canCbto
  const groove = detail.status === 'ok' ? cartridgeDiameters(detail.value)?.groove : undefined
  // the COAL entered or loaded, when the seating is by COAL
  const coal =
    seatMode === 'overallLength'
      ? (seatValue ?? (initialSeat?.by === 'overallLength' ? fromSi('length', initialSeat.value) : undefined))
      : undefined
  return useMemo(
    () =>
      chosenBullet && !seating && cartridgeRead
        ? belowMouth({
            record: chosenBullet,
            shape,
            groove,
            chamber,
            coal,
            because: unseatedBecause({ shaped, refused, chamber: !!chamber, cbto: cbtoMissing }),
          })
        : undefined,
    [chosenBullet, seating, cartridgeRead, shape, groove, chamber, coal, shaped, refused, cbtoMissing],
  )
}

/** The lands contact in mm, rebuilt only when a length changes, so the seating is not for each render. */
function useLands(l: PreviewProps['lands']) {
  const [cbto, coal] = [l?.baseToOgive, l?.overallLength]
  return useMemo(() => landsMm(cbto, coal), [cbto, coal])
}

/** The revolver cylinder in mm, as the seating takes it. */
function useCylinder(c: PreviewProps['cylinder']) {
  const [gap, fromForcingCone] = [c?.gap, c?.fromForcingCone]
  return useMemo(
    () =>
      gap === undefined || fromForcingCone === undefined ? undefined : { gap: fromSi('length', gap), fromForcingCone },
    [gap, fromForcingCone],
  )
}

/** The chosen brass record in full, for the provenance of its stated capacity; none while it is read or states none. */
function useBrass(chosenCase: CaseSummary | undefined): Recorded | undefined {
  const brass = useRecord<Recorded & { id: string }>(
    chosenCase?.waterCapacity === undefined ? undefined : `cases/${encodeURIComponent(chosenCase.id)}`,
  )
  // the state holds the earlier case's record until the effect reads the new one
  return brass.status === 'ok' && brass.value.id === chosenCase?.id ? brass.value : undefined
}

/** A choice the page holds where it passes its setter, else the preview's own. */
function useChoice(lifted: string | undefined, onLifted: ((id: string | undefined) => void) | undefined) {
  const [own, setOwn] = useState<string | undefined>(undefined)
  return [onLifted ? lifted : own, onLifted ?? setOwn] as const
}

/** The records' water, and the water with a measured value typed over it. */
function watersOf<T extends Parameters<typeof usedWater>[0]['capacities'][number]>(o: {
  measured: number | undefined
  capacities: readonly T[]
  capacityId: string | undefined
  cartridgeDefault: T | undefined
  stated: number | undefined
  pendingCase: boolean
}) {
  const { measured, ...records } = o
  const stock = usedWater(records)
  const water = usedWater({
    measured: measured === undefined ? undefined : waterGrams(measured),
    ...records,
  })
  return { stock, capacity: stock?.record, water }
}

/** The name of the case maker of the capacity or brass record the water comes from. */
const capacityMakerOf = (
  water: UsedWater<Capacity> | undefined,
  chosenCase: CaseSummary | undefined,
  names: ReturnType<typeof useManufacturerNames>,
) => {
  const maker = water?.source === 'case' ? chosenCase?.manufacturer : water?.record?.caseManufacturer
  return maker === undefined ? undefined : refName(names, maker) || undefined
}

/** Whether a read cartridge record gives no case capacity; a design's outline gives its volume, and a brass record still being read may state one. */
const noCapacityOf = (
  designed: boolean,
  detail: Load<CartridgeDetail>,
  pendingCase: boolean,
  water: UsedWater | undefined,
) => !designed && detail.status === 'ok' && !pendingCase && water === undefined

/** The seating the figure draws: the ladder step's where the ladder is by the mode, else `seating`. */
function useLadderSeating(
  seatBy: SeatFn,
  ladderStep: PreviewProps['ladderStep'],
  seatMode: Mode,
  seating: Seating | undefined,
) {
  const [stepBy, stepValue] = [ladderStep?.by, ladderStep?.value]
  return useMemo(
    () => ladderSeating(seatBy, { by: stepBy, value: stepValue }, seatMode, seating),
    [seatBy, stepBy, stepValue, seatMode, seating],
  )
}

/** The seated position is where the preview last started by itself, in the same mode. */
const isAtStart = (pos: FieldValue, mode: Mode, started: { si: number; mode: Mode } | undefined) =>
  pos.si === started?.si && mode === started?.mode

/** The seating's state and values: every hook of the preview, so its parts only draw. */
function useSeatingModel(p: PreviewProps) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { cartridge, draft, system, initial, onSeatLadder, slots, view = 'combined' } = p
  const { measuredWaterCapacity = emptyValue(), ladderStep } = p
  const id = useId().replace(/:/g, '')
  const detail = useRecord<CartridgeDetail>(detailUrl(cartridge, draft))
  const designed = draft !== undefined
  /** The designer page: its own drawing is above, its controls in one section. */
  const designer = isDesigner(draft)
  const name = nameOf(draft, cartridge)
  const bullet = useBulletChoice(p.linked)
  const lands = useLands(p.lands)
  const cylinder = useCylinder(p.cylinder)
  const { design, record } = bullet
  const names = useManufacturerNames()
  const [capacityId, setCapacityId] = useChoice(p.capacityId, p.onCapacityId)
  const caseList = useRecord<{ items: CaseSummary[] }>(casesUrl(cartridge, draft))
  const [caseId, setCaseId] = useChoice(p.caseId, p.onCaseId)
  const shown = useRef(system)
  const { barrel, setBarrel, barrelTyped, setBarrelTyped, barrelByUser, setBarrelByUser } = useBarrel({
    barrelLength: p.barrelLength,
    initial: p.initial,
    barrelDefault: p.barrelDefault,
    resets: p.barrelResets,
    fromForcingCone: p.cylinder?.fromForcingCone ?? false,
    system,
    shown,
  })
  const [mode, setMode] = useState<Mode>('overallLength')
  const [pos, setPos] = useState<FieldValue>(emptyValue)
  /** The position and mode the preview last started at by itself. */
  const [started, setStarted] = useState<{ si: number; mode: Mode }>()
  useUnitRewrite(system, shown, setBarrel, setPos)
  const { spec, own, chamber, capacities, shape, fixed, ...geometry } = useGeometry({
    values: p.linked?.values,
    baseType: p.linked?.baseType,
    caseLength: p.linked?.caseLength,
    draft,
    detail,
    record,
    design,
    shown,
    lands,
    freebore: p.freebore === undefined ? undefined : fromSi('length', p.freebore),
    unit: drawingLengthUnit(system),
  })
  const chosenCase = caseList.status === 'ok' ? caseList.value.items.find((c) => c.id === caseId) : undefined
  // a case record is chosen but not read (loading, failed or no longer listed): no other record stands in
  const pendingCase = caseId !== undefined && chosenCase === undefined
  const brass = useBrass(chosenCase)
  // apart from `fixed`: a unit switch relabels the drawing and keeps the seating position
  const unit = drawingLengthUnit(system)
  const canCbto = shape?.baseToOgive !== undefined
  const range = fixed?.range
  useStart({
    range,
    chamber,
    startFor: own,
    designed,
    shape,
    canCbto,
    mode,
    initial,
    shown,
    setMode,
    setPos,
    setStarted,
  })

  // the slider and field follow the pointer; what the position computes renders after them and gives way to the next move, the mode in step so a seating never mixes the two
  const { pos: seatPos, mode: seatMode } = useDeferredValue(useMemo(() => ({ pos, mode }), [pos, mode]))
  const value = lengthMm(pos)
  const seatValue = lengthMm(seatPos)
  const measured = positive(measuredWaterCapacity.si)
  const { stock, capacity, water } = watersOf({
    measured,
    capacities,
    capacityId,
    cartridgeDefault: detail.status === 'ok' ? defaultCapacity(detail.value, capacities) : undefined,
    stated: chosenCase?.waterCapacity,
    pendingCase,
  })
  const waterUsed = water?.grams
  const seatBy = useMemo(
    () =>
      seatBuilder({
        chamber,
        shape,
        mode: seatMode,
        canCbto,
        water: waterUsed,
        barrel: barrel.si,
        cylinder,
        lands,
        unit,
      }),
    [chamber, shape, seatMode, canCbto, waterUsed, barrel.si, cylinder, lands, unit],
  )
  const seating = useMemo(
    () => (seatBy && seatValue !== undefined ? seatBy(seatValue) : undefined),
    [seatBy, seatValue],
  )
  const figureSeating = useLadderSeating(seatBy, ladderStep, seatMode, seating)
  /** Set by the slider's moves, cleared by its release. */
  const [sliding, setSliding] = useState(false)
  // Combined without dimensions, each side's figure with them, as on the cartridge page; one frame reaching the longest COAL keeps the tip in view and the outline put; in the card the Cartridge view's L6 is the seated COAL, plus CBTO
  const inCard = isCard(slots, designer)
  const drawn = fixed?.drawn
  const cardViews = useMemo(() => cardViewsOf(spec, designer, drawn, unit), [spec, designer, drawn, unit])
  const levelViews = useMemo(
    () => levelViewsOf(spec, inCard || designer, designer, drawn, unit),
    [spec, inCard, designer, drawn, unit],
  )
  // the dimension layout is the costly part of a move: while sliding the lengths follow when the slider rests, the bullet each move
  const { coal: shownCoal, cbto: shownCbto } = useRestedLengths(figureSeating, sliding)
  const models = useMemo(
    () => cardViews(inCard ? coalOf(shownCoal, shownCbto) : undefined),
    [cardViews, inCard, shownCoal, shownCbto],
  )
  const levelModels = useMemo(() => levelViews(coalOf(shownCoal, shownCbto)), [levelViews, shownCoal, shownCbto])
  // the slider's range in the mode's length, for the seating ladder
  const ladderShift = ladderShiftOf(shape, mode)
  const seatShift = ladderShiftOf(shape, seatMode)
  const seatAt = useMemo(() => seatAtOf(seatBy, range, seatMode, seatShift), [seatBy, range, seatMode, seatShift])
  const onSeatAt = useRef(onSeatLadder)
  onSeatAt.current = onSeatLadder
  useEffect(() => {
    onSeatAt.current?.(seatAt)
    return () => onSeatAt.current?.(undefined)
  }, [seatAt])

  const figure = useMemo(() => figureOf(spec, seating), [spec, seating])
  const atStart = isAtStart(seatPos, seatMode, started)
  const caseVolume = caseVolumeOf(measured, water)
  const { bulletNow: chosenBullet, shaped, refused } = geometry
  const initialSeat = initial?.seating
  const unseated = useUnseated({
    chosenBullet,
    seating,
    cartridgeRead: draft !== undefined || detail.status === 'ok',
    detail,
    shape,
    chamber,
    shaped: !!shaped,
    refused: !!refused,
    seatMode,
    seatValue,
    initialSeat,
    canCbto,
  })
  useReportSeated(
    p.onSeated,
    {
      caseVolume,
      unseated,
      seating,
      barrel: barrel.si,
      mode: seatMode,
      atStart,
      figure,
      capacity: capacityOf(water, capacities, p.ownCases, p.ownCaseId),
      noCapacity: noCapacityOf(designed, detail, pendingCase, water),
      water,
      capacityMaker: capacityMakerOf(water, chosenCase, names),
      brass,
      barrelByUser,
      barrelInvalid:
        barrel.text.trim() !== '' && fieldError(barrelLengthSpec, barrel, system, linguiOf('en')) !== undefined,
      sheet: sheetConfidence(designed, initialSeat, detail),
    },
    sliding,
  )

  const fmt = unitFormats(system)
  const fill = seatedFill(p.powder, figureSeating)
  const contact = contactText(seating, fmt.mm, t)
  /** The workbench's cards: the fields there show what the rows below leave out. */
  const card = inCard
  const warnings = warningsOf(seating, chamber, designed, contact, fmt.mm, t)
  const live = useLive(announceOf(seating, fmt.mm, t, i18n))

  function changeMode(next: Mode) {
    if (next === mode || !shape) return
    const moved = movedPosition(value, next, shape, system)
    if (moved) setPos(moved)
    setMode(next)
  }

  return {
    ...geometry,
    ...bullet,
    ...fmt,
    p,
    id,
    detail,
    designed,
    designer,
    name,
    names,
    spec,
    chamber,
    capacities,
    capacity,
    stock,
    unseated,
    caseList,
    chosenCase,
    setCaseId,
    shape,
    fixed,
    range,
    view,
    slots,
    system,
    barrel,
    barrelTyped,
    barrelByUser,
    setBarrel,
    setBarrelTyped,
    setBarrelByUser,
    mode,
    pos,
    setPos,
    started,
    setCapacityId,
    seating,
    figureSeating,
    model: models[view],
    levelModel: levelModels[view],
    ladderShift,
    contact,
    card,
    warnings,
    live,
    changeMode,
    setSliding,
    canCbto,
    measuredWaterCapacity,
    fill,
  }
}

type Model = ReturnType<typeof useSeatingModel>

const isDesigner = (draft: DraftCartridge | undefined) => draft !== undefined && !draft.card
const isCard = (slots: Slots, designer: boolean) => Boolean(slots) && !designer
const coalOf = (coal: number | undefined, cbto: number | undefined): Seated3 =>
  coal === undefined ? undefined : { coal, cbto }
const lengthMm = (pos: FieldValue) => (pos.si === undefined ? undefined : fromSi('length', pos.si))

/** The length formats of the units shown: `len` the number, `mm` with its symbol, `vol` a cm³ volume. */
function unitFormats(system: UnitSystem) {
  const length = system.length
  const len = (x: number) => formatQuantity('length', system, toSi('length', x))
  return {
    length,
    len,
    mm: (x: number) => `${len(x)} ${length.symbol}`,
    vol: (cm3: number) => withUnit('capacity', system, unitsOf.capacity.cm3.toSi(cm3)),
  }
}

const contactText = (seating: Seating | undefined, mm: (x: number) => string, t: T) =>
  seating?.contact &&
  (seating.jump.source === 'lands'
    ? t('The bullet touches the lands (measured) at {coal} COAL and is not moved back.', {
        coal: mm(seating.contactCoal as number),
      })
    : t('The bullet touches the leade ({tag}) at {coal} COAL and is not moved back.', {
        tag: t(tagText[seating.jump.tag]),
        coal: mm(seating.contactCoal as number),
      }))

function warningsOf(
  seating: Seating | undefined,
  chamber: Chamber | undefined,
  designed: boolean,
  contact: string | false | undefined,
  mm: (x: number) => string,
  t: T,
) {
  const above =
    seating?.aboveL6 &&
    chamber?.cartridgeL6 !== undefined &&
    (designed
      ? t('Above the cartridge L6 of {length}', { length: mm(chamber.cartridgeL6) })
      : t('Above the CIP maximum L6 of {length}', { length: mm(chamber.cartridgeL6) }))
  return [above, contact].filter((w): w is string => !!w)
}

const jumpText = (s: Seating, mm: (x: number) => string, t: T, i18n: I18n) =>
  s.jump.value === undefined
    ? translateMessage(jumpNote(s.jump), i18n)
    : `${mm(s.jump.value)}, ${t(tagText[s.jump.tag])}`

function announceOf(seating: Seating | undefined, mm: (x: number) => string, t: T, i18n: I18n) {
  if (!seating) return ''
  const values = {
    coal: mm(seating.coal.value),
    depth: mm(seating.depth.value),
    jump: jumpText(seating, mm, t, i18n),
  }
  if (!seating.contact) return t('COAL {coal}, seating depth {depth}, jump {jump}.', values)
  return seating.jump.source === 'lands'
    ? t('COAL {coal}, seating depth {depth}, jump {jump}, contact with the lands.', values)
    : t('COAL {coal}, seating depth {depth}, jump {jump}, contact with leade.', values)
}

/** The position in the other mode's length, or undefined when the bullet gives no shift. */
function movedPosition(
  value: number | undefined,
  next: Mode,
  shape: Shape,
  system: UnitSystem,
): FieldValue | undefined {
  if (value === undefined || shape.baseToOgive === undefined) return undefined
  const shift = shape.baseToOgive - shape.length
  const mmValue = next === 'baseToOgive' ? value + shift : value - shift
  return {
    text: fixedFieldText('length', system, toSi('length', mmValue)),
    si: toSi('length', mmValue),
  }
}

/** What stands in for the preview while the record loads, fails or lacks a drawing; else the spec and chamber. */
function gateOf(m: Model, t: T): { gate: ReactNode } | { spec: Spec; chamber: Chamber } {
  const { designed, detail, spec, chamber, name } = m
  if (!designed && (detail.status === 'loading' || detail.status === 'none'))
    return { gate: <Loading what="the cartridge record" inline /> }
  if (!designed && detail.status === 'error') return { gate: <p>{t(notReached)}</p> }
  if (spec && chamber) return { spec, chamber }
  return {
    gate: (
      <p>
        {designed
          ? t('Not given: the cartridge L3, which the seating needs.')
          : t('No CIP cartridge and chamber drawing for {name}.', {
              name,
            })}
      </p>
    ),
  }
}

/** A part in its slot, or in place without slots; nothing while the slot is not mounted. */
function put(slots: Slots, node: ReactNode, target: HTMLElement | null | undefined) {
  if (!slots) return node
  return target ? createPortal(node, target) : null
}

/** A part in its own slot when the page gives one, else in place. */
function aside(slots: Slots, node: ReactNode, target: HTMLElement | null | undefined) {
  if (!slots || target === undefined) return node
  return target ? createPortal(node, target) : null
}

/** The workbench row's control height for the brass and capacity selects, the theme's elsewhere. */
const rowSize = (m: Model) => (m.slots?.choices ? { size: controlSize.row.input } : {})

/** The capacity record's description: its water, and its case maker when it has one. */
function capacityText(c: Capacity, names: Model['names'], t: T) {
  const values = { id: c.id, grams: c.waterCapacity.value }
  return c.caseManufacturer
    ? t('{id}: {grams} g water, {maker}', {
        ...values,
        maker: refName(names, c.caseManufacturer) || c.caseManufacturer,
      })
    : t('{id}: {grams} g water', values)
}

/** The barrel length the preview seats against: above 0. */
export const barrelLengthSpec = {
  key: 'barrel',
  label: /*i18n*/ { id: 'seatingPreview.barrelLength', message: 'Barrel length' },
  quantity: 'barrelLength',
  min: 0,
  positive: true,
} as const satisfies FieldSpec

function BarrelField({ m }: { m: Model }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const [left, setLeft] = useState(false)
  const { system, barrel, barrelTyped } = m
  const barrelDefault = m.p.barrelDefault
  const reset = m.p.onResetBarrel
  return (
    <NumberField
      spec={{
        ...barrelLengthSpec,
        help: m.p.cylinder?.fromForcingCone
          ? /*i18n*/ {
              id: 'seatingPreview.barrelFromForcingCone',
              message: 'From the forcing cone, as the firearm states.',
            }
          : /*i18n*/ { id: 'seatingPreview.barrelFromBreech', message: 'From the breech face.' },
      }}
      system={system}
      value={barrel}
      // shown once left, so "0." on the way to "0.5" is no error; Run refuses it regardless
      error={left ? (s) => fieldError(barrelLengthSpec, barrel, s, i18n) : undefined}
      muted={!barrelTyped && barrel.si !== undefined}
      defaulted={(!barrelTyped && barrel.si !== undefined && !barrelDefault?.fromFirearm) || undefined}
      mark={!barrelTyped && barrelDefault ? t('Default: {source}.', { source: barrelDefault.source }) : undefined}
      action={
        reset && m.barrelByUser && barrelDefault
          ? {
              kind: 'restore',
              text: (s) => {
                const fill = {
                  label: t('Barrel length'),
                  value: withUnit('barrelLength', s, barrelDefault.si),
                }
                return barrelDefault.fromFirearm
                  ? t('Reset {label} to the record value {value}', fill)
                  : t('Reset {label} to the default {value}', fill)
              },
              onClick: reset,
            }
          : undefined
      }
      onChange={(v) => {
        setLeft(false)
        m.setBarrel(v)
        m.setBarrelTyped(true)
        m.setBarrelByUser(true)
        m.p.onBarrelEdit?.()
      }}
      // an emptied field takes the default again
      onBlur={() => {
        setLeft(true)
        if (barrel.text.trim() !== '') return
        m.setBarrelTyped(false)
        m.setBarrelByUser(false)
        m.p.onBarrelEdit?.()
      }}
    />
  )
}

function BulletPicker({ m }: { m: Model }) {
  const { t } = useTranslation()
  const { design, designs, names } = m
  return (
    <>
      <RecordSearch<BulletSummary>
        kind="bullets"
        label={t('Search bullets by manufacturer or name')}
        describe={(b) => productLabel(b, names)}
        onSelect={(b) => {
          m.setDesign(undefined)
          m.setBulletId(b.id)
        }}
        noneText={t('No bullet found')}
        unreachableText={t(notReached)}
      />
      <Selector
        size="sm"
        label={t('Or a bullet design')}
        value={design?.id ?? ''}
        onFocus={m.readDesigns}
        onChange={(next) => m.setDesign(designs.find((d) => d.id === next))}
        options={[
          { value: '', label: designs.length ? t('None') : t('None in this browser') },
          ...designs.map((d) => ({ value: d.id, label: d.name })),
        ]}
      />
    </>
  )
}

/** What the bullet choice stands at: loading, failed, the record or design in use, and why it does not seat. */
function BulletStatus({ m }: { m: Model }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { design, record, bulletRecord, shaped, refused, unseated, names } = m
  return (
    <>
      {!design && record.status === 'loading' && <Loading what="the bullet record" inline />}
      {!design && record.status === 'error' && <p>{t(notReached)}</p>}
      {design && (
        <p className="record">{t('Bullet: {name} (user design, not a catalogue record)', { name: design.name })}</p>
      )}
      {design && !shaped && <p>{t('This bullet design has no length or does not draw.')}</p>}
      {bulletRecord && (
        <p className="record">
          {t('Bullet: {label}', { label: productLabel(bulletRecord, names) })} ({bulletRecord.id}
          {bulletRecord.provenance?.sources[0] && (
            <>
              , <RecordSourcesLink kind="bullets" id={bulletRecord.id} />
            </>
          )}
          )
        </p>
      )}
      {bulletRecord && !shaped && (
        <p>{bulletRecord.length ? t('This bullet record has no diameter.') : t('This bullet record has no length.')}</p>
      )}
      {unseated?.kind === 'refused' && (
        <p>
          {t('Volume behind the bullet not given; missing: {missing}.', {
            missing: unseated.missing.map((x) => t(x)).join(', '),
          })}
        </p>
      )}
      {refused && (
        <p>
          {t('The bullet outline is not drawn: {reason}', {
            reason: translateMessage(refused, i18n),
          })}
        </p>
      )}
    </>
  )
}

/** The user's groups of cases (`user:` ids) and the case products; a product's stated capacity becomes the default. */
function CaseChoice({ m }: { m: Model }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const dialog = useChooser()
  const { caseList, names } = m
  const own = m.p.ownCases
  const ownId = m.p.ownCaseId
  const rows = useMemo((): CaseRow[] => {
    const items = caseList.status === 'ok' ? caseList.value.items : []
    return [
      ...(own ?? []).map((c) => ({
        id: `user:${c.id}`,
        name: c.name,
        manufacturerName: t('Your brass'),
        waterCapacity: c.grams,
      })),
      ...items.map((c) => ({
        id: c.id,
        name: c.name,
        manufacturerName: refName(names, c.manufacturer) || c.manufacturer,
        material: c.material,
        waterCapacity: c.waterCapacity,
      })),
    ]
  }, [caseList, own, names, t])
  const find = useMemo(
    () => async (text: string, limit: number) => {
      const { caseKeys, listMatches } = await import('../lib/record-choosers.ts')
      return listMatches(rows, text, limit, caseKeys)
    },
    [rows],
  )
  // a catalogue cartridge always has its generic brass case, so the choice shows even with no case product
  const generic = m.detail.status === 'ok' && !m.designed ? genericCase(m.name, m.detail.value) : undefined
  if (rows.length === 0 && !ownId && !generic) return null
  const ownCase = own?.find((c) => c.id === ownId)
  const choose = (id: string) => {
    if (id.startsWith('user:')) m.p.onOwnCaseId?.(id.slice('user:'.length))
    else m.setCaseId(id)
  }
  const chosen = ownId
    ? ownCase
      ? ownCaseText(ownCase, t)
      : // a load names a group this browser does not have
        t('A brass group not in this browser')
    : m.chosenCase && caseText(m.chosenCase, names, t)
  return (
    <>
      <RecordSearch<CaseRow>
        {...rowSize(m)}
        chevron
        label={t('Brass record')}
        picked={!!chosen}
        chosen={
          chosen ||
          (generic
            ? i18n._(generic.name.id, generic.values, { message: generic.name.message })
            : t('Search brass (optional)'))
        }
        describe={(c) =>
          c.id.startsWith('user:')
            ? t('{name} (your brass)', { name: c.name })
            : `${c.manufacturerName} ${c.name}`.trim()
        }
        onSelect={(c) => choose(c.id)}
        noneText={t('No brass found')}
        unreachableText={t(notReached)}
        find={find}
        browse={{ label: t('Browse brass'), onOpen: dialog.open }}
        clear={{ label: t('Clear the brass record'), onClear: () => m.setCaseId(undefined) }}
      />
      <CaseChooser
        opened={dialog.opened}
        onClose={dialog.close}
        text={dialog.text}
        catalogue={rows}
        system={m.system}
        onChoose={(c) => {
          choose(c.id)
          dialog.close()
        }}
      />
    </>
  )
}

/** A group of the user's cases: its name and its measured water, which the workbench takes as measured. */
const ownCaseText = (c: OwnCase, t: T) =>
  c.grams === undefined ? c.name : t('{name}: {grams} g water, measured', { name: c.name, grams: c.grams })

/** The case record's description: its product, and its stated water when it has one. */
function caseText(c: CaseSummary, names: Model['names'], t: T) {
  const product = productLabel({ name: c.name, manufacturer: c.manufacturer }, names)
  return c.waterCapacity === undefined ? product : t('{product}: {grams} g water', { product, grams: c.waterCapacity })
}

function CapacityChoice({ m }: { m: Model }) {
  const { t } = useTranslation()
  const { capacities, capacity, names, designed, name } = m
  if (capacities.length > 0)
    return (
      <Selector
        size="sm"
        label={t('Case capacity record')}
        value={capacity?.id ?? ''}
        onChange={(next) => m.setCapacityId(next || undefined)}
        options={[
          ...(m.chosenCase?.waterCapacity === undefined ? [] : [{ value: '', label: t('From the brass record') }]),
          ...capacities.map((c) => ({ value: c.id, label: capacityText(c, names, t) })),
        ]}
      />
    )
  if (designed) return null
  // the workbench's row keeps its place: the measured capacity field's help says what to enter
  if (m.slots?.choices)
    return (
      <Selector
        size="sm"
        label={t('Case capacity record')}
        isDisabled
        value=""
        options={[{ value: '', label: t('None') }]}
      />
    )
  return <p>{t('No case capacity record for {name}: enter your measured capacity.', { name })}</p>
}

function MeasuredCapacity({ m }: { m: Model }) {
  const { t } = useTranslation()
  const { system, stock, chosenCase, names, designed, measuredWaterCapacity } = m
  return (
    <>
      <NumberField
        spec={{
          ...measuredWaterCapacitySpec,
          help: designed
            ? /*i18n*/ {
                id: 'seatingPreview.measuredCapacityDesigned',
                message:
                  'Measured: water to the mouth of your fired cases. Empty: not given, and so is the volume behind the bullet.',
              }
            : /*i18n*/ {
                id: 'seatingPreview.measuredCapacity',
                message: "Water to the mouth of your fired cases; replaces the record's value.",
              },
        }}
        system={system}
        value={measuredWaterCapacity}
        onChange={(v) => m.p.onMeasuredWaterCapacity?.(v)}
        error={m.p.capacityError}
        // the record's capacity in the field while none is typed
        placeholder={stock ? (s) => formatQuantity('capacity', s, waterVolume(stock.grams)) : undefined}
        flag={
          stock && measuredWaterCapacity.si === undefined
            ? {
                kind: 'record',
                text: stock.record
                  ? t('From the capacity record {record}.', {
                      record: capacityText(stock.record, names, t),
                    })
                  : t('From the brass record {record}.', {
                      record: chosenCase ? caseText(chosenCase, names, t) : '',
                    }),
              }
            : undefined
        }
      />
      {/* the workbench card has no room for the row: its More holds the link */}
      {capacityGuide && !m.slots && (
        <p className="note">
          <AstryxLink href={capacityGuide} target="_blank" rel="noopener">
            {t('How to measure case capacity')}
          </AstryxLink>
        </p>
      )}
    </>
  )
}

/** The slider's value after a move: within half a step of the start it is the start. */
function slidTo(raw: number, m: Pick<Model, 'length' | 'started' | 'mode' | 'system'>, step: number | undefined) {
  const slid = m.length.toSi(raw)
  const si =
    m.started?.mode === m.mode && Math.abs(slid - m.started.si) <= m.length.toSi(step ?? 0) / 2 ? m.started.si : slid
  // the display decimals; the exact value stays
  return { text: fixedFieldText('length', m.system, si), si }
}

function SeatSlider({ m, range }: { m: Model; range: readonly [number, number] }) {
  const { t } = useTranslation()
  const { id, mode, pos, length, system } = m
  const step = system.length.step
  const toShown = (x: number) => length.fromSi(toSi('length', x + m.ladderShift))
  const release = () => m.setSliding(false)
  return (
    <div className="field seating-slider">
      <label htmlFor={`${id}-slider`}>{t('Slide to change {name}', { name: seatingLengthName[mode] })}</label>
      <input
        id={`${id}-slider`}
        type="range"
        min={toShown(range[0])}
        max={toShown(range[1])}
        step={step}
        value={pos.si === undefined ? toShown(range[0]) : length.fromSi(pos.si)}
        aria-valuetext={
          pos.si === undefined ? undefined : `${formatQuantity('length', system, pos.si)} ${length.symbol}`
        }
        onChange={(e) => {
          m.setSliding(true)
          m.setPos(slidTo(Number(e.target.value), m, step))
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyUp={release}
        onBlur={release}
      />
    </div>
  )
}

/** The seating by COAL or CBTO: the mode, its field and the slider. */
function SeatFields({ m, range }: { m: Model; range: readonly [number, number] }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const [typing, setTyping] = useState(false)
  const { id, mode, pos, system, canCbto, card, warnings } = m
  const spec: FieldSpec = {
    key: 'position',
    label: { ...modeName, values: { name: seatingLengthName[mode] } },
    help: modeHelp[mode],
    quantity: 'length',
    min: 0,
    // the slider's range: plus and minus stop there, and a value outside it is an error
    siMin: toSi('length', range[0] + m.ladderShift),
    siMax: toSi('length', range[1] + m.ladderShift),
  }
  return (
    <>
      <SegmentedRow
        legend={t('Seat the bullet by')}
        name={`${id}-mode`}
        value={mode}
        segments={(['overallLength', 'baseToOgive'] as const).map((s) => ({
          value: s,
          label: seatingLengthName[s],
          reason:
            s === 'baseToOgive' && !canCbto ? t('This bullet record has no base-to-ogive length for CBTO.') : undefined,
        }))}
        onChange={m.changeMode}
      />
      <NumberField
        spec={spec}
        system={system}
        value={pos}
        // shown once the typing ends, so "7" on the way to "71.12" is no error
        error={typing ? undefined : (s) => fieldError(spec, pos, s, i18n)}
        onChange={(v) => {
          setTyping(true)
          m.setPos(v)
        }}
        onBlur={() => setTyping(false)}
        stepper
        // in the workbench card the field carries the L6 and leade warnings: no rows of their own
        flag={card && warnings.length > 0 ? { kind: 'exceeded', text: warnings.join('. ') } : undefined}
      />
      <SeatSlider m={m} range={range} />
    </>
  )
}

function SeatingControls({ m }: { m: Model }) {
  const { slots, linked, shape, range, card } = { ...m, linked: m.p.linked }
  return (
    <div className="seating-controls">
      {!linked && <BulletPicker m={m} />}
      <BulletStatus m={m} />
      {aside(
        slots,
        <>
          <CaseChoice m={m} />
          {slots?.choices && m.p.caseLot}
          <CapacityChoice m={m} />
        </>,
        slots?.choices,
      )}
      {!card && <BarrelField m={m} />}
      <MeasuredCapacity m={m} />
      {shape && range && <SeatFields m={m} range={range} />}
    </div>
  )
}

/** The figure's description: the half section and the bullet seated in it, if any. */
function figureDesc(m: Model, spec: Spec, drawnSeating: Seating | undefined, t: T, i18n: I18n) {
  const { view, designed, name, mm } = m
  if (!drawnSeating) return undrawnDesc(view, designed ? undefined : spec.name, t)
  const values = {
    coal: mm(drawnSeating.coal.value),
    depth: mm(drawnSeating.depth.value),
    jump: jumpText(drawnSeating, mm, t, i18n),
  }
  return designed
    ? t(
        'Half section of the {name} case (maximum outline, interior not shown) in its chamber (minimum outline), bullet seated at COAL {coal}: seating depth {depth}, jump {jump}. Dashed: approximate geometry.',
        { ...values, name },
      )
    : t(
        'Half section of the {name} case (CIP maximum outline, interior not shown) in its chamber (CIP minimum outline), bullet seated at COAL {coal}: seating depth {depth}, jump {jump}. Dashed: approximate geometry.',
        { ...values, name: spec.name },
      )
}

/** The description of a half section with no bullet seated; `record` names the cartridge record, none for a design. */
function undrawnDesc(view: Model['view'], record: string | undefined, t: T) {
  if (record === undefined)
    return view === 'combined'
      ? t('Half section of the case in its chamber; no bullet seated.')
      : view === 'cartridge'
        ? t('Half section of the cartridge; no bullet seated.')
        : t('Half section of the chamber; no bullet or case drawn.')
  const name = record
  return view === 'combined'
    ? t('Half section of the {name} case in its chamber; no bullet seated.', { name })
    : view === 'cartridge'
      ? t('Half section of the {name} cartridge; no bullet seated.', { name })
      : t('Half section of the {name} chamber; no bullet or case drawn.', { name })
}

/** The figure's title and description for the view and the seating drawn. */
function figureText(m: Model, spec: Spec, drawnSeating: Seating | undefined, t: T, i18n: I18n) {
  const { view, designed, name, design } = m
  const where = designed ? name : `${spec.standard} ${spec.name}`
  const fill = drawnSeating && m.fill ? ` ${fillText(m.fill, m.system, t)}` : ''
  return {
    caption: captionOf(view, design?.name, where, t),
    desc: figureDesc(m, spec, drawnSeating, t, i18n) + fill,
  }
}

/** The powder fill as the legend and the description say it, or the inputs it needs. */
function fillText(fill: ChargeFill, system: UnitSystem, t: T) {
  if ('missing' in fill)
    return t('Powder fill not drawn: needs {missing}.', {
      missing: fill.missing.map((x) => t(x)).join(', '),
    })
  const values = { charge: withUnit('charge', system, fill.charge), fill: fillPercent(fill.ratio) }
  return fill.compressed
    ? t('Hatched: the charge of {charge} at a case fill of {fill} %, compressed by the bullet.', values)
    : t('Hatched: the charge of {charge} at a case fill of {fill} %.', values)
}

/** The case fill under the workbench card's drawing: the share of the usable case volume the charge takes, or the inputs it needs. */
function FillLabel({ fill, system }: { fill: ChargeFill; system: UnitSystem }) {
  const { t } = useTranslation()
  if ('missing' in fill) return <p className="seating-fill">{fillText(fill, system, t)}</p>
  const values = {
    charge: withUnit('charge', system, fill.charge),
    fill: fillPercent(fill.ratio),
    volume: withUnit('capacity', system, fill.volume),
  }
  return (
    <p className="seating-fill" data-compressed={fill.compressed || undefined}>
      {fill.compressed
        ? t('Compressed load at {charge}: case fill {fill} % of the usable case volume, {volume}', values)
        : t('Case fill at {charge}: {fill} % of the usable case volume, {volume}', values)}
    </p>
  )
}

/** The figure's title: `design` is the name of the user design seated, none for a record's bullet. */
function captionOf(view: Model['view'], design: string | undefined, where: string, t: T) {
  if (view === 'chamber') return t('Chamber, {where}', { where })
  if (view === 'combined')
    return design === undefined
      ? t('Seated bullet, {where}', { where })
      : t('Seated user design {design}, {where}', { design, where })
  return design === undefined
    ? t('Cartridge with the seated bullet, {where}', { where })
    : t('Cartridge with the seated user design {design}, {where}', { design, where })
}

type FigureModel = NonNullable<Model['model']>

function DrawnFigure({
  m,
  name,
  shown,
  text,
  seating,
  chamber,
}: {
  m: Model
  name: string
  shown: FigureModel
  text: { caption: string; desc: string }
  seating: Seating | undefined
  chamber: Chamber
}) {
  const id = `${m.id}-${name}`
  return (
    <TechnicalDrawing id={id} title={text.caption} desc={text.desc} model={shown} level={shown.medium === 'print'}>
      {seating && m.fill && 'level' in m.fill && shown.cartridge && (
        <ChargeLevel id={id} level={m.fill.level} compressed={m.fill.compressed} />
      )}
      {seating && (
        <SeatedBullet id={id} s={seating} caseLength={chamber.caseLength} leade={seating.leade} g1={chamber.G1} />
      )}
    </TechnicalDrawing>
  )
}

function SeatingFigure({ m, spec, chamber }: { m: Model; spec: Spec; chamber: Chamber }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { view, fixed, model, levelModel, designer, shape, p } = m
  const fullView = p.fullView
  // a chamber without a cartridge holds no bullet: the Chamber view draws the chamber alone
  const drawnSeating = view === 'chamber' ? undefined : m.figureSeating
  const text = figureText(m, spec, drawnSeating, t, i18n)
  const draw = (name: string, shown: FigureModel) => (
    <DrawnFigure m={m} name={name} shown={shown} text={text} seating={drawnSeating} chamber={chamber} />
  )
  return (
    <div className="seating-figure">
      {view === 'combined' && fixed?.missing && (
        <p>
          {t('The outline needs {missing}.', {
            missing: fixed.missing.map((x) => translateMessage(x, i18n)).join(', '),
          })}
        </p>
      )}
      {view !== 'combined' && !model && (
        <p>
          {view === 'cartridge' ? t('No cartridge drawing for this record.') : t('No chamber drawing for this record.')}
        </p>
      )}
      {model && draw('drawing', model)}
      {/* a design's own drawing is above: this one shows once a bullet is seated in it */}
      {levelModel && (!designer || drawnSeating) && draw('level', levelModel)}
      {model && fullView && (
        <AppModal
          opened={fullView.opened}
          onClose={fullView.onClose}
          title={text.caption}
          size="auto"
          className="figure-full"
        >
          {draw('full', model)}
        </AppModal>
      )}
      {drawnSeating && (
        <p className="seating-legend">
          {t(
            'Dashed in the flag color: approximate geometry. Faint: the bullet inside the case. Dashed ticks: approximate leade contact.',
          )}
        </p>
      )}
      {/* with slots the drawing fills its card: the workbench shows the values under it (`FigureMore`) */}
      {drawnSeating && !m.slots && <FigureValues m={m} seating={drawnSeating} />}
      {!shape && view === 'combined' && !designer && <p>{t('Choose a bullet with a length to seat it.')}</p>}
    </div>
  )
}

/** The powder fill's legend and the values the figure draws as a table, from the model and fill the drawing reads; `open`: the table without its own disclosure. */
function FigureValues({ m, seating, open }: { m: Model; seating: Seating; open?: boolean }) {
  const { t } = useTranslation()
  const { fill } = m
  const rows = seatingValueRows(
    {
      annotation: (m.model ?? m.levelModel)?.annotation,
      seating,
      fill,
      system: m.system,
    },
    t,
  )
  const legend = (f: ChargeFill) => (
    <span>
      {fillText(f, m.system, t)}{' '}
      {'level' in f &&
        t(
          'The charge level is approximate: the volume behind the bullet is taken as even from the head to the bullet base.',
        )}
    </span>
  )
  const table = (
    <PanelTable
      label={t('Values of the drawing')}
      className="figure-values-table"
      caption={t('Values of the drawing (simulation inputs, not load data)')}
      columns={[t('Name'), t('Value'), t('Unit')]}
    >
      {rows.map((r) => (
        <tr key={`${r.name} ${r.value}`}>
          <th scope="row">{r.name}</th>
          <td className="num">{r.value}</td>
          <td>{r.unit}</td>
        </tr>
      ))}
    </PanelTable>
  )
  return (
    <div className="figure-values">
      {fill && <p className="seating-legend">{legend(fill)}</p>}
      {open ? (
        table
      ) : (
        <details>
          <summary>{t('Values of the drawing')}</summary>
          {table}
        </details>
      )}
    </div>
  )
}

/** Under the workbench's drawing, closed: the drawing's values, the further seating values and the notes beside them. */
function FigureMore({ m, seating, chamber }: RowsProps) {
  const { t } = useTranslation()
  const rows = { m, seating, chamber }
  return (
    <details>
      <summary>{t('Values of the drawing')}</summary>
      {m.view !== 'chamber' && m.figureSeating && <FigureValues m={m} seating={m.figureSeating} open />}
      <dl className="seating-more">
        <CaseVolumeRow {...rows} />
        <TravelRow {...rows} />
        <LeadeRow {...rows} />
        <JumpRow {...rows} />
      </dl>
      <SeatingNotes seating={seating} landsOther={m.p.landsOther} freebore={m.p.freebore !== undefined} />
    </details>
  )
}

function SeatingNotes({
  seating,
  landsOther,
  freebore,
}: {
  seating: Seating
  landsOther?: boolean | undefined
  freebore?: boolean | undefined
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  return (
    <>
      <p className="note">
        {seating.jump.source === 'lands'
          ? t('The jump is your measured lands contact less the seated length, not a seating recommendation.')
          : t('The jump is not a measured jump and not a seating recommendation.')}{' '}
        {t(
          'Staying at or below L6 says nothing about pressure, magazine fit or safety; seating depth changes pressure.',
        )}
      </p>
      {freebore && seating.jump.source === 'chamber' && (
        <p className="note">
          {t("The leade starts at your firearm's measured freebore past the chamber L3, not at the CIP s.")}
        </p>
      )}
      {landsOther && (
        <p className="note">
          {t("The firearm's lands contact was measured with another bullet and is not used for this jump.")}
        </p>
      )}
      {seating.notes.length > 0 && (
        <ul className="seating-notes">
          {seating.notes.map((n) => (
            <li key={n}>{translateMessage(n, i18n)}</li>
          ))}
        </ul>
      )}
    </>
  )
}

type RowsProps = { m: Model; seating: Seating; chamber: Chamber }

function CoalRow({ m, seating, chamber }: RowsProps) {
  const { t } = useTranslation()
  const { card, designed, len, mm, length } = m
  // in the workbench card the CBTO field's flag says it: no line of its own
  const above =
    !card && seating.aboveL6 && chamber.cartridgeL6 !== undefined ? (
      <strong className="exceeded">
        {designed
          ? t('above cartridge L6 ({length})', { length: mm(chamber.cartridgeL6) })
          : t('above CIP maximum L6 ({length})', { length: mm(chamber.cartridgeL6) })}
      </strong>
    ) : undefined
  return <Row term="COAL" value={len(seating.coal.value)} unit={length.symbol} tag={seating.coal.tag} note={above} />
}

function CbtoRow({ m, seating }: RowsProps) {
  if (seating.cbto)
    return <Row term="CBTO" value={m.len(seating.cbto.value)} unit={m.length.symbol} tag={seating.cbto.tag} />
  return m.designed ? <NotGiven term="CBTO" why={msg('the bullet base-to-ogive')} /> : null
}

function CaseVolumeRow({ m, seating }: RowsProps) {
  const { t } = useTranslation()
  const { stock, chosenCase, measuredWaterCapacity, vol } = m
  if (!seating.caseVolume)
    return m.designed ? <NotGiven term={t('Case volume to the mouth')} why={msg('a measured case capacity')} /> : null
  return (
    <Row
      term={t('Case volume to the mouth')}
      value={vol(seating.caseVolume.value)}
      tag={seating.caseVolume.tag}
      note={
        measuredWaterCapacity.si !== undefined || !stock
          ? t('your measured case capacity')
          : t('{grams} g water ({id}) at {density} g/cm³', {
              grams: stock.grams,
              id: stock.record?.id ?? chosenCase?.id ?? '',
              density: waterDensityGramsPerCm3,
            })
      }
    />
  )
}

function VolumeRow({ m, seating }: RowsProps) {
  const { t } = useTranslation()
  if (seating.volumeBehindBullet)
    return (
      <Row
        term={t('Volume behind the bullet')}
        value={m.vol(seating.volumeBehindBullet.value)}
        tag={seating.volumeBehindBullet.tag}
      />
    )
  return m.designed ? <NotGiven term={t('Volume behind the bullet')} why={msg('a measured case capacity')} /> : null
}

/** The cylinder run a revolver barrel from the forcing cone adds to the travel. */
function cylinderRunNote(m: Model, seating: Seating, t: Translator['t']) {
  const c = seating.cylinder
  if (c?.run === undefined) return
  const values = { run: m.mm(c.run), gap: m.mm(c.gap) }
  return c.from === 'L6'
    ? t('with the cylinder run {run}: cartridge L6 plus the cylinder gap {gap}', values)
    : t('with the cylinder run {run}: the COAL plus the cylinder gap {gap}', values)
}

function TravelRow({ m, seating }: RowsProps) {
  const { t } = useTranslation()
  if (seating.travel)
    return (
      <Row
        term={t('Travel to the muzzle')}
        value={m.mm(seating.travel.value)}
        tag={seating.travel.tag}
        note={cylinderRunNote(m, seating, t)}
      />
    )
  return m.designed ? <NotGiven term={t('Travel to the muzzle')} why={msg('the barrel length')} /> : null
}

function LeadeRow({ m, seating }: RowsProps) {
  const { t } = useTranslation()
  if (seating.leade !== undefined)
    return (
      <Row
        term={t('Leade contact from the head')}
        value={m.mm(seating.leade)}
        tag="approximate"
        note={
          m.designed
            ? t('own derivation from the chamber of the design, not a CIP value')
            : t('own derivation from the CIP chamber, not a CIP value')
        }
      />
    )
  return m.designed ? (
    <NotGiven term={t('Leade contact from the head')} why={msg('the chamber L3, G1, F, i, and s or G')} />
  ) : null
}

function JumpRow({ m, seating }: RowsProps) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const unknown = seating.jump.value === undefined
  return (
    <Row
      term={seating.jump.source === 'lands' ? t('Jump to the lands') : t('Jump to the leade')}
      value={seating.jump.value === undefined ? t('not given') : m.mm(seating.jump.value)}
      tag={unknown ? undefined : seating.jump.tag}
      note={translateMessage(jumpNote(seating.jump), i18n)}
    />
  )
}

/** The seating depth's note: where the case length comes from. */
function seatingNote(m: Model, chamber: Chamber, t: Translator['t']) {
  const length = m.mm(chamber.caseLength)
  const brass = m.p.linked?.caseLengthBrass
  if (brass !== undefined)
    return t('case length: trim length of your brass group {name} {length}', {
      name: brass,
      length,
    })
  if (m.p.linked?.caseLength !== undefined) return t('case length: L3 typed {length}', { length })
  return m.designed
    ? t('case length: cartridge L3 of the design {length}', { length })
    : t('case length: CIP L3 maximum {length}', { length })
}

function SeatingValues({ m, seating, chamber }: RowsProps) {
  const { t } = useTranslation()
  const { card, mode, slots, design, contact } = m
  const rows = { m, seating, chamber }
  // the workbench shows the further values under its drawing (`FigureMore`)
  const here = slots?.values === undefined
  return (
    <div className="seating-values">
      {/* a linked figure sits on a page that states this in its own notice */}
      {!m.p.linked && (
        <p className="note screen-only">{t('Results from this software are simulations, not load data.')}</p>
      )}
      {design && (
        <p className="note user-design">
          {t('Seated from the user design {name}, not a catalogue record.', { name: design.name })}
        </p>
      )}
      <dl>
        {/* in the workbench's card the field shows the mode's length with its L6 flag and this list the other one, so both modes keep one height */}
        {(!card || mode === 'baseToOgive') && <CoalRow {...rows} />}
        {(!card || mode !== 'baseToOgive') && <CbtoRow {...rows} />}
        <Row
          term={t('Seating depth')}
          value={m.len(seating.depth.value)}
          unit={m.length.symbol}
          tag={seating.depth.tag}
          note={seatingNote(m, chamber, t)}
        />
        {here && <CaseVolumeRow {...rows} />}
        {/* in the workbench the field "Usable case volume" shows it, flagged "from seating" */}
        {!card && <VolumeRow {...rows} />}
        {here && <TravelRow {...rows} />}
        {here && <LeadeRow {...rows} />}
        {here && <JumpRow {...rows} />}
      </dl>
      {contact && !card && <ErrorNote color="orange">{contact}</ErrorNote>}
      {!card && <SeatingNotes seating={seating} landsOther={m.p.landsOther} freebore={m.p.freebore !== undefined} />}
    </div>
  )
}

function PreviewBody({ m, spec, chamber }: { m: Model; spec: Spec; chamber: Chamber }) {
  const { slots, seating, card, live } = m
  return (
    <div className="seating-preview" data-split={slots ? '' : undefined}>
      {card && put(slots, <BarrelField m={m} />, slots?.gun)}
      {put(slots, <SeatingControls m={m} />, slots?.cartridge)}
      <SeatingFigure m={m} spec={spec} chamber={chamber} />
      {/* the card's drawing fills it and its legend goes to More: the case fill stays in view under it */}
      {card && m.view !== 'chamber' && m.figureSeating && m.fill && <FillLabel fill={m.fill} system={m.system} />}
      {seating && put(slots, <SeatingValues m={m} seating={seating} chamber={chamber} />, slots?.cartridge)}
      {slots?.values && seating && createPortal(<FigureMore m={m} seating={seating} chamber={chamber} />, slots.values)}
      <p className="seating-live" aria-live="polite">
        {live}
      </p>
    </div>
  )
}

/** Case at CIP maximum, chamber at CIP minimum; seating depth, volume behind the bullet, travel and jump follow the slider and the field (`@rangefoundry/svg-drawings/seating`). */
export function SeatingPreview(props: PreviewProps) {
  const m = useSeatingModel(props)
  const { t } = useTranslation()
  const g = gateOf(m, t)
  if ('gate' in g) return g.gate
  return <PreviewBody m={m} spec={g.spec} chamber={g.chamber} />
}
