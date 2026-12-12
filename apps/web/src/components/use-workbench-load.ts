import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { useForm } from '@mantine/form'
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks'
import {
  boreArea,
  bulletFits,
  bulletWindow,
  cartridgeBulletDiameterMm,
  cartridgeDiameters,
  cartridgeGrooveDiameterMm,
  gasVelocityFactor,
  type InteriorLoad,
  plainBaseCastHardness,
  pressureToleranceDefaults,
  recordBoreArea,
  recordResistance,
  type StructureFields,
  ValueError,
} from '@rangefoundry/ballistics'
import {
  type Bullet,
  type Firearm,
  fromSi,
  type LadderRecord,
  type Load,
  type Powder,
  parseRef,
  type SessionRecord,
  type SessionSnapshot,
  toSi,
  type UserRecord,
  userRecord,
} from '@rangefoundry/schema'
import { type SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { putRecords, storedRecord, storedRecords } from '@/platform/user-store.ts'
import { useTranslation } from '../i18n/language.ts'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import { english, type LinguiSay, type Say, type Translator } from '../i18n/translate.ts'
import { apiFetch, fetchRecord } from '../lib/api-fetch.ts'
import type { BulletSummary, CartridgeDetail, ErrorBody, InteriorResponse, SampledBand } from '../lib/api-types.ts'
import { runBatch } from '../lib/batch.ts'
import { type BulletValues, baseTypeKey, diameterMm, recordBulletValues, typedBaseType } from '../lib/bullet.ts'
import { lessBullet } from '../lib/bullet-below-mouth.ts'
import { fitOf } from '../lib/bullet-fit.ts'
import { designPmax, workbenchDesign } from '../lib/cartridge-draft.ts'
import { measuredWaterCapacitySpec } from '../lib/case-capacity.ts'
import { type OwnCase, ownCases } from '../lib/case-group.ts'
import { cavityVolumeFraction } from '../lib/cavity-range.ts'
import { powderIncomplete } from '../lib/complete-records.ts'
import { designValueConfidence } from '../lib/confidence.ts'
import { translateMessage } from '../lib/core-messages.ts'
import { timeText } from '../lib/dates.ts'
import { exampleFields } from '../lib/examples.ts'
import { fieldError } from '../lib/field-error.ts'
import { type FieldSpec, type Fields, type FieldValue, siValues, specText } from '../lib/field-spec.ts'
import type { FigureView } from '../lib/figure-views.ts'
import { gunValues, sightOptions, storedOf } from '../lib/firearm.ts'
import { genericPrimer } from '../lib/generic-primer.ts'
import {
  cartridgeClass,
  type DefaultSources,
  type FollowKey,
  followKeys,
  isFollowKey,
  type Suggestion,
  type Suggestions,
  suggestDefaults,
  volumeMeasured,
} from '../lib/input-defaults.ts'
import {
  bulletFields,
  burnFormError,
  capacityNeededMessage,
  cartridgeNeededKey,
  cipRecordNeededMessage,
  type interiorBody,
  interiorFields,
  lengthNeededKey,
  lengthNeededMessage,
  specFields,
} from '../lib/interior-input.ts'
import { hasSensitivity, interiorRequest, sensitivityReferenceOf } from '../lib/interior-request.ts'
import { withStoredRecords } from '../lib/ladder-records.ts'
import { dismissed, effectiveSnapshots, type Lots, lotsFrom, noLots, notesOf } from '../lib/load-notes.ts'
import {
  apiFileRecords,
  capacityOfRecord,
  capacityRecord,
  fromLoad,
  givenKeys,
  type LoadParts,
  measuredCapacityRef,
  savedCapacityRef,
  toApiLoad,
  toLoad,
} from '../lib/load-record.ts'
import { fullName, generatedName, loadName } from '../lib/load-tabs.ts'
import { type ManufacturerNames, productLabel } from '../lib/manufacturers.ts'
import { attachLoad, sessionRef } from '../lib/measurements.ts'
import { nth } from '../lib/nth.ts'
import { intoParam } from '../lib/open-loads.ts'
import { fittedAtDefaultStart, powderValues, recordFill } from '../lib/powder-compare.ts'
import { type PowderDesign, powderDesigns, powderOf } from '../lib/powder-designs.ts'
import { unchangedFromRecord } from '../lib/powder-record.ts'
import { tuneDetail, tuneHeld, writeTuneLoad } from '../lib/powder-tune.ts'
import {
  droppedIds,
  type LinkedRecords,
  linkedId,
  linkedLoad,
  linkParams,
  queryFields,
  type RecordValues,
  recordValues,
} from '../lib/query.ts'
import { withStoredSessions } from '../lib/range-entry.ts'
import { changedFromRecord, recordValuesOf, resetsToDefault } from '../lib/record-changes.ts'
import { pmaxBar, type SpecKey, specValueKeys, typedSpec } from '../lib/record-specs.ts'
import { capacityConfidenceOf, lengthConfidenceOf, powderConfidenceOf, runConfidenceOf } from '../lib/run-confidence.ts'
import {
  type LadderDirection,
  maxLadderSteps,
  type RunnableLadderKind,
  runKindOf,
  type SeatingLengths,
  type SeatingStep,
  seatingLadder,
  stepsError,
  temperatureLadder,
  temperatureLadderBlockReason,
} from '../lib/seating-ladder.ts'
import {
  earlierStartPressure,
  formerStartPressure,
  keptStartPressure,
  startPressureDefault,
} from '../lib/start-pressure.ts'
import { thrownSay } from '../lib/thrown-say.ts'
import {
  exactFieldText,
  fixedFieldText,
  formatQuantity,
  lengthText,
  mmLength,
  shownLength,
  type UnitSystem,
  waterVolume,
  withUnit,
} from '../lib/units.ts'
import {
  catalogueIdOf,
  catalogueRef,
  resolveBullet,
  resolveCartridge,
  type UserBulletView,
  type UserCartridgeView,
  userBullets,
  userCartridges,
  userRef,
} from '../lib/variants.ts'
import { type CapacityRule, volumeFraction } from '../lib/volume-tolerance.ts'
import { WordedError } from '../lib/worded-error.ts'
import { type InputPanel, maxVolumeFraction, type Status, statusText } from '../lib/workbench.ts'
import {
  type DefaultKey,
  defaultKeys,
  defaultSource,
  defaultsText,
  parseDefaults,
  readAutoRun,
  readDefaults,
  type WorkbenchDefaults,
} from '../lib/workbench-defaults.ts'
import englishMessages from '../locales/en/components/use-workbench-load.json' with { type: 'json' }
import type { FileMenuHandle } from './file-menu.tsx'
import type { ChartView } from './interior-chart.tsx'
import { usePrintEvents } from './print.ts'
import { resetToRecord } from './record-reset.ts'
import type { Seated } from './seating-preview.tsx'
import type { TrajectoryHandle } from './trajectory-form.tsx'
import { useFieldUnits, useUnits } from './units-settings.tsx'
import { useBulletValues } from './use-bullet-values.ts'
import { useCommit } from './use-commit.ts'
import { type DragModel, useDragModel } from './use-drag-model.ts'
import { useManufacturerNames } from './use-manufacturer-names.ts'
import { useManufacturers } from './use-manufacturers.ts'
import { revealInMore, setMoreOpen } from './use-more-fields.ts'
import { usePowderTab } from './use-powder-tab.ts'
import { useSpecValues } from './use-spec-values.ts'
import type { LoadNotesState } from './workbench-context.ts'
import {
  type CartridgeChoice,
  cardKeys,
  directionOf,
  emptyStep,
  firearmMassSpec,
  ladderSpec,
  requiredModelKeys,
  type SeatingSlotName,
  seatingSlotNames,
  seatingStepSpec,
  temperatureStepSpec,
} from './workbench-inputs.tsx'
import {
  atStep,
  needsNetwork,
  notReached,
  type Outcome,
  type PreviewKey,
  previewKeys,
  resultLine,
  type Step,
  stepBody,
  stepLoad,
  stepsOf,
  type UntypedRow,
  unlistedCartridge,
  warningsText,
  withoutColdPeak,
} from './workbench-outcome.ts'
import { type ResultTab, resultTabs } from './workbench-results.tsx'
import type { WorkspaceHandle } from './workspace.tsx'

loadEnglish(englishMessages)

/** A case or primer record of an opened load that the catalogue no longer holds, in the File menu's note. */
const replacedCase = /*i18n*/ { id: 'workbench.replacedCase', message: 'brass {id}' }
const replacedPrimer = /*i18n*/ { id: 'workbench.replacedPrimer', message: 'primer {id}' }

const interiorSpec = (key: string) => interiorFields.find((s) => s.key === key) as (typeof interiorFields)[number]

type Seating = LoadParts['seating']

/** The seating and the typed barrel length, m, of a link or an opened load. */
type PreviewInitial = { seating?: Seating; barrel?: number }

/** The barrel the start pressure and the load read: the preview's, else an opened load's typed one until the preview shows one, also where none can show; `saved`: the typed one a load keeps. */
function barrelNowOf(seated: Seated, initial: PreviewInitial | undefined) {
  const opened = seated.barrelField === undefined ? initial?.barrel : undefined
  const barrel = seated.barrelField ?? opened
  const typed = seated.barrelTyped === true || opened !== undefined
  return { barrel, typed, saved: typed ? barrel : undefined }
}

/** The preview's start without the opened load's typed barrel length. */
const withoutBarrel = (p: PreviewInitial | undefined) => (p?.barrel === undefined ? p : { seating: p.seating })

/** What the note of a bullet record cleared by a cartridge change names: record, cartridge, mm values. */
type ClearedBullet = {
  record: string
  cartridge: string
  diameter: number
  above: number
  g1: number
}

/** The seating of the seated bullet's values, none while no bullet is seated. */
function seatingOf(seated: Seated): Seating {
  const value = seated.mode && seated[seated.mode]
  // to 1 nm: the mm round trip of the preview leaves float noise that would mark an opened file changed
  return seated.mode && value !== undefined ? { by: seated.mode, value: Math.round(value * 1e9) / 1e9 } : undefined
}

/** The load's cartridge from its record: name, G1 and the bore's land and groove diameters. */
const cartridgeChoice = (c: CartridgeDetail): CartridgeChoice => ({
  id: c.id,
  name: c.name,
  g1: cartridgeBulletDiameterMm(c),
  ...cartridgeDiameters(c),
})

type FirearmRecord = Extract<UserRecord, { kind: 'firearm' }>

/** An answer of `POST /interior`: the response and its body, a result or an error body. */
type Answer = { res: Response; json: (InteriorResponse & ErrorBody) | undefined }

type Kind = 'cartridge' | 'bullet' | 'powder' | 'capacity'
type Asked = Partial<Record<Kind, { id: string; failed?: true }>>
type Groove = { id: string; z?: number | undefined; record?: CartridgeDetail }

/** The generic primer of the chosen catalogue cartridge, once its record is read. */
const primerDefaultOf = (cartridge: CartridgeChoice | undefined, groove: Groove | undefined) =>
  genericPrimer(cartridge && groove?.id === cartridge.id ? groove.record : undefined)

/** Groove diameter Z, m, bore area Q, m2, which an empty Bore area takes first, and its CIP table. */
function grooveValues(cartridge: CartridgeChoice | undefined, groove: Groove | undefined) {
  const loaded = cartridge && groove?.id === cartridge.id ? groove : undefined
  if (!loaded) return { grooveM: undefined, qM: undefined, landM: undefined, recordTable: undefined }
  const chamber = (symbol: string) =>
    loaded.record?.values.find((v) => v.side === 'chamber' && v.symbol === symbol && !v.variant)
  return {
    grooveM: loaded.z ? toSi('length', loaded.z) : undefined,
    qM: toSi('area', chamber('Q')?.value ?? 0) || undefined,
    landM: mmToM(chamber('F')?.value),
    recordTable: loaded.record?.table,
  }
}

/** The load or link names a firearm that the library, once read, does not hold. */
function firearmMissing(read: boolean, id: string | undefined, library: { id: string }[]): boolean {
  return read && id !== undefined && !library.some((f) => f.id === id)
}

/** The link's values of a record while the record is asked for, loading or missing. */
function pendingLink<L extends { id: string }>(record: unknown, askedId: string | undefined, linked: L | undefined) {
  return !record && askedId === linked?.id ? linked : undefined
}

type Previewed = Partial<Record<PreviewKey, number>>

/** The volume and travel fields that hold another value than the seated bullet's, which they followed. */
export const typedOverSeating = (
  seated: Seated,
  fields: Record<string, { si?: number | undefined } | undefined>,
  previewed: Previewed,
) => previewKeys.filter((k) => seated[k] !== undefined && fields[k]?.si !== previewed[k])

/** Why a seating ladder cannot run: no seating, or a volume or travel typed over it. */
function seatingBlockOf(seatAt: SeatingLengths | undefined, typedKeys: readonly PreviewKey[]): LinguiSay | undefined {
  if (seatAt === undefined) return (t) => t('The seating ladder needs a cartridge and a bullet record.')
  if (typedKeys.length === 0) return
  return (t, i18n) => {
    const [first = '', second] = typedKeys.map((k) => specText(interiorSpec(k).label, i18n))
    return second === undefined
      ? t('{label} typed: empty the field to follow the seating.', { label: first })
      : t('{first} and {second} typed: empty the field to follow the seating.', { first, second })
  }
}

function stepSpecOf(kind: RunnableLadderKind) {
  if (kind === 'seating') return seatingStepSpec
  if (kind === 'temperature') return temperatureStepSpec
  return ladderSpec
}

/** The step size field of the ladder kind: its spec and its value. */
function ladderStepField(kind: RunnableLadderKind, steps: { seat: Fields; temp: Fields; charge: Fields }) {
  if (kind === 'seating') return [seatingStepSpec, steps.seat.seatStep ?? emptyStep] as const
  if (kind === 'temperature') return [temperatureStepSpec, steps.temp.tempStep ?? emptyStep] as const
  return [ladderSpec, steps.charge.ladderStep ?? emptyStep] as const
}

/** Once stored or moved away from its start, as the default start would mark an older file changed; the seated bullet's, else the one asked for while it loads. */
function keptSeating(seated: Seated, start: Seating, initial: Seating | undefined, system: UnitSystem): Seating {
  const now = seatingOf(seated)
  // a move is a change of the seating field's text: the start typed back as shown is none (the slider snaps back onto the start itself)
  const moved =
    start !== undefined &&
    (now?.by !== start.by ||
      exactFieldText('length', system, now.value) !== exactFieldText('length', system, start.value))
  return initial || moved ? (now ?? initial) : undefined
}

/** The cartridge asked for counts while its record loads or stays offline. */
function cartridgeKeyOf(
  cartridge: CartridgeChoice | undefined,
  design: UserCartridgeView | undefined,
  asked: Asked['cartridge'],
) {
  return cartridge?.id ?? design?.id ?? parseRef(asked?.id ?? '')?.id ?? asked?.id
}

/** The measured case capacity of the cartridge it was typed for, m3, when above 0. */
function measuredCapacityOf(
  typedFor: string | undefined,
  key: string | undefined,
  measured: Fields,
): number | undefined {
  const si = measured.measuredWaterCapacity?.si
  return typedFor === key && (si ?? 0) > 0 ? si : undefined
}

/** The capacity of a catalogue record is chosen for the cartridge it belongs to. */
const chosenCapacityOf = (choice: { cartridge: string; id: string } | undefined, key: string | undefined) =>
  choice && choice.cartridge === key ? choice.id : undefined

const mmToM = (mm: number | undefined) => (mm === undefined ? undefined : toSi('length', mm))
const mm2ToM2 = (mm2: number | undefined) => (mm2 === undefined ? undefined : toSi('area', mm2))

/** The case volume of the seated bullet's cartridge design, else the design's own approximate volume. */
function designCapacityOf(
  seated: Seated,
  designLoad: ReturnType<typeof workbenchDesign>,
  design: UserCartridgeView | undefined,
  t: Translator['t'],
): Suggestion | undefined {
  if (seated.caseVolume !== undefined)
    return {
      si: seated.caseVolume,
      source: t('your measured case capacity, without the bullet'),
    }
  if (designLoad?.caseVolume === undefined) return undefined
  return {
    si: designLoad.caseVolume,
    source: t('outline of the user design {name} less a wall, approximate, without the bullet', {
      name: design?.name ?? '',
    }),
  }
}

type CartridgeSource = {
  cartridge: CartridgeChoice | undefined
  design: UserCartridgeView | undefined
  designLoad: ReturnType<typeof workbenchDesign>
  recordTable: string | undefined
  specValue: (side: string | undefined, symbol: string) => number | undefined
  seated: Seated
  measuredCapacity: number | undefined
  /** The bore diameter field's value now, SI. */
  boreDiameter: number | undefined
}

/** What the chosen cartridge, or its design, gives the defaults. */
function cartridgeSource(a: CartridgeSource, system: UnitSystem, t: Translator['t']): DefaultSources['cartridge'] {
  const { cartridge, design, designLoad, seated } = a
  const show = {
    text: (si: number) => formatQuantity('capacity', system, si),
    unit: system.capacity.symbol,
  }
  if (design)
    return {
      name: design.name,
      design: true,
      boreDiameter: designLoad?.boreDiameter,
      capacity: lessBullet(designCapacityOf(seated, designLoad, design, t), seated.unseated, show, t),
    }
  if (!cartridge) return undefined
  return {
    name: cartridge.name,
    class: cartridgeClass(a.recordTable),
    boreDiameter: mmToM(a.specValue('chamber', 'F')),
    // Q describes the record's land diameter F: a typed other bore diameter leaves no record area
    boreArea: recordBoreArea(mm2ToM2(a.specValue('chamber', 'Q')), mmToM(a.specValue('chamber', 'F')), a.boreDiameter),
    twist: mmToM(a.specValue('chamber', 'u')),
    capacity: lessBullet(
      seated.caseVolume === undefined
        ? undefined
        : {
            si: seated.caseVolume,
            source: a.measuredCapacity
              ? t('your measured case capacity, without the bullet')
              : t('{capacity}, without the bullet', {
                  capacity: capacityText(seated.water, cartridge.name, t),
                }),
          },
      seated.unseated,
      show,
      t,
    ),
  }
}

/** The case capacity a volume starts from, as its mark names it: a capacity record does not state its brass. */
function capacityText(water: Seated['water'], name: string, t: Translator['t']) {
  if (water?.from === 'measured') return t('your measured case capacity')
  if (water?.from === 'case') return t('the stated capacity of the chosen brass record')
  const sources = water?.sources?.join(', ')
  return sources
    ? t('case capacity of {name}: {sources}, brass not stated', { name, sources })
    : t('case capacity record of {name}, brass not stated', { name })
}

/** Where the seated volume and travel come from: the case capacity, and the barrel length with its source. */
function seatedSourcesOf(
  a: {
    seated: Seated
    barrelDefault: Suggestion | undefined
    cartridge: { name: string } | undefined
    design: { name: string } | undefined
    system: UnitSystem
  },
  t: Translator['t'],
): Partial<Record<PreviewKey, string>> {
  const { seated, barrelDefault, system } = a
  const out: Partial<Record<PreviewKey, string>> = {}
  if (seated.volume !== undefined) {
    const capacity =
      a.design && seated.water?.from !== 'measured'
        ? t('outline of the user design {name} less a wall', { name: a.design.name })
        : capacityText(seated.water, a.cartridge?.name ?? '', t)
    out.volume = t('Approximate: {capacity}, less the seated bullet.', { capacity })
  }
  const barrel = seated.barrel
  if (seated.travel !== undefined && barrel !== undefined) {
    const fill = {
      barrel: withUnit('barrelLength', system, barrel),
      // a typed length equal to the default is still typed
      source: seated.barrelTyped || !barrelDefault ? t('typed') : barrelDefault.source,
    }
    out.travel = seated.cylinder?.run
      ? t('Approximate: barrel length {barrel} ({source}) plus the cylinder run, less the seated bullet base.', fill)
      : t('Approximate: barrel length {barrel} ({source}) less the seated bullet base.', fill)
  }
  return out
}

/** The run's fields the user did not type, in the fields' order, with their values and sources. */
function untypedRowsOf(
  now: RunValues,
  fromSeating: readonly PreviewKey[],
  c: {
    cartridge: { name: string } | undefined
    design: { name: string } | undefined
    bulletRecord: { construction?: StructureFields | undefined } | undefined
    fittedPowder: boolean
    baseSuggestions: Suggestions
    followed: ReadonlySet<FollowKey>
    suggestions: Suggestions
    defaulted: ReadonlySet<string>
    typed: ReadonlySet<string>
    defaults: WorkbenchDefaults
    system: UnitSystem
  },
  t: Translator['t'],
): UntypedRow[] {
  const { suggestions, defaults, system } = c
  const from = {
    ...c,
    now,
    fromSeating,
    seatedSources: seatedSourcesOf(
      {
        seated: now.seated,
        barrelDefault: suggestions.barrelLength,
        cartridge: c.cartridge,
        design: c.design,
        system,
      },
      t,
    ),
    earlierStart: earlierStartPressure({
      barrel: now.seated.barrelField ?? c.baseSuggestions.barrelLength?.si,
      construction: c.bulletRecord?.construction,
      current: defaults.startPressure,
      fittedPowder: c.fittedPowder,
    }),
  }
  return interiorFields.flatMap(({ key }) => {
    const si = now.fields[key]?.si
    const source = si === undefined ? undefined : untypedSource(key, si, from, t)
    return si === undefined || source === undefined ? [] : [{ key, si, source }]
  })
}

/** Where a run field's value comes from when the user did not type it: seated, a followed default or the firearm's, a Settings or cited default, or a start pressure equal to the current or the earlier default (a saved load holds it as a value). */
function untypedSource(
  key: string,
  si: number,
  a: {
    now: RunValues
    fromSeating: readonly PreviewKey[]
    seatedSources: Partial<Record<PreviewKey, string>>
    followed: ReadonlySet<FollowKey>
    suggestions: Suggestions
    defaulted: ReadonlySet<string>
    typed: ReadonlySet<string>
    defaults: WorkbenchDefaults
    earlierStart: number | undefined
    system: UnitSystem
  },
  t: Translator['t'],
): string | undefined {
  const seatedKey = a.fromSeating.find((k) => k === key)
  if (seatedKey) return a.seatedSources[seatedKey]
  const follow = followKeys.find((k) => k === key)
  const given = follow && a.followed.has(follow) ? a.suggestions[follow] : undefined
  if (given?.si === si && !(follow === 'volume' && seatingOwnsVolume(a.now.seated))) return given.source
  if (a.defaulted.has(key)) return defaultSource(key as DefaultKey, a.defaults, t)
  const current = a.suggestions.startPressure
  // a value typed since the load opened is the user's, also when it equals a default
  if (key !== 'startPressure' || !current || a.typed.has(key)) return
  const kept = keptStartPressure(si, current.si, a.earlierStart)
  if (kept === 'current') return t('equals the default: {source}', { source: current.source })
  if (kept === 'earlier')
    return t(
      'equals the earlier default for this bullet and barrel, which a load saved before the current rule keeps; the current rule gives {value}',
      { value: withUnit('pressure', a.system, current.si) },
    )
}

/** Whether the seating the load carries is the start's own: the barrel nobody typed. */
function seatingKeptOf(seated: Seated, suggestions: Suggestions) {
  if (seated.barrel === undefined) return true
  return Math.abs(seated.barrel - (suggestions.barrelLength?.si ?? Number.NaN)) <= 1e-9 * seated.barrel
}

/** The `ladder` of a load file: the kind, step count, step and direction; none for a single charge. */
function ladderPartOf(
  steps: number,
  kind: RunnableLadderKind,
  step: number | undefined,
  direction: LadderDirection,
): LoadParts['ladder'] {
  if (steps < 2) return undefined
  return { kind, stepCount: steps, step, direction }
}

/** A new load with nothing chosen or typed: the start card replaces the cards. */
function isFresh(a: {
  chosen: unknown[]
  byHand: boolean
  ladderRecords: readonly unknown[]
  fields: Fields
  defaulted: ReadonlySet<string>
}) {
  if (a.chosen.some(Boolean) || a.byHand || a.ladderRecords.length > 0) return false
  return Object.entries(a.fields).every(([k, v]) => a.defaulted.has(k) || v.text === '')
}

/** The card or block of the next open step, marked until the first result (as the checklist); the charge has a block of its own. */
function nextPanelOf(next: number, hasVolume: boolean): InputPanel | 'charge' | undefined {
  const panels = ['cartridge', 'bullet', 'powder', 'charge', hasVolume ? 'firearm' : 'cartridge']
  return panels[next] as InputPanel | 'charge' | undefined
}

const refOf = (record: { id: string } | undefined) => record && catalogueRef(record.id)

/** The cartridge the file for the API names: the catalogue record, else the user's design the file carries. */
const apiCartridgeRef = (record: { id: string } | undefined, design: { id: string } | undefined) =>
  refOf(record) ?? (design && userRef(design.id))

/** No record and no design is chosen. */
const noneChosen = (...chosen: unknown[]) => !chosen.some(Boolean)

/** The capacity entry's message while a run is refused for want of a capacity. */
const capacityErrorOf = (asked: boolean, key: ReturnType<typeof cartridgeNeededKey>, t: Translator['t']) =>
  asked && key === 'measuredWaterCapacity' ? t(capacityNeededMessage) : undefined

/** The one message of what the cartridge lacks (`cartridgeNeededKey`), none when it lacks nothing. */
const cartridgeRefusal = (key: ReturnType<typeof cartridgeNeededKey>): LinguiSay | undefined =>
  key && ((t) => t(key === 'cartridge' ? cipRecordNeededMessage : capacityNeededMessage))

/** The File menu's request for the cartridge an opened load named none of, while none is chosen. */
const cartridgeNoteOf = (openedBare: boolean, noCartridge: boolean, t: Translator['t']) =>
  openedBare && noCartridge ? t('This load has no cartridge: choose one to run and save it.') : undefined

/** What a run still needs, in the order of the cards; the first open one is next. */
function todoOf(a: {
  cartridge: CartridgeChoice | undefined
  cartridgeDesign: UserCartridgeView | undefined
  bulletLabel: string | undefined
  bulletDesign: { name: string } | undefined
  powderLabel: string | undefined
  has: (keys: readonly string[]) => boolean
  /** The chosen bullet has no length, typed or in its record. */
  lengthNeeded: boolean
  /** The cartridge lacks a capacity, or the CIP record the powder's bore resistance reads. */
  cartridgeNeeded: boolean
  t: Translator['t']
}) {
  const { cartridge, cartridgeDesign, has, t } = a
  return [
    {
      label: /*i18n*/ { id: 'workbench.todo.cartridge', message: 'Cartridge' },
      done: !!(cartridge || cartridgeDesign) && !a.cartridgeNeeded,
      value: cartridge?.name ?? (cartridgeDesign && t('{name} (your design)', { name: cartridgeDesign.name })),
    },
    {
      label: /*i18n*/ { id: 'workbench.todo.bullet', message: 'Bullet' },
      done: has(['bulletMass']) && !a.lengthNeeded,
      value: a.bulletLabel ?? a.bulletDesign?.name,
    },
    {
      label: /*i18n*/ { id: 'workbench.todo.powder', message: 'Powder or model parameters' },
      done: has(requiredModelKeys),
      value: a.powderLabel,
    },
    { label: /*i18n*/ { id: 'workbench.todo.charge', message: 'Charge' }, done: has(['charge']) },
    {
      label: /*i18n*/ {
        id: 'workbench.todo.chamber',
        message: 'Chamber volume, bullet travel and twist',
      },
      done: has(['volume', 'travel', 'twist']),
    },
  ]
}

/** The ballistic coefficient the chart and the trajectory take: the chosen drag model's, else the other's. */
const bcOf = (bullet: Partial<Bullet> | undefined, model: DragModel) =>
  bullet?.ballisticCoefficients?.find((c) => c.dragModel === model) ??
  bullet?.ballisticCoefficients?.find((c) => c.dragModel === 'G7' || c.dragModel === 'G1')

type LinkedBullet = NonNullable<RecordValues['bullet']> & { id: string }
type LinkedPowder = NonNullable<RecordValues['powder']> & { id: string }

/** SI, with their ids: the records' values, else what the link that opened them carried. */
function recordLinkOf(a: {
  asked: Asked
  bullet: Bullet | undefined
  powder: Powder | undefined
  names: ManufacturerNames
  recordBore:
    | {
        boreFriction?: number | undefined
        engravingPressure?: number | undefined
        engravingLength?: number | undefined
      }
    | undefined
  linkedBullet: LinkedBullet | undefined
  linkedPowder: LinkedPowder | undefined
}) {
  const { asked, bullet, powder, names } = a
  return {
    bulletId: (asked.bullet?.id && catalogueIdOf(asked.bullet.id)) || bullet?.id,
    powderId: (asked.powder?.id && catalogueIdOf(asked.powder.id)) || powder?.id,
    values: {
      bullet: bullet
        ? {
            name: productLabel(bullet, names),
            length: bullet.length && toSi('length', bullet.length.value),
          }
        : a.linkedBullet,
      powder: powder
        ? {
            name: productLabel(powder, names),
            bulkDensity: powder.bulkDensity && toSi('density', powder.bulkDensity.value),
            ...a.recordBore,
            // the default temperature coefficient of a powder without its own (`interiorRequest`)
            ...(!powder.temperatureSensitivity && {
              grainForm: powder.grainForm,
              sensitivityReference: sensitivityReferenceOf(powder),
            }),
          }
        : a.linkedPowder,
    } satisfies RecordValues,
  }
}

const labelOf = (record: Bullet | Powder | undefined, names: ManufacturerNames) => record && productLabel(record, names)

const userRefOf = (id: string | undefined) => (id ? userRef(id) : undefined)

/** The gun weight when above 0: a weight of 0 or less is no weight. */
const usableWeight = (weight: FieldValue | undefined) => (weight && (weight.si ?? 0) > 0 ? weight : emptyStep)

/** The bullet length a run reads, mm: the typed one or the record's, else the link's. */
function bulletLengthOf(values: BulletValues, linked: LinkedBullet | undefined) {
  const si = values.bulletLength ?? linked?.length
  return si === undefined ? undefined : fromSi('length', si)
}

/** The bullets that fit the cartridge (`GET /bullets?cartridge`); all without its CIP values or with all diameters on. */
function bulletFilter(allDiameters: boolean, cartridge: CartridgeChoice | undefined) {
  const bulletFit = allDiameters ? undefined : fitOf(cartridge)
  const bulletParams = bulletFit && cartridge ? `&cartridge=${encodeURIComponent(cartridge.id)}` : ''
  return { bulletFit, bulletParams }
}

/** The measured capacity as a user record of its own, stored with the load, and the capacity reference the load keeps. */
function capacityRefsOf(
  cartridgeRef: string | undefined,
  measuredWaterCapacity: number | undefined,
  askedCapacity: string | undefined,
  chosenCapacity: string | undefined,
  shared: boolean,
) {
  const measuredCapacity =
    measuredWaterCapacity !== undefined && cartridgeRef
      ? { cartridge: cartridgeRef, m3: measuredWaterCapacity, origin: shared ? ('shared' as const) : ('user' as const) }
      : undefined
  const capacityRef = savedCapacityRef(
    measuredCapacity && measuredCapacityRef(measuredCapacity.cartridge, measuredCapacity.m3, measuredCapacity.origin),
    askedCapacity,
    chosenCapacity && catalogueRef(chosenCapacity),
  )
  return { measuredCapacity, capacityRef }
}

const resultLineOf = (outcome: Outcome, system: UnitSystem, t: Translator['t']) =>
  outcome.kind === 'ok' ? resultLine(outcome, system, t) : undefined

/** Groove Z (m) and bore area Q (m2): the firearm's measured groove replaces Z; Q holds while the bore diameter is its land diameter and the firearm measured neither (`suggestDefaults` drops it the same way). */
function boreOf(
  gun: { boreDiameter?: number | undefined; grooveDiameter?: number | undefined } | undefined,
  record: { recordGrooveM: number | undefined; qM: number | undefined; landM: number | undefined },
  boreDiameter: number | undefined,
) {
  // a field the editor allows to hold 0 is no measurement
  const groove = positiveOr(gun?.grooveDiameter)
  const measured = positiveOr(gun?.boreDiameter) !== undefined || groove !== undefined
  return {
    grooveM: groove ?? record.recordGrooveM,
    qUsed: measured ? undefined : recordBoreArea(record.qM, record.landM, boreDiameter),
  }
}

/** Case length, mm: the chosen brass group's measured trim length (`brass`), else the sheet's L3 (`cip`). */
const caseLengthOf = (brass: OwnCase | undefined, cip: number | undefined) =>
  brass?.trimLength === undefined
    ? { mm: cip, brass: undefined }
    : { mm: brass.trimLength, brass: { name: brass.name, mm: brass.trimLength, cip } }

/** Under the keys of the fields that can replace it, as their placeholders; undefined without the law, a loaded cartridge record or a bore diameter and start pressure. */
function recordBoreOf(o: {
  fields: Fields
  powder: Powder | undefined
  cartridge: CartridgeChoice | undefined
  groove: Groove | undefined
  qUsed: number | undefined
  grooveM: number | undefined
  bulletLength: ReturnType<typeof bulletLengthOf>
}) {
  const { fields, powder, cartridge, groove } = o
  const [d, start] = [fields.boreDiameter?.si, fields.startPressure?.si]
  if (!powder?.interior?.resistance || d === undefined || start === undefined) return
  if (cartridge && groove?.id !== cartridge.id) return
  const { resistance } = recordResistance(powder, {
    boreDiameter: d,
    boreArea: boreArea({
      area: fields.boreArea?.si ?? o.qUsed,
      boreDiameter: d,
      grooveDiameter: o.grooveM,
    }),
    startPressure: start,
    cartridge: cartridge && { g1: cartridge.g1, z: groove?.z },
    bulletLengthMm: o.bulletLength,
  })
  return resistanceFields(resistance)
}

/** A bore resistance under the keys of the fields that can replace it. */
const resistanceFields = (r: ReturnType<typeof recordResistance>['resistance']) => ({
  boreFriction: r?.friction,
  engravingPressure: r?.engraving?.[0]?.pressure,
  engravingLength: r?.engraving?.at(-1)?.travel,
})

/** The name of a powder record without burn values whose model fields are not all typed; it cannot run. */
function burnlessOf(powder: Powder | undefined, design: unknown, fields: Fields, label: string | undefined) {
  if (!powder || design || !powderIncomplete(powder)) return
  return requiredModelKeys.some((k) => fields[k]?.si === undefined) ? label : undefined
}

const positiveOr = (x: number | undefined) => (x !== undefined && x > 0 ? x : undefined)

/** The note on a bullet below the firearm's measured groove diameter (SI): the gap the model leaves out. */
function undersizeNote(
  bullet: number | undefined,
  groove: number | undefined,
  length: (si: number | undefined) => string | undefined,
  t: Translator['t'],
) {
  if (bullet === undefined || groove === undefined || !(groove > bullet)) return ''
  return t(
    'The bullet diameter {diameter} is below the measured groove diameter {groove} of your firearm: gas passes the bullet, which the model leaves out.',
    { diameter: length(bullet) ?? '', groove: length(groove) ?? '' },
  )
}

/** The firearm the defaults read: its name, twist, barrel length and measured bore and groove diameter. */
const gunSource = (
  gun:
    | {
        name: string
        data: {
          twist?: number | undefined
          barrelLength?: number | undefined
          boreDiameter?: number | undefined
          grooveDiameter?: number | undefined
        }
      }
    | undefined,
) =>
  gun && {
    name: gun.name,
    twist: gun.data.twist,
    barrelLength: gun.data.barrelLength,
    boreDiameter: gun.data.boreDiameter,
    grooveDiameter: gun.data.grooveDiameter,
  }

type PreviewFields = Partial<Record<PreviewKey, FieldValue | undefined>>

/** The same gap, exit and cylinder run, or no cylinder both times: what the run's leak and travel read. */
const sameCylinder = (a: Seated['cylinder'], b: Seated['cylinder']) =>
  a?.gap === b?.gap && a?.exit === b?.exit && a?.run === b?.run

/** The fields to write (empty, or still the last seated value; a volume that followed a seating without one is emptied) and the values that follow it from now on. */
export function followPlan(
  values: Seated,
  now: Fields,
  a: {
    followed: ReadonlySet<FollowKey>
    written: Partial<Record<FollowKey, number | undefined>>
    previewed: Partial<Record<PreviewKey, number>>
    field: (k: PreviewKey, v: number) => FieldValue
  },
) {
  const next: PreviewFields = {}
  const following: Partial<Record<PreviewKey, number>> = {}
  for (const k of previewKeys) {
    const v = values[k]
    const si = now[k]?.si
    if (v === undefined) {
      // not seated in a case of known volume, or a cartridge without a capacity: the earlier seating's volume goes
      const unseated = k === 'volume' && (values.caseVolume !== undefined || values.noCapacity === true)
      if (unseated && si !== undefined && si === a.previewed[k]) next[k] = { text: '', si: undefined }
      continue
    }
    const wasDefault = k === 'volume' && a.followed.has(k) && si === a.written.volume
    if (si !== undefined && Math.abs(si - v) <= 1e-9 * v) following[k] = si
    else if (si === undefined || si === a.previewed[k] || wasDefault) {
      following[k] = v
      next[k] = a.field(k, v)
    }
  }
  return { next, following }
}

/** On a new cartridge the volume still seated from the earlier one is emptied and follows no more; a typed volume stays. */
export function cartridgeSwitchPlan(now: Fields, previewed: Previewed): { next: PreviewFields; following: Previewed } {
  const { volume, ...following } = previewed
  const seatedBefore = volume !== undefined && now.volume?.si === volume
  return { next: seatedBefore ? { volume: { text: '', si: undefined } } : {}, following }
}

/** `next` and the fields that already held the seated value, in the seating's text: same SI value. */
function seatedUpdate(next: PreviewFields, seatedText: PreviewFields, now: Fields) {
  const update: PreviewFields = { ...next }
  for (const k of previewKeys) if (!next[k] && seatedText[k]?.text !== now[k]?.text) update[k] = seatedText[k]
  return update
}

/** True while the seating owns the volume: its seated value, or none when the bullet seats in a case of known volume but leaves no valid volume behind it; the case volume default fills it only without a seating. */
export const seatingOwnsVolume = (s: Seated) =>
  s.volume !== undefined || (s.overallLength !== undefined && s.caseVolume !== undefined)

/** The start's own seating, with a barrel nobody typed, completes the start (no edit). */
const isStartSeating = (values: Seated, suggestions: Suggestions) =>
  values.atStart && (values.barrel === undefined || values.barrel === suggestions.barrelLength?.si)

type Form = Pick<ReturnType<typeof useForm<Fields>>, 'getValues' | 'setFieldValue' | 'clearFieldError'>

/** To the cited default, else empty, when the previous powder record filled them and the user did not edit them; returns the keys that got a default. */
function revertRecordFill(
  form: Form,
  previous: Record<string, number>,
  defaults: WorkbenchDefaults,
  system: UnitSystem,
) {
  const back = new Set<string>()
  for (const key of unchangedFromRecord(previous, siValues(form.getValues()))) {
    const given = (defaultKeys as readonly string[]).includes(key) ? defaults[key as DefaultKey] : undefined
    const spec = interiorFields.find((s) => s.key === key) as FieldSpec
    form.setFieldValue(
      key,
      given === undefined ? emptyStep : { text: fixedFieldText(spec.quantity, system, given), si: given },
    )
    form.clearFieldError(key)
    if (given !== undefined) back.add(key)
  }
  return back
}

/** The range tolerance of a chamber volume that still is the approximate default, with its interval: none for a typed or measured one. */
export function approximateVolumeTolerance(
  suggestion: Suggestion | undefined,
  value: number | undefined,
  followed: ReadonlySet<FollowKey>,
): number | undefined {
  if (!suggestion?.halfWidth || value === undefined || !followed.has('volume')) return undefined
  // the field holds the default, up to the rounding of its text
  if (Math.abs(value - suggestion.si) > 1e-9 * suggestion.si) return undefined
  return Math.min(suggestion.halfWidth, maxVolumeFraction)
}

/** The capacity's tolerance while the field holds the seated volume or the followed default, plus an estimated bullet volume's interval; none for a typed volume, which keeps the API's 1 %. */
export function runVolumeTolerance(a: {
  volume: number | undefined
  seated: Seated
  previewed: Partial<Record<PreviewKey, number>>
  suggestion: Suggestion | undefined
  followed: ReadonlySet<FollowKey>
}): { fraction: number | undefined; rule: CapacityRule | undefined } {
  const { volume, seated } = a
  if (volume === undefined) return { fraction: undefined, rule: undefined }
  const bullet = approximateVolumeTolerance(a.suggestion, volume, a.followed)
  const followsDefault = a.followed.has('volume') && a.suggestion?.si === volume
  const capacity = volume === a.previewed.volume || followsDefault ? seated.capacity : undefined
  const fraction = volumeFraction({ capacity, caseVolume: seated.caseVolume, volume, bullet })
  return { fraction, rule: fraction === undefined ? undefined : capacity?.rule }
}

/** Whether the records an opened load's start pressure reads are on their way: the asked ones, the firearm library and, without a known barrel, the cartridge record, whose class picks the barrel the rule assumes. */
function startRecordsPending(a: {
  asked: Asked
  firearmPending: boolean
  barrelKnown: boolean
  cartridge: string | undefined
  /** The cartridge ids of the record read and of a failed read. */
  read: (string | undefined)[]
}) {
  if (a.firearmPending || Object.values(a.asked).some((r) => r && !r.failed)) return true
  return a.cartridge !== undefined && !a.barrelKnown && !a.read.includes(a.cartridge)
}

/** What an opened load's start pressure does once its records are in: whether it follows the current default, and the value it moved from, if any. A load without one follows already and moved from the value of the rule before. */
export function openedStartMove(a: {
  opened: { held: boolean; marked: boolean | undefined }
  si: number | undefined
  current: number
  barrel: number | undefined
  /** The barrel length is typed for this load: known, also where it equals an assumed default. */
  barrelTyped?: boolean | undefined
  barrelDefault: Suggestion | undefined
  construction: Parameters<typeof startPressureDefault>[0]['construction']
  settings: number
  fittedPowder: boolean
  /** The powder record gives its own start pressure. */
  recordStart: boolean
}): { follow: boolean; was: number | undefined } {
  const { opened, si, current, barrel } = a
  const stays = { follow: false, was: undefined }
  // a powder with its own start pressure ran at it under either rule
  if (a.recordStart) return stays
  if (!opened.held) {
    const former = formerStartPressure({
      barrel,
      barrelAssumed: !a.barrelTyped && barrel === a.barrelDefault?.si && a.barrelDefault?.assumed === true,
      construction: a.construction,
      current: a.settings,
      fittedPowder: a.fittedPowder,
    })
    return { follow: false, was: former === current ? undefined : former }
  }
  if (si === undefined) return stays
  const earlier = earlierStartPressure({
    barrel,
    construction: a.construction,
    current: a.settings,
    fittedPowder: a.fittedPowder,
  })
  if (!(opened.marked ?? keptStartPressure(si, current, earlier) === 'earlier')) return stays
  return {
    follow: true,
    was: keptStartPressure(si, current, undefined) === 'current' ? undefined : si,
  }
}

/** The line that says an opened load's start pressure moved, while the run holds the value it moved to: a start pressure typed since makes it stale. */
function movedLine(moved: { say: LinguiSay; si: number } | undefined, ran: number | undefined) {
  if (!moved) return
  return ran === undefined || keptStartPressure(ran, moved.si, undefined) ? moved.say : undefined
}

/** `base` with the start pressure default: the barrel of the preview's field (typed, seated or not), else the start's own, and the bullet's construction; a barrel that still follows an assumed default counts as assumed, a typed one is known. */
function withStartPressure(
  base: Suggestions,
  a: {
    barrel: number | undefined
    barrelTyped: boolean | undefined
    construction: Parameters<typeof startPressureDefault>[0]['construction']
    current: number
    system: UnitSystem
    t: Translator['t']
  },
): Suggestions {
  const { barrel, construction, current, system, t } = a
  const show = {
    text: (si: number) => formatQuantity('pressure', system, si),
    unit: system.pressure.symbol,
  }
  const used = barrel ?? base.barrelLength?.si
  const followsDefault = !a.barrelTyped && used === base.barrelLength?.si
  return {
    ...base,
    startPressure: startPressureDefault({
      barrel: used,
      barrelAssumed: followsDefault && base.barrelLength?.assumed === true,
      cartridgeClass: followsDefault ? base.barrelLength?.cartridgeClass : undefined,
      construction,
      current,
      show,
      t,
    }),
  }
}

/** The defaults a reference gives again on opening: not the start pressure by construction (the approximate one), which a load file and the API do not know, so it is saved as a value. */
function savedSuggestions(s: Suggestions): Suggestions {
  if (!s.startPressure?.approximate) return s
  const { startPressure: _byConstruction, ...rest } = s
  return rest
}

/** The defaulted fields a load leaves out: not the start pressure by construction, saved as a value even where it equals the Settings default. */
function savedDefaulted(defaulted: ReadonlySet<string>, s: Suggestions): ReadonlySet<string> {
  if (!s.startPressure?.approximate || !defaulted.has('startPressure')) return defaulted
  return new Set([...defaulted].filter((k) => k !== 'startPressure'))
}

/** The saved values marked as a default (`analysis.fromDefault`): the start pressure by construction while the field follows it; none, so no list, while a start pressure opened without the list is neither typed nor followed. */
function savedFromDefault(
  followed: ReadonlySet<FollowKey>,
  s: Suggestions,
  openedUnmarked: boolean,
  typed: ReadonlySet<string>,
): ReadonlySet<string> | undefined {
  if (openedUnmarked && !typed.has('startPressure') && !followed.has('startPressure')) return
  return new Set(followed.has('startPressure') && s.startPressure?.approximate ? ['startPressure'] : [])
}

/** The run's `noCoefficient`: a powder record with a model and no temperature coefficient, at the temperature of its fit. */
export function noCoefficientOf(powder: Powder | undefined) {
  const i = powder?.interior
  // a grain form with a default coefficient (#842) runs with it
  if (!i || hasSensitivity(powder)) return
  return {
    noCoefficient: { reference: toSi('temperature', i.propellantTemperature.value) },
  }
}

/** Both added, at most `maxVolumeFraction`, either alone as it is; `cavityVolumeFraction` holds the default 1 %. */
function combinedVolumeFraction(approximate: number | undefined, cavity: number | undefined): number | undefined {
  if (approximate === undefined) return cavity
  if (cavity === undefined) return approximate
  return Math.min(approximate + cavity - pressureToleranceDefaults.volumeFraction, maxVolumeFraction)
}

/** The followed fields with the start pressure added when `follow`. */
const followingStart = (s: ReadonlySet<FollowKey>, follow: boolean): ReadonlySet<FollowKey> =>
  follow ? new Set([...s, 'startPressure']) : s

/** Writes the powder record's model parameters into the fields, except the `keep` ones; the keys written. */
function fillRecordValues(form: Form, values: Record<string, number>, keep: ReadonlySet<string>, system: UnitSystem) {
  const filled = Object.entries(values).filter(([key]) => !keep.has(key))
  for (const [key, si] of filled) {
    const spec = interiorFields.find((s) => s.key === key) as FieldSpec
    form.setFieldValue(key, { text: fixedFieldText(spec.quantity, system, si), si })
    form.clearFieldError(key)
  }
  return new Set(filled.map(([key]) => key))
}

/** The step size field's own error: invalid, or not above 0. */
function ownStepError(spec: FieldSpec, v: FieldValue, shown: UnitSystem, i18n: I18n): LinguiSay | undefined {
  if (fieldError(spec, v, shown, i18n) !== undefined) return (_, i18n) => fieldError(spec, v, shown, i18n) ?? ''
  if (v.si === undefined || v.si > 0) return
  return (t, i18n) => t('{label} must be above 0.', { label: specText(spec.label, i18n) })
}

const postInterior = (body: unknown, signal: AbortSignal) =>
  apiFetch('interior', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

/** The plan of a seating or temperature ladder: its steps, or why it cannot run. */
function plannedLadder<S, T>(
  steps: number,
  kind: RunnableLadderKind,
  plans: { seating: () => S; temperature: () => T; temperatureBlock: LinguiSay | undefined },
) {
  if (steps < 2) return
  if (kind === 'seating') return plans.seating()
  if (kind !== 'temperature') return
  return plans.temperatureBlock ? { error: plans.temperatureBlock } : plans.temperature()
}

/** A seating step has the volume tolerance of its own cavity bracket, added to the approximate default volume's (`volumeTolerance`). */
function planRows(
  kind: RunnableLadderKind,
  steps: SeatingStep[] | number[],
  volumeTolerance: number | undefined,
): Partial<Step>[] {
  return kind === 'seating'
    ? (steps as SeatingStep[]).map((seating) => ({
        seating,
        volumeFraction: combinedVolumeFraction(
          volumeTolerance,
          cavityVolumeFraction(seating.cavityRange, seating.volume),
        ),
      }))
    : (steps as number[]).map((temperature) => ({ temperature }))
}

/** The request body: a charge ladder runs in the API, a planned ladder is sent step by step. */
function ladderRequest<B extends object>(
  body: B,
  plan: Partial<Step>[] | undefined,
  stepCount: number,
  chargeStep: number | undefined,
  direction: LadderDirection,
) {
  if (plan || stepCount < 2 || chargeStep === undefined) return body
  return { ...body, ladder: { chargeStep, stepCount, direction } }
}

/** The cartridge's CIP table, and the note for why a cartridge has none to read. */
async function tableOf(
  cartridge: CartridgeChoice | undefined,
  groove: Groove | undefined,
  recordTable: string | undefined,
  signal: AbortSignal,
) {
  // a record still loading is waited for
  const pending = !!cartridge && groove?.id !== cartridge.id
  const fetched = pending
    ? await fetchRecord<CartridgeDetail>('cartridges', cartridge.id, signal).catch(() => undefined)
    : undefined
  const table = pending ? fetched?.table : recordTable
  // the factor 1.75 of a cartridge with an id but no table: the note says why
  if (!cartridge || table !== undefined) return { table, gasFactorNote: undefined }
  const unloaded = pending && !fetched
  return {
    table,
    gasFactorNote: unloaded ? 'cartridge record not loaded' : 'cartridge record without a CIP table',
  }
}

const gasFactorOf = (table: string | undefined) =>
  cartridgeClass(table) === 'pistol' ? gasVelocityFactor.pistol : gasVelocityFactor.rifle

/** The rows of a planned ladder: the answers become steps, an error step keeps the API's message. */
function planSteps(plan: Partial<Step>[], answers: Answer[], charge: number): Step[] {
  return plan.map((row, i) => {
    const { res, json } = nth(answers, i)
    if (res.ok && json !== undefined) return { charge, body: json, ...row }
    const message = json?.message ?? `Error ${res.status}.`
    return { charge, error: { message, reason: json?.reason }, ...row }
  })
}

/** The one request, or the planned ladder's steps with at most 4 in flight; nothing when a change aborted it. */
async function runRequest(
  plan: Partial<Step>[] | undefined,
  request: unknown,
  body: ReturnType<typeof interiorBody>,
  signal: AbortSignal,
) {
  const charge = body.load.charge
  if (!plan) {
    const res = await postInterior(request, signal)
    const json: Answer['json'] = await res.json().catch(() => undefined)
    // a change while the body was read aborted it; the shown result stays marked
    if (signal.aborted) return
    return { res, json, steps: res.ok && json !== undefined ? stepsOf(json, charge) : [] }
  }
  const answers: Answer[] = []
  await runBatch(plan, 4, signal, async (row, i) => {
    const res = await postInterior(stepBody(body, { charge, ...row }), signal)
    answers[i] = { res, json: await res.json().catch(() => undefined) }
  })
  if (signal.aborted) return
  // a busy API or a step past its deadline (503) is a failed request, not a model error; the first answer stands for the run's status when no step has a result
  const shown = answers.find((a) => a.res.status === 503) ?? answers.find((a) => !a.res.ok) ?? nth(answers, 0)
  return { ...shown, steps: shown.res.status === 503 ? [] : planSteps(plan, answers, charge) }
}

/** The step a new run shows: the first with a result; a ladder around the charge its middle step. */
function firstStep(steps: Step[], around: boolean) {
  const middle = around ? (steps.length - 1) / 2 : -1
  return steps[middle]?.body ? middle : steps.findIndex((s) => s.body)
}

const ladderOf = (
  plan: Partial<Step>[] | undefined,
  kind: RunnableLadderKind,
  seatingBy: SeatingLengths['lengthKind'] | undefined,
) => ({
  kind: plan ? kind : ('charge' as const),
  seatingBy: plan && kind === 'seating' ? seatingBy : undefined,
})

type Named = { name?: string | undefined } | undefined

/** The names the printed sheet shows for the load's records. */
function identityOf(a: {
  cartridge: CartridgeChoice | undefined
  cartridgeDesign: { name: string } | undefined
  bulletLabel: string | undefined
  bulletDesign: Named
  linkedBullet: Named
  powderLabel: string | undefined
  powderDesign: Named
  linkedPowder: Named
}) {
  const design = a.cartridgeDesign && `${a.cartridgeDesign.name} (user design)`
  return {
    cartridge: a.cartridge?.name ?? design,
    bullet: a.bulletLabel ?? a.bulletDesign?.name ?? a.linkedBullet?.name,
    powder: a.powderDesign ? `${a.powderLabel} (user design)` : (a.powderLabel ?? a.linkedPowder?.name),
  }
}

/** The values a run reads, taken once: the fields, the seated bullet and the values the seating preview wrote. */
type RunValues = { seated: Seated; fields: Fields; previewed: Partial<Record<PreviewKey, number>> }

/** So the request and the result read the same (#970): a hollow base's cavity bracket tolerance while the volume follows the seated bullet, and the seated values still in the fields. */
export function runSeatingOf(now: RunValues) {
  const fromSeating = fromSeatingOf(now.seated, now.fields, now.previewed)
  const volumeFraction = fromSeating.includes('volume')
    ? cavityVolumeFraction(now.seated.cavityRange, now.seated.volume)
    : undefined
  return { volumeFraction, fromSeating }
}

/** The seated values still the ones the seating preview wrote. */
const fromSeatingOf = (seated: Seated, fields: Fields, previewed: Partial<Record<PreviewKey, number>>) =>
  previewKeys.filter((k) => seated[k] !== undefined && fields[k]?.si === previewed[k])

/** A request that gives no band (busy, past its deadline, unreachable) is said so. */
function fetchBand(request: unknown, signal: AbortSignal): Promise<SampledBand> {
  const failed: SampledBand = { status: 'failed' }
  return postInterior(request, signal)
    .then((r) => (r.ok ? r.json() : undefined))
    .then((answer: { sampled?: SampledBand } | undefined) => answer?.sampled ?? failed)
    .catch(() => failed)
}

/** Peak breech pressure (Pa) at both ends of `interval`, [low, high], as two runs of the same request (`coldPeakInterval` in ballistics does the same); none at or above the reference, or without a result. */
async function fetchColdPeak(
  body: { load: Parameters<typeof stepLoad>[0] },
  interval: readonly [number, number],
  signal: AbortSignal,
): Promise<[number, number] | undefined> {
  const { load } = body
  const s = load.propellant.temperatureSensitivity
  if (!s || !(load.propellantTemperature < s.reference)) return
  const peak = (cold: number) =>
    postInterior(
      {
        ...body,
        load: {
          ...load,
          propellant: { ...load.propellant, temperatureSensitivity: { ...s, cold } },
        },
      },
      signal,
    )
      .then((r) => (r.ok ? r.json() : undefined))
      .then((a: InteriorResponse | undefined) => a?.result?.peakBreechPressure)
      .catch(() => undefined)
  const [a, b] = await Promise.all(interval.map(peak))
  return a === undefined || b === undefined ? undefined : [Math.min(a, b), Math.max(a, b)]
}

/** The outcome with the cold-side interval of step `step`, when it is still the run's result showing it. */
function withColdPeak(o: Outcome | undefined, id: number, step: number, coldPeak: [number, number]) {
  if (o?.kind !== 'ok' || o.id !== id || o.selected !== step || !o.sensitivityDefault) return o
  return { ...o, sensitivityDefault: { ...o.sensitivityDefault, coldPeak } }
}

/** The outcome with the sampled band of the step shown first, when it is still the run's result. */
function withBand(o: Outcome | undefined, id: number, first: number, sampled: SampledBand) {
  if (o?.kind !== 'ok' || o.id !== id) return o
  return {
    ...o,
    body: o.selected === first ? { ...o.body, sampled } : o.body,
    steps: o.steps.map((s, i) => (i === first && s.body ? { ...s, body: { ...s.body, sampled } } : s)),
  }
}

/** A refusal when the model reports every step as invalid, else the failed request's status. */
export function failedRun(steps: Step[], res: Response, json: Answer['json']) {
  // a ladder shows the first step's error; a step of a failed request (500) is no refusal
  const error = res.ok || res.status === 422 ? steps[0]?.error : undefined
  const status = error ? 422 : res.status
  return {
    outcome: {
      kind: 'error' as const,
      status,
      body: error ? { statusCode: 422, notice: json?.notice, ...error } : (json as ErrorBody | undefined),
      retryAfter: res.headers.get('retry-after'),
    },
    text: status === 422 ? 'The model refused the load. The error panel gives the reason.' : `Error ${status}.`,
  }
}

/** The fields of a link's query, with the default of a defaulted field the link leaves out. */
function linkedFieldsOf(
  query: URLSearchParams,
  system: UnitSystem,
  defaults: WorkbenchDefaults,
  withDefaults: boolean,
) {
  const linked = queryFields(query, interiorFields, system, fixedFieldText)
  const missing = withDefaults ? defaultKeys.filter((k) => linked[k]?.si === undefined) : []
  for (const k of missing) {
    const spec = interiorFields.find((s) => s.key === k) as FieldSpec
    linked[k] = { text: fixedFieldText(spec.quantity, system, defaults[k]), si: defaults[k] }
  }
  return { linked, missing }
}

/** The fields it holds, none for the rest, and the base form (a text) when it names one. */
const typedBulletOf = (query: URLSearchParams, system: UnitSystem): Fields => {
  const typed = Object.fromEntries(
    Object.entries(queryFields(query, bulletFields, system, fixedFieldText)).filter(([, f]) => f.si !== undefined),
  )
  const base = query.get(baseTypeKey) ?? ''
  return typedBaseType({ [baseTypeKey]: { text: base } })
    ? { ...typed, [baseTypeKey]: { text: base, si: undefined } }
    : typed
}

/** The values of the cartridge sheet and the powder a link's query or an opened file types: the fields it holds. */
const typedSpecOf = (query: URLSearchParams, system: UnitSystem): Fields =>
  Object.fromEntries(
    Object.entries(queryFields(query, specFields, system, fixedFieldText)).filter(([, f]) => f.si !== undefined),
  )

/** A value the user typed stays theirs, even when it equals the record's (`typed`). */
function specsGiven(
  record: Record<string, number | undefined>,
  cartridgeRef: string | undefined,
  powderRef: string | undefined,
  typed: Fields,
) {
  const given: Record<string, number | undefined> = {
    ...(cartridgeRef && { pmax: record.pmax, caseLength: record.caseLength }),
    ...(powderRef && { bulkDensity: record.bulkDensity }),
  }
  return Object.fromEntries(Object.entries(given).filter(([key]) => typedSpec(typed, key as SpecKey) === undefined))
}

/** Pa: `yours` the Pmax the user typed, else their cartridge design's, the run's limit in place of the sheet's; `shown` theirs, else the sheet's. */
function pmaxesOf(
  spec: { typed: Fields; values: { pmax?: number | undefined } },
  design: UserCartridgeView | undefined,
) {
  const yours = typedSpec(spec.typed, 'pmax') ?? (design && designPmax(design.data))
  return { yours, shown: yours ?? spec.values.pmax }
}

/** The bulk density the powder record gives, else the one its link carried, SI. */
const recordBulkDensity = (
  chosen: { bulkDensity?: { value: number } | undefined } | undefined,
  linked: { bulkDensity?: number | undefined } | undefined,
) => (chosen?.bulkDensity ? toSi('density', chosen.bulkDensity.value) : linked?.bulkDensity)

const typedDensityOf = (typed: Fields, another: unknown) => (another ? undefined : typedSpec(typed, 'bulkDensity'))

/** The Cartridge card's changed field keys: its specs are typed values of their own, dropped apart. */
const changedFieldKeys = (changes: Record<string, number>) =>
  cardKeys.cartridge.filter((k) => changes[k] !== undefined && !isSpecKey(k))

const isSpecKey = (key: string) => (specValueKeys as readonly string[]).includes(key)

/** The error of every field whose typed value is outside its bounds. */
const fieldErrorsOf = (linked: Fields, system: UnitSystem) =>
  Object.fromEntries(
    interiorFields.flatMap((s) => {
      // stored English: a field shows the message again in the language and units shown
      const error = linked[s.key]?.text && fieldError(s, linked[s.key], system, linguiOf('en'))
      return error ? [[s.key, error]] : []
    }),
  )

/** The step is a length for a seating ladder, a temperature difference for a temperature ladder, a charge otherwise, all as `ladderStep`. */
function queryLadder(query: URLSearchParams, system: UnitSystem) {
  const steps = Number(query.get('ladderSteps'))
  const direction = directionOf(query.get('ladderDirection'))
  const fits =
    Number.isInteger(steps) && steps > 1 && steps <= maxLadderSteps && (direction !== 'around' || steps % 2 === 1)
  if (!fits) return
  const kind = runKindOf(query.get('ladderKind'))
  const spec = stepSpecOf(kind)
  const { ladderStep = emptyStep } = queryFields(query, [{ ...spec, key: 'ladderStep' }], system, fixedFieldText)
  return { steps, kind, direction, ladderStep }
}

/** The seating a link asks for: the length key whose value is a positive number. */
const seatingKeyOf = (query: URLSearchParams) =>
  (['overallLength', 'baseToOgive'] as const).find((k) => {
    const x = Number(query.get(k))
    return Number.isFinite(x) && x > 0
  })

/** What a link carried of its bullet and powder records, under the ids it names. */
const carriedRecords = (
  carried: ReturnType<typeof recordValues>,
  bulletId: string | undefined,
  powderId: string | undefined,
) => ({
  ...(bulletId && carried.bullet && { bullet: { ...carried.bullet, id: bulletId } }),
  ...(powderId && carried.powder && { powder: { ...carried.powder, id: powderId } }),
})

/** The `catalogue:` reference of a record id, none for no id. */
const catalogueRefIn = (id: string | undefined) => (id ? catalogueRef(id) : undefined)
const catalogueIdIn = (ref: unknown) => (typeof ref === 'string' ? catalogueIdOf(ref) : undefined)

/** The id of a firearm of this browser's library, from a load's firearm reference. */
function userFirearmOf(ref: string | undefined) {
  const target = ref && parseRef(ref)
  return target && target.scope === 'user' ? target.id : undefined
}

const userCartridgeOf = (ref: string | undefined) => (ref && parseRef(ref)?.scope === 'user' ? ref : undefined)

/** The value a followed field takes: its default, or empty when the default goes and it still holds it. */
function followedValue(
  key: FollowKey,
  target: number | undefined,
  holdsWritten: boolean,
  system: UnitSystem,
): FieldValue | undefined {
  if (target !== undefined) return { text: fixedFieldText(interiorSpec(key).quantity, system, target), si: target }
  // a value the user or a gun gave stays
  return holdsWritten ? { text: '', si: undefined } : undefined
}

/** The writes a followed field's new default makes; `written` records the defaults put in. */
export function followWrites(a: {
  followed: ReadonlySet<FollowKey>
  seatedVolume: boolean
  now: Fields
  suggestions: Suggestions
  written: Partial<Record<FollowKey, number | undefined>>
  system: UnitSystem
}) {
  const writes: [FollowKey, FieldValue][] = []
  for (const k of followKeys) {
    if (!a.followed.has(k) || (k === 'volume' && a.seatedVolume)) continue
    const target = a.suggestions[k]?.si
    const current = a.now[k]?.si
    if (target !== current) {
      const value = followedValue(k, target, current === a.written[k], a.system)
      if (!value) continue
      writes.push([k, value])
    }
    a.written[k] = target
  }
  return writes
}

/** How many of the card's `keys` the user changed over their record, the base form of the Bullet card included. */
const changedCount = (
  panel: InputPanel,
  keys: readonly string[],
  changes: Record<string, number>,
  baseChanged: boolean,
) => keys.filter((k) => changes[k] !== undefined).length + (panel === 'bullet' && baseChanged ? 1 : 0)

/** The powder the run reads: the record, else the design's. */
const chosenPowderOf = (powder: Powder | undefined, design: PowderDesign | undefined) => powder ?? design?.powder

/** The powder record as "<manufacturer name> <product name>", else the design's name. */
const powderLabelOf = (powder: Powder | undefined, design: PowderDesign | undefined, names: ManufacturerNames) =>
  labelOf(powder, names) ?? design?.name

/** The record being loaded (`asked`, kept too when it did not resolve), else a user design of this browser, else the catalogue record `id`. */
const savedRef = (asked: string | undefined, design: string | undefined, id: string | undefined) =>
  asked ? catalogueRef(asked) : (design && userRef(design)) || (id ? catalogueRef(id) : undefined)

type Chosen = { id: string } | undefined

/** The references the load keeps for its cartridge, bullet and powder (`savedRef`). */
function savedRefsOf(
  asked: Asked,
  c: Record<'cartridge' | 'cartridgeDesign' | 'bullet' | 'bulletDesign' | 'powder' | 'powderDesign', Chosen>,
) {
  return {
    cartridgeRef: savedRef(asked.cartridge?.id, c.cartridgeDesign?.id, c.cartridge?.id),
    bulletRef: savedRef(asked.bullet?.id, c.bulletDesign?.id, c.bullet?.id),
    powderRef: savedRef(asked.powder?.id, c.powderDesign?.id, c.powder?.id),
  }
}

/** The case record the load names: the user's own case group, else the catalogue case. */
const caseRecordRef = (own: string | undefined, catalogue: string | undefined) =>
  (own && userRefOf(own)) || (catalogue && catalogueRef(catalogue))

/** What the generated name reads: the cartridge, the bullet, the powder and the charge. */
const nameParts = (o: {
  cartridge: { name: string } | undefined
  cartridgeDesign: { name: string } | undefined
  bulletLabel: string | undefined
  bulletDesign: { name: string } | undefined
  powder: { name: string } | undefined
  powderLabel: string | undefined
  charge: string | undefined
}) => ({
  cartridge: o.cartridge?.name ?? o.cartridgeDesign?.name,
  bullet: o.bulletLabel ?? o.bulletDesign?.name,
  powder: o.powderLabel,
  powderName: o.powder?.name ?? o.powderLabel,
  charge: o.charge,
})

/** The bullet the defaults read: the record with the diameter the run reads. */
const bulletSource = (bullet: Bullet | undefined, diameter: number | undefined, names: ManufacturerNames) =>
  bullet && diameter !== undefined ? { name: productLabel(bullet, names), diameter } : undefined

/** The seating a session snapshot keeps, its length as stored. */
const storedSeating = (seating: Seating) =>
  seating && { by: seating.by, value: storedOf('length', seating.value).value }

/** Whether Tune waits for the records of the load being opened (`tuneHeld`). */
const tuneHeldOf = (asked: Asked, cartridge: Chosen, groove: Chosen, failed: string | undefined) =>
  tuneHeld({ ...asked, detail: tuneDetail(cartridge?.id, groove?.id, failed) })

/** The status line: the run's state, with the result line once there is an outcome. */
const statusLineOf = (
  status: Status,
  outcome: Outcome | undefined,
  system: UnitSystem,
  t: Translator['t'],
  i18n: I18n,
) => statusText(status, outcome && resultLineOf(outcome, system, t), t, i18n)

/** The note on the bullet: a record a cartridge change cleared, a bullet that does not fit the cartridge, else one below the firearm's groove. */
function bulletNoteOf(
  cleared: ClearedBullet | undefined,
  diameter: number | undefined,
  gun: { grooveDiameter?: number | undefined } | undefined,
  o: {
    system: UnitSystem
    siLength: (si: number | undefined) => string | undefined
    t: Translator['t']
    cartridge: CartridgeChoice | undefined
  },
) {
  const { system, t, cartridge } = o
  const fit = fitOf(cartridge)
  const mm = diameter === undefined ? undefined : fromSi('length', diameter)
  // a diameter typed since the record was cleared gets its own fit check
  const kept = cleared && (mm === undefined || mm === cleared.diameter) ? cleared : undefined
  // read at render, not when a record arrives: a handoff's records come in any order
  if (!kept && cartridge && fit && mm !== undefined && !bulletFits(mm, fit))
    return t(
      'The bullet diameter {diameter} does not fit {cartridge} (over {above}, up to G1 {g1}). Check the bullet or the cartridge before you run.',
      {
        diameter: mmLength(system, mm),
        cartridge: cartridge.name,
        above: mmLength(system, bulletWindow(fit).above),
        g1: mmLength(system, fit.g1),
      },
    )
  if (!kept) return undersizeNote(diameter, gun?.grooveDiameter, o.siLength, t)
  return t(
    'Bullet record {record} cleared: its diameter {diameter} does not fit {cartridge} (over {above}, up to G1 {g1}); the bullet mass stays as typed.',
    {
      record: kept.record,
      diameter: mmLength(system, kept.diameter),
      cartridge: kept.cartridge,
      above: mmLength(system, kept.above),
      g1: mmLength(system, kept.g1),
    },
  )
}

/** True once a run has taken 150 ms: a shorter run shows no loader. */
function useLateRun(pending: boolean) {
  const [late] = useDebouncedValue(pending, 150)
  return pending && late
}

/** The load workbench's state and actions: inputs, records, seating, ladder, run and result. */
export function useWorkbenchState() {
  const { choice, system } = useUnits()
  const { t } = useTranslation()
  const { i18n } = useLingui()
  // a record fetched on mount arrives after the stored units apply: its fill reads the current ones
  const unitsNow = useRef(system)
  unitsNow.current = system
  // one rule for the page's life, reading the units through the ref: a new rule rebuilds the validators, whose closures kept every earlier render's result alive
  const validate = useCallback(
    (values: Fields) =>
      Object.fromEntries(
        interiorFields.map((s) => [
          s.key,
          // stored English: a field shows the message again in the language and units shown
          fieldError(s, values[s.key], unitsNow.current, linguiOf('en')) ??
            burnFormError(siValues(values), s.key, english.t) ??
            null,
        ]),
      ),
    [],
  )
  const form = useForm<Fields>({
    mode: 'controlled',
    initialValues: exampleFields(interiorFields, parseDefaults(null), system),
    validateInputOnBlur: true,
    validate,
  })
  /** The refusals a run set on fields, by field: the form holds their codes, the fields word them at render. */
  const [refusals, setRefusals] = useState<Readonly<Record<string, ValueError>>>({})
  /** Shows a run's refusal at its field; worded where it shows, so the words that load later reach it. */
  function refuse(err: ValueError) {
    setRefusals((r) => ({ ...r, [err.field]: err }))
    form.setFieldError(err.field, err.message)
  }
  const [cartridge, setCartridgeRecord] = useState<CartridgeChoice | undefined>(undefined)
  /** It fills what its resolved values give: no limits, class or capacity record of its base. */
  const [cartridgeDesign, setCartridgeDesign] = useState<UserCartridgeView>()
  /** The opened load names no cartridge: the File menu asks for one until it is chosen. */
  const [openedBare, setOpenedBare] = useState(false)
  /** The opened load holds a start pressure saved before `analysis.fromDefault`: kept without it until typed or followed, so opening leaves the file unchanged. */
  const [openedUnmarked, setOpenedUnmarked] = useState(false)
  /** A catalogue cartridge replaces the design. */
  const setCartridge = (c: CartridgeChoice | undefined) => {
    setCartridgeRecord(c)
    if (c) setCartridgeDesign(undefined)
  }
  const [bullet, setBullet] = useState<Bullet | undefined>(undefined)
  const [powder, setPowder] = useState<Powder | undefined>(undefined)
  /** The user powder design whose values the fields took; the powder record is then none. */
  const [powderDesign, setPowderDesign] = useState<PowderDesign>()
  const chosenPowder = chosenPowderOf(powder, powderDesign)
  const names = useManufacturerNames()
  /** The chosen records as "<manufacturer name> <product name>". */
  const bulletLabel = labelOf(bullet, names)
  const powderLabel = powderLabelOf(powder, powderDesign, names)
  /** SI values of the powder record's model parameters, the reference of the field marks. */
  const [origin, setOrigin] = useState<Record<string, number> | undefined>(undefined)
  const originNow = useRef(origin)
  originNow.current = origin
  /** The chosen cartridge's record: its groove diameter and the values the figure draws. */
  const [groove, setGroove] = useState<Groove | undefined>(undefined)
  /** The cartridge id whose record request failed (offline, not found): the tuning link stops waiting for it. */
  const [grooveFailed, setGrooveFailed] = useState<string | undefined>(undefined)
  const { grooveM: recordGrooveM, qM, landM, recordTable } = grooveValues(cartridge, groove)
  const [allDiameters, setAllDiameters] = useState(false)
  /** The browser's bullet designs that have a mass, resolved against the catalogue. */
  const [designs, setDesigns] = useState<UserBulletView[]>([])
  /** The browser's cartridge designs that draw a case and chamber. */
  const [cartridgeDesigns, setCartridgeDesigns] = useState<UserCartridgeView[]>([])
  /** The browser's powder designs that build a valid powder. */
  const [powderDesignList, setPowderDesignList] = useState<PowderDesign[]>([])
  /** The firearm library of this browser, for the Gun and barrel picker. */
  const [firearms, setFirearms] = useState<FirearmRecord[]>([])
  /** The library was read once: before that, an empty list says nothing about a firearm. */
  const [firearmsRead, setFirearmsRead] = useState(false)
  const [firearm, setFirearm] = useState<string>()
  /** An opened load's gun weight comes from its firearm, which is not read yet. */
  const gunPending = useRef(false)
  /** An opened load's start pressure, while its records arrive; `marked`: the load saved it as a default, `undefined` for a load saved before the mark. */
  const openedStart = useRef<{ held: boolean; marked: boolean | undefined }>(undefined)
  /** The line that says an opened load's start pressure moved; the first run's status keeps it. */
  const startMoved = useRef<{ say: LinguiSay; si: number }>(undefined)
  /** Counts the opened loads: the same firearm chosen again is no change of `firearm`. */
  const [opens, setOpens] = useState(0)
  const powderTab = usePowderTab()
  /** The name the user typed; undefined: the generated name follows the load. */
  const [customName, setCustomName] = useState<string>()
  const [figureView, setFigureView] = useState<FigureView>('cartridge')
  const firearmList = firearms.map((r) => ({
    id: r.id,
    name: r.name,
    data: gunValues((r as FirearmRecord).data),
  }))
  const firearmGone = firearmMissing(firearmsRead, firearm, firearmList)
  /** The chosen firearm's values: its measured bore and groove diameter, freebore and the others. */
  const gunData = firearmList.find((f) => f.id === firearm)?.data
  /** The chosen firearm's active sight, for the Trajectory tab. */
  const sight = sightOptions(firearms.filter((r) => r.id === firearm))[0]?.fill
  /** By name: the cards register their slots, the figure fills them. */
  const [seatingSlots, setSeatingSlots] = useState<Partial<Record<SeatingSlotName, HTMLElement>>>({})
  /** One ref per slot for the page's life, so a render does not detach and attach it again. */
  const slotRefs = useMemo(
    () =>
      Object.fromEntries(
        seatingSlotNames.map((name) => [
          name,
          (node: HTMLElement | null) =>
            setSeatingSlots((s) => (s[name] === (node ?? undefined) ? s : { ...s, [name]: node ?? undefined })),
        ]),
      ) as Record<SeatingSlotName, (node: HTMLElement | null) => void>,
    [],
  )
  /** The result tab that holds the cartridge figure in a low window, while it is shown. */
  const [figureTab, setFigureTab] = useState<HTMLElement | null>(null)
  /** The user bullet design that filled the bullet mass; an edit of the mass leaves it. */
  const [bulletDesign, setBulletDesign] = useState<{
    id: string
    name: string
    /** The design resolved against its base: the values the Bullet card shows and the run reads. */
    record?: Partial<Bullet> | undefined
    /** The design as stored and its base: the run's class of its bullet length. */
    data: UserBulletView['data']
    base: UserBulletView['resolved']['base']
  }>()
  /** The full form without a cartridge, chosen on the start card. */
  const [byHand, setByHand] = useState(false)
  /** The browser's bullet designs, read on load and again on focus. */
  const readDesigns = () =>
    storedRecords()
      .then(async ({ records }) => {
        // the firearms read the records only: set before the waits, so a tuning handoff that follows the opened load's firearm finds it
        setFirearms(records.filter((r): r is (typeof firearms)[number] => r.kind === 'firearm'))
        setFirearmsRead(true)
        const [bullets, cartridges] = await Promise.all([userBullets(records), userCartridges(records)])
        // a design without a mass has nothing to fill
        setDesigns(bullets.filter((d) => d.si.mass !== undefined))
        setCartridgeDesigns(
          cartridges.filter((d) => workbenchDesign(d.data, d.resolved, d.name, unitsNow.current) !== undefined),
        )
        setPowderDesignList(powderDesigns(records))
        setCases(ownCases(records))
      })
      .catch(() => {})
  useEffect(() => {
    void readDesigns()
  }, [])
  // the weight of the opened load's firearm, once the library has been read
  useEffect(() => {
    if (!gunPending.current) return
    const f = firearmList.find((r) => r.id === firearm)
    if (!f) return
    gunPending.current = false
    const mass = f.data.firearmMass
    if (mass === undefined) return
    gunFromFirearm.current = true
    setGunFields({
      firearmMass: { text: fixedFieldText('firearmMass', unitsNow.current, mass), si: mass },
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on a new library or firearm only
  }, [firearm, firearms, opens])
  /** A bullet design of this browser in place of a record; `fill` writes its mass into the Bullet mass field. */
  function takeBulletDesign(
    d: Pick<UserBulletView, 'id' | 'name' | 'si' | 'resolved' | 'data'>,
    fill = true,
    keepTyped = false,
  ) {
    picking.current.bullets?.abort()
    got('bullet')
    setBulletDesign({
      id: d.id,
      name: d.name,
      record: d.resolved.record,
      data: d.data,
      base: d.resolved.base,
    })
    setBullet(undefined)
    setBulletNote(undefined)
    if (!fill) return
    if (!keepTyped) setTypedBullet({})
    markChanged()
    const mass = d.si.mass
    if (mass !== undefined) form.setFieldValue('bulletMass', { text: fixedFieldText('mass', system, mass), si: mass })
  }
  function chooseDesign(id: string) {
    const d = designs.find((r) => r.id === id)
    if (d) takeBulletDesign(d)
    else setBulletDesign(undefined)
  }
  /** A cartridge design of this browser in place of a record; an opened file's is no change. */
  function takeCartridgeDesign(d: UserCartridgeView, fill = true) {
    picking.current.cartridges?.abort()
    got('cartridge')
    if (fill) markChanged()
    setCartridgeRecord(undefined)
    setCartridgeDesign(d)
    setBulletNote(undefined)
    // an opened file keeps the seating it holds
    if (!fill) return
    setPreviewInitial(undefined)
    setSeated({})
    setSeatingStart(undefined)
  }
  function chooseCartridgeDesign(id: string) {
    const d = cartridgeDesigns.find((r) => r.id === id)
    if (d) takeCartridgeDesign(d)
  }
  /** A firearm of the library: its twist fills the twist, its barrel length the seating's. */
  function chooseFirearm(id: string | null) {
    const f = firearmList.find((r) => r.id === id)
    setFirearm(f?.id)
    setPreviewInitial(withoutBarrel)
    if (!f) {
      // cleared: the weight the firearm gave goes with it
      if (gunFromFirearm.current) {
        gunFromFirearm.current = false
        setGunFields({ firearmMass: emptyStep })
      }
      return
    }
    markChanged()
    const twist = f.data.twist
    if (twist !== undefined) form.setFieldValue('twist', { text: fixedFieldText('twist', system, twist), si: twist })
    const mass = f.data.firearmMass
    if (mass !== undefined) {
      gunFromFirearm.current = true
      setGunFields({
        firearmMass: { text: fixedFieldText('firearmMass', system, mass), si: mass },
      })
    } else if (gunFromFirearm.current) {
      // the weight of the firearm before: no other gun's weight under this firearm's recoil
      gunFromFirearm.current = false
      setGunFields({ firearmMass: emptyStep })
    }
  }
  /** The Bullet record a cartridge change cleared, with the values its note names, mm. */
  const [clearedBullet, setBulletNote] = useState<ClearedBullet>()
  const [pending, setPending] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | undefined>(undefined)
  /** The run "what changed" compares with: the load's first result until the user keeps another. */
  const [baseline, setBaseline] = useState<Extract<Outcome, { kind: 'ok' }>>()
  /** Inputs changed after the shown outcome was computed. */
  const [changed, setChanged] = useState(false)
  /** Counts the edits of the inputs: a print waiting for the barrel length study is tied to one. */
  const [edits, setEdits] = useState(0)
  const [status, setStatus] = useState<Status>('')
  // remounts the cartridge search so it drops an earlier query when a preset chooses the cartridge
  const [searchKey, setSearchKey] = useState(0)
  const [previewInitial, setPreviewInitial] = useState<PreviewInitial>()
  /** The user typed or emptied the barrel length since the preview last reported. */
  const barrelEdited = useRef(false)
  /** SI values the preview wrote into the fields. */
  const [previewed, setPreviewedState] = useState<Previewed>({})
  // the run reads the seating at once, as `seatedNow` (#938): a run pressed while a seating arrives plans the seating ladder from it, not from the render before
  const previewedNow = useRef(previewed)
  const setPreviewed = useCallback((next: Previewed | ((p: Previewed) => Previewed)) => {
    previewedNow.current = typeof next === 'function' ? next(previewedNow.current) : next
    setPreviewedState(previewedNow.current)
  }, [])
  /** The seated bullet's values, SI, none while no bullet is seated: an emptied field takes them again. */
  const [seated, setSeatedState] = useState<Seated>({})
  // the seating reports run in transitions and `seated` lags them, so an effect that must not write over a seated volume reads this mirror, current at once
  const seatedNow = useRef(seated)
  const setSeated = useCallback((values: Seated) => {
    seatedNow.current = values
    setSeatedState(values)
  }, [])
  /** The seating the preview first reported: a file or link keeps a seating that differs. */
  const [seatingStart, setSeatingStart] = useState<Seating>()
  const [tab, setTab] = useState<ResultTab>('results')
  /** Counts the File menu's store writes: the Groups tab reads the new id and its sheet again. */
  const [storedTick, setStoredTick] = useState(0)
  // tabs that compute or load code mount when first opened and stay; print mounts them all
  const [seen, setSeen] = useState<ReadonlySet<ResultTab>>(() => new Set(['results']))
  const [printing, setPrinting] = useState(false)
  const printMedia = useMediaQuery('print')
  // every tab renders for the print snapshot
  usePrintEvents(
    () => flushSync(() => setPrinting(true)),
    () => setPrinting(false),
  )
  // stable while nothing it reads changes, so the memoized result side keeps it
  const opened = useCallback((v: ResultTab) => printing || printMedia || seen.has(v), [printing, printMedia, seen])
  /** The report's copy of the chart: taken after each draw, also in a hidden tab; a new run or step clears it. */
  const reportCopy = useRef<Element[] | undefined>(undefined)
  const reportChart = useRef<HTMLDivElement | null>(null)
  const showChart = useCallback((copy: Element[] | undefined) => {
    reportCopy.current = copy
    reportChart.current?.replaceChildren(...(copy ?? []))
  }, [])
  // the report mounts after the chart may have drawn: its slot takes the last copy
  const chartSlot = useCallback((slot: HTMLDivElement | null) => {
    reportChart.current = slot
    if (slot && reportCopy.current) slot.replaceChildren(...reportCopy.current)
  }, [])
  const [notes, setNotes] = useState('')
  /** Stored as they change; the load keeps their references (`sessionRefs`, in order, also those the store did not answer), links do not carry them. */
  const [chronoSessions, setSessionsState] = useState<SessionRecord[]>([])
  const [sessionRefs, setSessionRefs] = useState<string[]>([])
  /** The lots of the load and what it was at each session (`Load.snapshots`). */
  const [lots, setLots] = useState<Lots>(noLots)
  const [snapshots, setSnapshots] = useState<SessionSnapshot[]>([])
  /** What was measured at the range per ladder step (`Load.ladderRecords`), kept as opened. */
  const [ladderRecords, setLadderRecords] = useState<LadderRecord[]>([])
  /** The step records the store held when the load was opened or last saved: what another tab's change is told from; undefined when unknown, as for a restored draft. */
  const openedLadder = useRef<readonly LadderRecord[] | undefined>([])
  /** The snapshots of the last committed render, the stored ones or the load as it is: what Save writes. */
  const snapshotsNow = useRef<SessionSnapshot[]>([])
  const sessionsNow = useRef<SessionRecord[]>([])
  /** The session references the load was opened or last saved with: what another tab's additions are told from. */
  const openedRefs = useRef<string[]>([])
  const sessionsOpened = useRef(0)
  const manufacturers = useManufacturers()
  const { ensure: ensureManufacturer, newId: freshId } = manufacturers
  const manufacturerRef = useCallback(
    (typed: string) => ensureManufacturer(typed, freshId()),
    [ensureManufacturer, freshId],
  )
  /** Replaces the sessions; the records that changed are stored, a removed one stays in the store. */
  const setChronoSessions = useCallback((update: SetStateAction<SessionRecord[]>) => {
    const before = sessionsNow.current
    const next = typeof update === 'function' ? update(before) : update
    sessionsNow.current = next
    setSessionsState(next)
    const had = new Set(before.map((r) => r.id))
    const has = new Set(next.map((r) => r.id))
    const added = next.filter((r) => !had.has(r.id)).map((r) => sessionRef(r.id))
    const removed = new Set(before.filter((r) => !has.has(r.id)).map((r) => sessionRef(r.id)))
    setSessionRefs((refs) => [...refs.filter((r) => !removed.has(r)), ...added])
    const changed = next.filter((r) => !before.includes(r))
    if (changed.length > 0) {
      const saved = new Date().toISOString()
      // a store that refuses leaves the reference to be reported as missing on the next open
      putRecords(changed.map((r) => ({ ...r, saved }))).catch(() => {})
    }
  }, [])
  /** The defaults the current load started from, and the fields still holding them. */
  const [defaults, setDefaults] = useState<WorkbenchDefaults>(() => parseDefaults(null))
  const [defaulted, setDefaulted] = useState<ReadonlySet<string>>(() => new Set(defaultKeys))
  /** Counts the resets of the barrel length, which the figure holds. */
  const [barrelResets, setBarrelResets] = useState(0)
  /** All of them in a new load, none in an opened file; the value the default wrote last tells it from a typed one. */
  const [followed, setFollowed] = useState<ReadonlySet<FollowKey>>(() => new Set(followKeys))
  const written = useRef<Partial<Record<FollowKey, number>>>({})
  /** The fields typed since the load opened: a typed start pressure equal to a default is not listed as assumed. */
  const [typed, setTyped] = useState<ReadonlySet<string>>(() => new Set())
  const markTyped = (key: string) => setTyped((s) => (s.has(key) ? s : new Set([...s, key])))
  const untype = (keys: Iterable<string>) => {
    const drop = new Set(keys)
    setTyped((s) => new Set([...s].filter((k) => !drop.has(k))))
  }
  /** Charge ladder inputs; share links and load files carry them. */
  const [ladderSteps, setLadderSteps] = useState(1)
  /** The steps field's text while it is edited: an emptied field stays empty until blur. */
  const [stepsDraft, setStepsDraft] = useState<string | number>()
  const [ladder, setLadder] = useState<Fields>({ ladderStep: emptyStep })
  /** What the ladder varies, the seating ladder's step size and the seating the preview reports. */
  const [ladderKind, setLadderKind] = useState<RunnableLadderKind>('charge')
  const [seatStep, setSeatStep] = useState<Fields>({ seatStep: emptyStep })
  /** The temperature ladder's step size, a difference of temperatures. */
  const [tempStep, setTempStep] = useState<Fields>({ tempStep: emptyStep })
  const [seatAt, setSeatAt] = useState<SeatingLengths>()
  /** The measured case capacity typed in the Cartridge card, kept for the cartridge it was typed for. */
  const [measured, setMeasured] = useState<Fields>({ measuredWaterCapacity: emptyStep })
  const [measuredFor, setMeasuredFor] = useState<string>()
  /** The catalogue capacity record the user chose under the Cartridge card's More, kept for the cartridge it belongs to. */
  const [capacityChoice, setCapacityChoice] = useState<{ cartridge: string; id: string }>()
  /** The catalogue case record the user chose under the Cartridge card's More, kept for the cartridge it belongs to. */
  const [caseChoice, setCaseChoice] = useState<{ cartridge: string; id: string }>()
  /** The id of the catalogue primer the user chose under the Cartridge card's More. */
  const [primerChoice, setPrimerChoice] = useState<string>()
  /** The user's cases of this browser, and the group of them the user chose for the cartridge it belongs to. */
  const [cases, setCases] = useState<OwnCase[]>([])
  const [ownCaseChoice, setOwnCaseChoice] = useState<{ cartridge: string; id: string }>()
  /** The user capacity reference of the load being opened: a slower read than a newer open leaves alone. */
  const openingCapacity = useRef<string>(undefined)
  /** Whether the measured capacity field holds the value a chosen group of cases named, not a typed or loaded one. */
  const measuredFromGroup = useRef(false)
  // a capacity from a link or a shared record is someone else's measurement
  const measuredShared = useRef(false)
  /** By key; an entry stays while its field is edited (also empty), a field without one shows the record's value. */
  const [typedBulletFields, setTypedBullet] = useState<Fields>({})
  /** The card whose changed values a record pick replaced, and how many: its one-line note. */
  const [replaced, setReplaced] = useState<{ panel: InputPanel; count: number }>()
  /** The Gun and barrel card's gun weight (free recoil only); the load's typed values and links carry it. */
  const [gunFields, setGunFields] = useState<Fields>({ firearmMass: emptyStep })
  const gunWeight = gunFields.firearmMass
  /** The weight came from a firearm of the library, not from the keyboard, a link or a file. */
  const gunFromFirearm = useRef(false)
  const setGunWeight = (v: FieldValue) => {
    gunFromFirearm.current = false
    setGunFields({ firearmMass: v })
  }
  /** A weight of 0 or less is no weight: the field shows its error, the run, files and links skip it. */
  const gunWeightUsed = usableWeight(gunWeight)
  const [ladderError, setLadderError] = useState<string | undefined>()
  const [direction, setDirection] = useState<LadderDirection>('up')
  const [chartView, setChartView] = useState<ChartView>({ x: 'travel', quantity: 'velocity' })
  const framed = useMediaQuery('screen and (width >= 62em)')
  const running = useRef<AbortController | null>(null)
  // the sampled band request of the shown result: an edit leaves it running, a new run ends it
  const bandRequest = useRef<AbortController | null>(null)
  const coldRequest = useRef<AbortController | null>(null)
  /** Bullet and powder record requests; only the latest of each kind may set its record. */
  const picking = useRef<Partial<Record<'cartridges' | 'bullets' | 'powders', AbortController>>>({})
  const runs = useRef(0)
  /** Warnings of the last result, so only a new set is announced. */
  const lastWarnings = useRef('')
  const inputs = useRef<HTMLFormElement>(null)
  const workspace = useRef<WorkspaceHandle>(null)
  // setValues clears the errors; a unit switch keeps those of the update queue so far (a link's errors set in the same flush are not in this render's `form.errors` yet)
  useFieldUnits(
    interiorFields,
    system,
    (update) => {
      let errors = {}
      form.setErrors((current) => (errors = current))
      form.setValues((fields) => withSeatedText(update(fields)))
      form.setErrors(() => errors)
    },
    fixedFieldText,
  )
  useFieldUnits([ladderSpec], system, (update) => setLadder((f) => update(f)), fixedFieldText)
  useFieldUnits([seatingStepSpec], system, (update) => setSeatStep((f) => update(f)), fixedFieldText)
  useFieldUnits([temperatureStepSpec], system, (update) => setTempStep((f) => update(f)), fixedFieldText)
  useFieldUnits([measuredWaterCapacitySpec], system, (update) => setMeasured((f) => update(f)), fixedFieldText)
  useFieldUnits(bulletFields, system, (update) => setTypedBullet((f) => update(f)), fixedFieldText)
  useFieldUnits([firearmMassSpec], system, (update) => setGunFields((f) => update(f)), fixedFieldText)
  const fields = form.values
  /** The powder record without burn values cannot run while its model fields are not all typed; its name, else undefined. */
  const burnless = burnlessOf(powder, powderDesign, fields, powderLabel)
  const { grooveM, qUsed } = boreOf(gunData, { recordGrooveM, qM, landM }, fields.boreDiameter?.si)

  /** No edit, so a load nothing was changed in, with no record yet, stays unchanged for the File menu. */
  function keepClean(complete: boolean | undefined, write: () => void) {
    const menu = fileMenu.current
    const clean = complete && menu && menu.id() === undefined && !menu.snapshot().unsaved
    write()
    if (clean) menu.restore({ ...menu.snapshot(), initial: undefined, unsaved: false })
  }

  /** An input changed: a running request stops, a shown result is marked. */
  function markChanged() {
    if (running.current && !running.current.signal.aborted) {
      running.current.abort()
      setStatus('')
    }
    setChanged(true)
    setEdits((n) => n + 1)
  }

  /** The user typed or emptied the barrel length: the opened load's no longer stands. */
  function editBarrel() {
    barrelEdited.current = true
    setPreviewInitial(withoutBarrel)
  }

  /** Volume and travel follow while empty or still holding its last value (or already its new one, as an opened load's); a typed value stays. */
  function follow(values: Seated) {
    const before = seatedNow.current
    setSeated(values)
    // the first seating reported is the start, also without volume or travel; the preview reseating itself (a new bullet shape or range) starts again there
    const reported = seatingOf(values)
    if (reported) setSeatingStart((s) => (values.atStart ? reported : (s ?? reported)))
    // a barrel length the user typed or emptied that moves the followed start pressure changes the result, seated or not
    if (barrelEdited.current && followed.has('startPressure')) {
      const start = withStartPressure(baseSuggestions, {
        barrel: values.barrelField,
        barrelTyped: values.barrelTyped,
        construction: bulletRecord?.construction,
        current: defaults.startPressure,
        system,
        t,
      }).startPressure?.si
      if (start !== suggestions.startPressure?.si) markChanged()
    }
    barrelEdited.current = false
    // no bullet seated for now (a record loading): what follows the seating keeps following it
    if (values.overallLength === undefined) return
    const now = form.getValues()
    const { next, following } = followPlan(values, now, {
      followed,
      written: written.current,
      previewed,
      field: seatedField,
    })
    // the cylinder sets the run's gap leak: a change of it alone changes the result; a reset seating ({}) or a new one is no edit
    const cylinderMoved = before.overallLength !== undefined && !sameCylinder(before.cylinder, values.cylinder)
    if (Object.keys(next).length > 0 || cylinderMoved) markChanged()
    // a value that already was the seated one (an opened load's) takes the seating's text: same SI value
    const seatedText = withSeatedText(now, following)
    const update = seatedUpdate(next, seatedText, now)
    // setValues clears every field's error: only when a field changes
    if (Object.keys(update).length > 0) keepClean(isStartSeating(values, suggestions), () => form.setValues(update))
    setPreviewed(following)
  }

  // the display decimals, travel in the workbench decimals, so a seated value fits its field; the SI value stays exact
  const seatedField = (k: PreviewKey, v: number): FieldValue => ({
    text: k === 'volume' ? formatQuantity('capacity', system, v) : lengthText('travel', system, v),
    si: v,
  })

  /** `fields` with volume and travel that follow the seated bullet in the seating's text. */
  const withSeatedText = <F extends Partial<Record<PreviewKey, FieldValue | undefined>>>(
    fields: F,
    seatedValues = previewed,
  ): F => {
    const next = { ...fields }
    for (const k of previewKeys) {
      const si = fields[k]?.si
      if (si !== undefined && si === seatedValues[k]) next[k] = seatedField(k, si) as F[PreviewKey]
    }
    return next
  }

  /** A typed volume or travel takes the seated bullet's value again and follows it from then on. */
  function takeSeated(k: PreviewKey) {
    const v = seated[k]
    if (v === undefined) return
    markChanged()
    form.setFieldValue(k, seatedField(k, v))
    form.clearFieldError(k)
    setPreviewed((p) => ({ ...p, [k]: v }))
  }

  /** Fetches the cold-side interval of a default sensitivity for step `step` of `ok`; aborts the one before. */
  const requestColdPeak = useCallback((ok: Extract<Outcome, { kind: 'ok' }>, step: number) => {
    coldRequest.current?.abort()
    const d = ok.sensitivityDefault
    const s = ok.steps[step]
    if (!d || !s) return
    const controller = new AbortController()
    coldRequest.current = controller
    const body = { model: 'm3' as const, load: stepLoad(ok.load, s), cartridge: ok.cartridge }
    void fetchColdPeak(body, d.coldInterval, controller.signal).then((coldPeak) => {
      if (coldPeak && !controller.signal.aborted) setOutcome((o) => withColdPeak(o, ok.id, step, coldPeak))
    })
  }, [])

  /** Shows ladder step `i` in the readouts, warnings and chart; a step without a result is skipped. */
  const select = useCallback(
    (i: number) => {
      if (outcome?.kind === 'ok' && outcome.steps[i]?.body) {
        showChart(undefined)
        const shown = { ...atStep(outcome, i), announce: false }
        setOutcome(shown)
        requestColdPeak(shown, i)
        setStatus({ prefix: '' })
      }
    },
    [outcome, showChart, requestColdPeak],
  )

  /** A new request for a record kind; aborts the one before. */
  function pick(kind: 'cartridges' | 'bullets' | 'powders') {
    picking.current[kind]?.abort()
    const controller = new AbortController()
    picking.current[kind] = controller
    return controller.signal
  }

  /** Kept in the load, so a Save never drops an id only because its record could not be fetched. */
  const [asked, setAsked] = useState<Asked>({})
  const want = (k: Kind, id: string) => setAsked((a) => ({ ...a, [k]: { id } }))
  const got = (k: Kind) =>
    setAsked((a) => {
      const { [k]: _, ...rest } = a
      return rest
    })
  const lost = (k: Kind, id: string) => setAsked((a) => (a[k]?.id === id ? { ...a, [k]: { id, failed: true } } : a))
  /** The record ids of the link the schema refuses, left out of the load (`droppedIds`). */
  const [dropped, setDropped] = useState<string[]>([])
  /** The primer and case records an opened load names that the catalogue no longer holds: the generic ones of the cartridge stand in. */
  const [standIns, setStandIns] = useState<string[]>([])
  /** What a link carried of its bullet and powder records, with their ids. */
  const [linked, setLinked] = useState<{
    bullet?: LinkedBullet | undefined
    powder?: LinkedPowder | undefined
  }>({})
  // the link's values while its record is asked for, loading or missing
  const linkedBullet = pendingLink(bullet, asked.bullet?.id, linked.bullet)
  const linkedPowder = pendingLink(powder, asked.powder?.id, linked.powder)
  /** The record or design the card shows, the values a run reads (SI, one source for every reader) and the record with them in place. */
  const {
    record: bulletRecord,
    values: bulletValues,
    baseType: bulletBaseType,
    baseChanged,
    savedBaseType,
    now: bulletNow,
    given: bulletGiven,
  } = useBulletValues(bullet, bulletDesign, bulletDesign !== undefined, fields.bulletMass?.si, typedBulletFields)
  const bulletLength = bulletLengthOf(bulletValues, linkedBullet)
  const lengthNeeded = lengthNeededKey(bulletRecord, bulletLength)
  /** A run was refused for the missing bullet length: its field shows the message until the length is there. */
  const [lengthAsked, setLengthAsked] = useState(false)
  const cartridgeNeededFor = (p: Powder | undefined) =>
    cartridgeNeededKey({
      chosen: cartridgeDesign ? 'design' : cartridge ? 'record' : undefined,
      noCapacity: seated.noCapacity === true,
      volume: fields.volume?.si,
      resistanceLaw: p?.interior?.resistance !== undefined,
    })
  const cartridgeNeeded = cartridgeNeededFor(chosenPowder)
  /** A run was refused for the missing case capacity: the capacity entry shows the message until there is one. */
  const [capacityAsked, setCapacityAsked] = useState(false)

  function reset() {
    setCustomName(undefined)
    startMoved.current = undefined
    powderTab.open(undefined)
    setAsked({})
    setDropped([])
    setStandIns([])
    setLinked({})
    setByHand(false)
    running.current?.abort()
    bandRequest.current?.abort()
    picking.current.cartridges?.abort()
    picking.current.bullets?.abort()
    picking.current.powders?.abort()
    form.reset()
    setFirearm(undefined)
    const d = readDefaults()
    setDefaults(d)
    setDefaulted(new Set(defaultKeys))
    setFollowed(new Set(followKeys))
    setTyped(new Set())
    written.current = {}
    form.setValues(exampleFields(interiorFields, d, system, fixedFieldText))
    setCartridgeRecord(undefined)
    setCartridgeDesign(undefined)
    setBullet(undefined)
    setBulletDesign(undefined)
    setTypedBullet({})
    spec.setTyped({})
    setBulletNote(undefined)
    setAllDiameters(false)
    setPowder(undefined)
    setPowderDesign(undefined)
    setOrigin(undefined)
    setReplaced(undefined)
    setOutcome(undefined)
    setBaseline(undefined)
    // a tab's result still waiting for its records belongs to the load before this one
    restoring.current = undefined
    showChart(undefined)
    setChanged(false)
    setStatus('')
    setPreviewInitial(undefined)
    setSeated({})
    setSeatingStart(undefined)
    setPreviewed({})
    setMeasured({ measuredWaterCapacity: emptyStep })
    setMeasuredFor(undefined)
    setCapacityChoice(undefined)
    setCaseChoice(undefined)
    setPrimerChoice(undefined)
    setOwnCaseChoice(undefined)
    setOpenedBare(false)
    openingCapacity.current = undefined
    measuredFromGroup.current = false
    measuredShared.current = false
    setGunFields({ firearmMass: emptyStep })
    gunFromFirearm.current = false
    gunPending.current = false
    openedStart.current = undefined
    barrelEdited.current = false
    setOpenedUnmarked(false)
    setSearchKey((k) => k + 1)
    setLadderSteps(1)
    setStepsDraft(undefined)
    setLadder({ ladderStep: emptyStep })
    setLadderKind('charge')
    setSeatStep({ seatStep: emptyStep })
    setTempStep({ tempStep: emptyStep })
    setLadderError(undefined)
    setDirection('up')
    sessionsOpened.current++
    sessionsNow.current = []
    setSessionsState([])
    setSessionRefs([])
    openedRefs.current = []
    setLots(noLots)
    setSnapshots([])
    setLadderRecords([])
    openedLadder.current = []
    lastWarnings.current = ''
  }

  const fileMenu = useRef<FileMenuHandle>(null)
  const trajectory = useRef<TrajectoryHandle>(null)
  /** Runs `f`, which starts a new load, once the File menu has started a new record. */
  const asNewLoad = (f: () => unknown) => () => {
    if (!fileMenu.current) return f()
    fileMenu.current.startNew(undefined, f)
  }

  function chooseCartridge(c: CartridgeChoice) {
    // a cartridge still loading for a link or file is not the load's any more
    picking.current.cartridges?.abort()
    got('cartridge')
    markChanged()
    setCartridge(c)
    setBulletNote(undefined)
    const fit = fitOf(c)
    const diameter = diameterMm(bulletValues)
    if (bullet && fit && diameter !== undefined && !bulletFits(diameter, fit)) {
      setBullet(undefined)
      // the typed values belong to the record that goes
      setTypedBullet({})
      setBulletNote({
        record: productLabel(bullet, names),
        cartridge: c.name,
        diameter,
        above: bulletWindow(fit).above,
        g1: fit.g1,
      })
    }
    // the earlier cartridge's seating is gone and the fields that followed it take the new one's; the same cartridge keeps its preview, its seating and its start
    if (c.id !== cartridge?.id) {
      setPreviewInitial(undefined)
      setSeated({})
      setSeatingStart(undefined)
      // no seating may come (a dropped bullet, a record still loading): the earlier case's volume must not run
      const { next, following } = cartridgeSwitchPlan(form.getValues(), previewedNow.current)
      if (next.volume) form.setFieldValue('volume', next.volume)
      setPreviewed(following)
    }
  }

  /** Loads a cartridge record as the load's cartridge (a cartridge record page's link). */
  function loadCartridge(id: string) {
    const signal = pick('cartridges')
    want('cartridge', id)
    return fetchRecord<CartridgeDetail>('cartridges', id, signal)
      .then((c) => {
        if (signal.aborted) return
        if (!c) return lost('cartridge', id)
        chooseCartridge(cartridgeChoice(c))
      })
      .catch(() => {
        if (!signal.aborted) lost('cartridge', id)
      })
  }

  /** `fill` writes its mass into the Bullet mass field and, unless `keepTyped` (an opened load's own values), ends the diameter, length and BC typed over the earlier record. */
  function chooseBullet(id: string, fill = true, keepTyped = false) {
    const signal = pick('bullets')
    want('bullet', id)
    return fetchRecord<Bullet>('bullets', id, signal)
      .then((b) => {
        if (signal.aborted) return
        if (!b) return lost('bullet', id)
        got('bullet')
        setBullet(b)
        setBulletDesign(undefined)
        setBulletNote(undefined)
        if (!fill) return
        if (!keepTyped) setTypedBullet({})
        markChanged()
        const mass = toSi('mass', b.mass.value)
        form.setFieldValue('bulletMass', {
          text: fixedFieldText('mass', unitsNow.current, mass),
          si: mass,
        })
      })
      .catch(() => {
        if (signal.aborted) return
        lost('bullet', id)
        setStatus({ say: (t) => t(notReached) })
      })
  }

  /** `p` is a powder record or the powder a user design builds (`design`); `fill` writes its model parameters into the fields, except the `keep` ones. */
  function takePowder(p: Powder, design: PowderDesign | undefined, fill: boolean, keep: ReadonlySet<string>) {
    markChanged()
    setPowder(design ? undefined : p)
    setPowderDesign(design)
    const values = recordFill(p)
    const previous = originNow.current
    setOrigin(values)
    if (fill && !values && previous) {
      // a record without model parameters: what the previous one filled and the user did not edit goes back to a new load's state (the cited default, else empty)
      const back = revertRecordFill(form, previous, defaults, unitsNow.current)
      setDefaulted((s) => new Set([...s, ...back]))
      setFollowed((s) => followingStart(s, back.has('startPressure')))
    }
    if (!fill || !values) return
    const filledKeys = fillRecordValues(form, values, keep, unitsNow.current)
    untype(filledKeys)
    setDefaulted((s) => new Set([...s].filter((k) => !filledKeys.has(k))))
    // a start pressure the record or the opened load gives stays; else the field follows its default
    const given = !!p.interior?.startPressure || keep.has('startPressure')
    setFollowed((s) => followingStart(new Set([...s].filter((k) => !filledKeys.has(k))), !given))
  }

  /** A powder design of this browser in place of a record. */
  function takePowderDesign(d: PowderDesign, fill = true, keep: ReadonlySet<string> = new Set()) {
    picking.current.powders?.abort()
    got('powder')
    takePowder(d.powder, d, fill, keep)
  }
  function choosePowderDesign(id: string) {
    const d = powderDesignList.find((r) => r.id === id)
    if (d) takePowderDesign(d)
  }

  /** The powder design `ref` (`user:<id>`) of an opened load; `keep` are the values the load carries. */
  function openPowderDesign(ref: string, keep: ReadonlySet<string>) {
    const signal = pick('powders')
    want('powder', ref)
    const id = parseRef(ref)?.id ?? ''
    return storedRecord(id)
      .then((raw) => {
        const r = userRecord.safeParse(raw)
        const built = r.success && r.data.kind === 'powder' && powderOf(r.data.data, r.data.name, id)
        if (signal.aborted) return
        if (!r.success || r.data.kind !== 'powder' || !built || !('powder' in built)) return lost('powder', ref)
        takePowderDesign({ id, name: r.data.name, powder: built.powder, fit: r.data.data.fit }, true, keep)
      })
      .catch(() => {
        if (!signal.aborted) lost('powder', ref)
      })
  }

  /** `fill` writes its model parameters into the fields, except the `keep` ones (the values an opened load carries). */
  function choosePowder(id: string, fill = true, keep: ReadonlySet<string> = new Set()) {
    const signal = pick('powders')
    want('powder', id)
    return fetchRecord<Powder>('powders', id, signal)
      .then((p) => {
        if (signal.aborted) return
        if (!p) return lost('powder', id)
        got('powder')
        takePowder(p, undefined, fill, keep)
      })
      .catch(() => {
        if (signal.aborted) return
        lost('powder', id)
        setStatus({ say: (t) => t(notReached) })
      })
  }

  const offSeating = typedOverSeating(seated, fields, previewed)
  const seatingBlock = seatingBlockOf(seatAt, offSeating)
  /** `seatingBlock` from the seating and the fields now, not this render's (#938). */
  const seatingBlockNow = () =>
    seatingBlockOf(seatAt, typedOverSeating(seatedNow.current, form.getValues(), previewedNow.current))

  /** The steps of the seating ladder from the seating now, or what stops it, in the shown units. */
  function seatingPlan(shown = system): { steps: SeatingStep[] } | { error: LinguiSay } {
    const start = seatAt && seatedNow.current[seatAt.lengthKind]
    const step = seatStep.seatStep?.si
    if (!seatAt || step === undefined)
      return {
        error:
          seatingBlockNow() ?? ((t, i18n) => t('{label} is empty.', { label: specText(seatingStepSpec.label, i18n) })),
      }
    const show = (m: number) => withUnit('length', shown, m)
    // a typed leak area replaces the cylinder gap's leak in every step, as in the single run
    const seat =
      form.getValues().leakArea?.si === undefined
        ? seatAt
        : { ...seatAt, at: (v: number) => ({ ...seatAt.at(v), cylinderGap: undefined }) }
    return seatingLadder(seat, start, step, ladderSteps, direction, show)
  }

  /** Why a temperature ladder cannot run: the powder has no temperature sensitivity, own or default. */
  const temperatureBlock = temperatureLadderBlockReason(
    powderLabel,
    // the chosen powder: a record, or a design that keeps its grain form
    hasSensitivity(chosenPowder),
  )

  /** The propellant temperatures of the temperature ladder from the Powder temperature field, or what stops it. */
  function temperaturePlan(shown = system): { steps: number[] } | { error: LinguiSay } {
    const step = tempStep.tempStep?.si
    if (step === undefined)
      return {
        error: (t, i18n) => t('{label} is empty.', { label: specText(temperatureStepSpec.label, i18n) }),
      }
    return temperatureLadder(fields.propellantTemperature?.si, step, ladderSteps, direction, (k) =>
      withUnit('temperature', shown, k),
    )
  }

  /** The ladder step size's error in the language of this render; none while the charge runs alone. */
  function stepError(shown = system) {
    return stepWording(shown)?.(t, i18n)
  }

  /** The ladder step size's error, worded where it shows. */
  function stepWording(shown = system): LinguiSay | undefined {
    if (ladderSteps < 2) return
    const [spec, v] = ladderStepField(ladderKind, {
      seat: seatStep,
      temp: tempStep,
      charge: ladder,
    })
    const own = ownStepError(spec, v, shown, i18n)
    if (own || ladderKind === 'charge') return own
    const blocked = ladderKind === 'temperature' ? temperatureBlock : seatingBlockNow()
    if (blocked) return blocked
    const plan = ladderKind === 'temperature' ? temperaturePlan(shown) : seatingPlan(shown)
    return 'error' in plan ? plan.error : undefined
  }

  /** Opens each closed More that holds an invalid field, in the click that found it, so the growth is no layout shift and focus can reach the field. */
  const revealInvalid = () =>
    flushSync(() => inputs.current?.querySelectorAll('[aria-invalid="true"]').forEach(revealInMore))

  /** The message of a powder without burn values, with the two ways on. */
  const burnlessText =
    (name: string): LinguiSay =>
    (t) =>
      t(
        '{name} has no burn values, so it cannot run. Choose a similar powder on the burn-rate chart, or fit the values from your chronograph strings on the tuning page.',
        { name },
      )

  const noCartridge = noneChosen(cartridge, cartridgeDesign)
  /** Why no run can start: no cartridge, what the cartridge lacks for the powder in use, a bullet without a length, a refused typed spec or field value, else a powder without burn values (not for a Powders tab row, `as`). */
  const refusal = (as: { powder: Powder } | undefined): LinguiSay | undefined =>
    (noCartridge ? (t: Translator['t']) => t('Choose the cartridge.') : undefined) ??
    cartridgeRefusal(cartridgeNeededFor(as?.powder ?? chosenPowder)) ??
    (lengthNeeded ? (t: Translator['t']) => t(lengthNeededMessage) : undefined) ??
    specError() ??
    // the charge target and the Powders tab send no step count: only the barrel blocks them
    (seatedNow.current.barrelInvalid ? blockedInput()?.say : undefined) ??
    fieldRefusal(as) ??
    (as || !burnless ? undefined : burnlessText(burnless))
  /** Taken once, not from this render: a run pressed after a seated volume was written and before it was drawn sends it (#870) and its seating (#938, #970); the Powders tab's rows (`as`) read their batch's start render, so a batch simulates one load. */
  const runValues = (as: unknown): RunValues =>
    as
      ? { seated, fields, previewed }
      : { seated: seatedNow.current, fields: form.getValues(), previewed: previewedNow.current }

  /** Validates and sends; false when a field is invalid (it then gets focus). */
  function run() {
    if (noCartridge) {
      setStatus({ say: (t) => t('Choose the cartridge.') })
      workspace.current?.showInputs()
      return false
    }
    if (burnless) {
      setStatus({ say: burnlessText(burnless) })
      return false
    }
    if (cartridgeNeeded === 'cartridge') {
      setStatus({ say: (t) => t(cipRecordNeededMessage) })
      // the cartridge search is in the Load tab, hidden on phones while Results is open
      workspace.current?.showInputs()
      return false
    }
    let invalid = false
    flushSync(() => {
      // the volume waits for the capacity: its own message would only repeat it
      if (cartridgeNeeded) {
        setCapacityAsked(true)
        invalid = true
        workspace.current?.showInputs()
        return
      }
      // the one field the seating, the volume, the travel and the bore resistance wait for: their own messages would only repeat it
      if (lengthNeeded) {
        setLengthAsked(true)
        invalid = true
        workspace.current?.showInputs()
        return
      }
      const { hasErrors } = form.validate()
      const refused = refusedSpec()
      const ladderInvalid = stepWording()
      setLadderError(ladderInvalid?.(t, i18n))
      // the seating ladder's reasons are about the seating, not about one field: the status line names them too
      if (ladderInvalid && ladderKind !== 'charge') setStatus({ say: ladderInvalid })
      invalid = hasErrors || ladderInvalid !== undefined || refused !== undefined || inputsBlocked()
      // on phones the field sits in the Load tab, which is hidden while Results is open
      if (invalid) workspace.current?.showInputs()
    })
    if (invalid) {
      revealInvalid()
      // a field left unblurred (Enter, Ctrl+Enter) shows no error yet: the status line names it
      const blocked = blockedInput()
      if (blocked) setStatus({ say: blocked.say })
      const focus = () =>
        (
          inputs.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
          (blocked && inputs.current?.querySelector<HTMLElement>(blocked.field))
        )?.focus()
      focus()
      // a panel opening with motion stays display:none until Mantine's collapse starts in a frame callback, which it has two frames later in any queue order
      requestAnimationFrame(() => requestAnimationFrame(focus))
      return false
    }
    void send()
    return true
  }

  /** A value its field refuses that the form does not hold, the barrel length or a typed count of ladder steps, with the field and why: a run would take the last valid one. */
  function blockedInput(): { field: string; say: LinguiSay } | undefined {
    if (seatedNow.current.barrelInvalid)
      return {
        field: 'input[data-field="barrel"]',
        say: (t) => t('Enter a barrel length above 0.'),
      }
    const steps = stepsDraft === undefined ? undefined : stepsError(stepsDraft, direction === 'around')
    return steps && { field: '.ladder-steps input', say: steps }
  }
  const inputsBlocked = () => blockedInput() !== undefined

  /** The first load field with a value its rule refuses, in the values a run of `as` sends (a Powders tab batch's start render). */
  function fieldRefusal(as: unknown): LinguiSay | undefined {
    const values = runValues(as).fields
    const refused = interiorFields.find(
      (f) => values[f.key]?.text.trim() && fieldError(f, values[f.key], system, linguiOf('en')) !== undefined,
    )
    return refused && ((_, i18n) => fieldError(refused, values[refused.key], system, i18n) ?? '')
  }

  /** The message of a typed Pmax, L3 or bulk density its field refuses: a run would read the record's instead. */
  function specError() {
    return refusedSpec()?.error
  }

  /** The first typed spec its field refuses, with the field's message. */
  function refusedSpec() {
    for (const f of specFields) {
      const v = spec.typed[f.key]
      if (v?.text.trim() && fieldError(f, v, system, i18n) !== undefined) {
        const error: LinguiSay = (_, i18n) => fieldError(f, v, system, i18n) ?? ''
        return { key: f.key, error }
      }
    }
    return
  }

  /** The `POST /interior` body the Run and the charge target share, so both simulate one load; `as`: a Powders tab run, whose rows `recordInputs` keys. */
  function loadRequest(as?: { powder: Powder; charge?: number }) {
    // every path that simulates (Run, auto-run, the charge target, the Powders tab) refuses it
    const refused = refusal(as)
    if (refused) throw new WordedError(refused)
    const chosen = as?.powder ?? chosenPowder
    const now = runValues(as)
    const seating = runSeatingOf(now)
    const { body, bulkDensity, missing, sensitivityDefault } = interiorRequest({
      values: powderValues(siValues(now.fields), chosenPowder, as, fittedStart),
      powder: chosen,
      // a missing powder record: the bulk density and the bore resistance its link carried
      linked: as ? undefined : linkedPowder,
      cartridge,
      groove,
      boreArea: qUsed,
      grooveDiameter: grooveM,
      bulletLength,
      volumeFraction: seating.volumeFraction,
      pressureLimit: yourPmax,
      // the powder chosen for a Powders tab run brings its own
      bulkDensity: typedDensityOf(spec.typed, as),
      // the engraving ramp starts at the seated bullet's jump, current as the form's values are
      jump: now.seated.jump,
      cylinderGap: now.seated.cylinder,
      i18n,
    })
    const resistanceMissing =
      chosen && missing.length > 0 ? { powder: productLabel(chosen, names), missing } : undefined
    const { fraction: volumeTolerance, rule: volumeRule } = runVolumeTolerance({
      volume: now.fields.volume?.si,
      seated: now.seated,
      previewed: now.previewed,
      suggestion: suggestions.volume,
      followed,
    })
    const recordInputs = [
      chosenPowder?.id,
      bulletLength,
      cartridge?.g1,
      groove?.id === cartridge?.id ? groove?.z : undefined,
      // a compared powder without its own start pressure runs at this default
      fittedStart,
      // the range tolerance of an approximate volume, which the body of the rows does not hold
      volumeTolerance,
    ]
    const castHardness = plainBaseCastHardness(bulletRecord?.construction)
    // the approximate default volume's interval and the cavity bracket of a hollow base add up
    const volumeFraction = combinedVolumeFraction(volumeTolerance, body.tolerances?.volumeFraction)
    return {
      body: volumeFraction ? { ...body, tolerances: { volumeFraction } } : body,
      bulkDensity,
      resistanceMissing,
      recordInputs,
      volumeRule,
      // the jump the request's ramp starts at, for the result's note
      jump: now.seated.jump,
      // the values the request read, for the result and its printed sheet
      run: now,
      fromSeating: seating.fromSeating,
      untyped: untypedRowsOf(
        now,
        seating.fromSeating,
        {
          cartridge,
          design: cartridgeDesign,
          bulletRecord,
          fittedPowder: fittedAtDefaultStart(powder),
          baseSuggestions,
          followed,
          suggestions,
          defaulted,
          typed,
          defaults,
          system,
        },
        t,
      ),
      sensitivityDefault,
      castHardness,
      volumeTolerance,
    }
  }

  /** Handed to the route for this saved load's strings; an unsaved edit hands over nothing, so no stale load is fitted. */
  function handTuneLoad() {
    const menu = fileMenu.current
    const id = menu?.id()
    const ref = id && userRef(id)
    if (!ref) return
    let load: InteriorLoad | undefined
    try {
      if (!menu?.snapshot().unsaved) load = loadRequest().body.load
    } catch {}
    // a record still loading: the tuning route fetches its table; before the first answer only the catalogue id asked for is known (a user design's is not fetched)
    const asking = !cartridge && !cartridgeDesign && asked.cartridge?.id ? catalogueIdOf(asked.cartridge.id) : undefined
    const pending = cartridge ? (groove?.id !== cartridge.id ? cartridge.id : undefined) : asking
    // the linked library firearm's action, where its record states one
    const action = firearms.find((r) => r.id === firearm)?.data.action
    writeTuneLoad(ref, load, chosenPowder, recordTable, pending, action)
  }
  const tuning = useRef(handTuneLoad)
  tuning.current = handTuneLoad
  const handOffTune = useCallback(() => tuning.current(), [])

  /** Focus goes to the input a result note names; a phone shows the Results tab then, so the Load tab opens first. */
  const focusField = useCallback((field: string) => {
    const target = inputs.current?.querySelector<HTMLElement>(`[data-field="${field}"]`)
    flushSync(() => {
      workspace.current?.showInputs()
      // the model's fields are under the Powder card's More; a field of another card may be under its More
      if (field === 'model') setMoreOpen('powder', true)
      else revealInMore(target)
    })
    target?.focus()
  }, [])

  /** Writes a charge (kg) into the charge field, as typed. */
  function applyCharge(si: number) {
    markChanged()
    form.setFieldValue('charge', { text: fixedFieldText('charge', unitsNow.current, si), si })
    form.clearFieldError('charge')
  }

  /** Shows what stopped a run before it was sent: the field a value error names, else the text. */
  function loadFailed(err: unknown) {
    // engraving values that need each other: the empty one shows the message
    if (err instanceof ValueError) {
      flushSync(() => refuse(err))
      revealInvalid()
    }
    setOutcome(undefined)
    setStatus({ say: thrownSay(err) })
  }

  /** The lowest class among the run's driving values: case capacity, bullet length, seating and powder. */
  function runConfidenceAt(
    a: { run: RunValues; untyped: readonly UntypedRow[]; steps: readonly Step[] },
    measured: boolean,
  ) {
    return runConfidenceOf({
      capacity: capacityConfidenceOf({
        measured,
        shared: measuredShared.current,
        typed: a.run.fields.volume?.si !== undefined && !a.untyped.some((u) => u.key === 'volume'),
        // a design's own outline, not a capacity: an estimate
        estimated: cartridgeDesign !== undefined && a.run.seated.water?.from !== 'measured',
        approximate: suggestions.volume?.approximate === true,
        seated: a.run.seated,
      }),
      bulletLength: lengthConfidenceOf({
        length: bulletLength,
        bullet,
        design: bulletDesign && {
          record: bulletDesign.record,
          lengthConfidence: designValueConfidence(
            bulletDesign.data,
            bulletDesign.base,
            'length',
            bulletDesign.base.status === 'found' ? names.get(bulletDesign.base.record.manufacturer) : undefined,
          ),
        },
        typed: typedBulletFields.bulletLength?.si,
        maker: bullet && names.get(bullet.manufacturer),
      }),
      seating: a.run.seated.seatingConfidence,
      powder: powderConfidenceOf({
        powder,
        design: powderDesign,
        linked: linkedPowder !== undefined,
        origin,
        fields: a.run.fields,
        charges: a.steps.map((s) => s.charge),
        maker: powder && names.get(powder.manufacturer),
      }),
    })
  }

  /** Shows the first step with a result and starts the request for its sampled band. */
  function showOk(a: {
    body: ReturnType<typeof interiorBody>
    steps: Step[]
    first: number
    plan: Partial<Step>[] | undefined
    bulkDensity: number | undefined
    resistanceMissing: Extract<Outcome, { kind: 'ok' }>['resistanceMissing']
    volumeRule: CapacityRule | undefined
    jump: number | undefined
    run: RunValues
    fromSeating: PreviewKey[]
    untyped: UntypedRow[]
    sensitivityDefault: ReturnType<typeof loadRequest>['sensitivityDefault']
    castHardness: number | undefined
    table: string | undefined
    gasFactorNote: string | undefined
  }) {
    const { body, steps, first, plan } = a
    runs.current += 1
    const measured = volumeMeasured({
      measuredCapacity: measuredWaterCapacity,
      volume: a.run.fields.volume?.si,
      // an estimated default is no measured capacity
      derived: [suggestions.volume?.approximate ? undefined : suggestions.volume?.si, a.run.seated.volume],
    })
    const confidence = runConfidenceAt(a, measured)
    const ok = {
      kind: 'ok' as const,
      body: nth(steps, first).body as InteriorResponse,
      load: stepLoad(body.load, nth(steps, first)),
      steps,
      selected: first,
      direction,
      ladder: ladderOf(plan, ladderKind, seatAt?.lengthKind),
      at: timeText(new Date()),
      id: runs.current,
      bulkDensity: a.bulkDensity,
      cartridge: body.cartridge,
      unlisted: unlistedCartridge(powder, cartridge),
      powderChosen: chosenPowder !== undefined || linkedPowder !== undefined,
      resistanceMissing: a.resistanceMissing,
      volumeRule: a.volumeRule,
      jump: a.jump,
      sensitivityDefault: withoutColdPeak(a.sensitivityDefault),
      castHardness: a.castHardness,
      roundCount: firearms.find((f) => f.id === firearm)?.data.roundCount,
      ...noCoefficientOf(chosenPowder),
      design: bulletDesign?.name,
      cartridgeDesign: cartridgeDesign?.name,
      volumeMeasured: measured,
      confidence,
      powderDesign: powderDesign?.name,
      identity: identityOf({
        cartridge,
        cartridgeDesign,
        bulletLabel,
        bulletDesign,
        linkedBullet,
        powderLabel,
        powderDesign,
        linkedPowder,
      }),
      printed: {
        seated: a.run.seated,
        firearm: firearmList.find((f) => f.id === firearm)?.name,
        firearmMass: gunWeightUsed.si,
        gasFactor: gasFactorOf(a.table),
        gasFactorNote: a.gasFactorNote,
        fromSeating: a.fromSeating,
        untyped: a.untyped,
        gapLeak: a.run.fields.leakArea?.si === undefined && (a.run.seated.cylinder?.gap ?? 0) > 0,
      },
      announce: false,
    }
    // compared as English text, so a change of language announces nothing again
    const warnings = warningsText(ok, english.t)
    ok.announce = warnings !== '' && warnings !== lastWarnings.current
    lastWarnings.current = warnings
    showChart(undefined)
    setOutcome(ok)
    setBaseline((b) => b ?? ok)
    const say = movedLine(startMoved.current, a.run.fields.startPressure?.si)
    startMoved.current = undefined
    setStatus({ prefix: (t, i18n) => (say ? `${say(t, i18n)} ` : '') + t('Simulation done. ') })
    // the sampled band of the step shown first follows the result: it takes up to its time budget
    const bandController = new AbortController()
    bandRequest.current = bandController
    void fetchBand({ ...stepBody(body, nth(steps, first)), sampling: {} }, bandController.signal).then((sampled) => {
      if (!bandController.signal.aborted) setOutcome((o) => withBand(o, ok.id, first, sampled))
    })
    requestColdPeak(ok, first)
  }

  async function send() {
    clearTimeout(autoTimer.current)
    setLengthAsked(false)
    setCapacityAsked(false)
    running.current?.abort()
    bandRequest.current?.abort()
    coldRequest.current?.abort()
    let req: ReturnType<typeof loadRequest>
    try {
      req = loadRequest()
    } catch (err) {
      loadFailed(err)
      return
    }
    const { body } = req
    // a seating or temperature ladder is one single run per step, each with its own volume and travel or its own propellant temperature
    const planned = plannedLadder(ladderSteps, ladderKind, {
      seating: seatingPlan,
      temperature: temperaturePlan,
      temperatureBlock,
    })
    if (planned && 'error' in planned) {
      setOutcome(undefined)
      setStatus({ say: planned.error })
      return
    }
    const plan = planned && planRows(ladderKind, planned.steps, req.volumeTolerance)
    const request = ladderRequest(body, plan, ladderSteps, ladder.ladderStep?.si, direction)
    const controller = new AbortController()
    running.current = controller
    setPending(true)
    setStatus({ say: (t) => t('Simulating') })
    try {
      await simulate(req, plan, request, controller.signal)
    } catch {
      if (!controller.signal.aborted) showUnreached()
    } finally {
      // a finished run is no longer running: the next input change keeps its status line
      if (running.current === controller) {
        setPending(false)
        running.current = null
      }
    }
  }

  /** Sends the run's request or ladder and shows the first step with a result, or the error. */
  async function simulate(
    req: ReturnType<typeof loadRequest>,
    plan: Partial<Step>[] | undefined,
    request: unknown,
    signal: AbortSignal,
  ) {
    const { body } = req
    // the free recoil's gas factor needs the cartridge's CIP table: wait for a record still loading
    const { table, gasFactorNote } = await tableOf(cartridge, groove, recordTable, signal)
    if (signal.aborted) return
    const answer = await runRequest(plan, request, body, signal)
    if (!answer) return
    setChanged(false)
    const { res, json, steps } = answer
    const first = firstStep(steps, direction === 'around')
    if (first >= 0) {
      showOk({ ...req, steps, first, plan, table, gasFactorNote })
      return
    }
    const failed = failedRun(steps, res, json)
    setOutcome(failed.outcome)
    const message = failed.text
    setStatus({ say: (_, i18n) => translateMessage(message, i18n) })
  }

  /** A request that never got an answer: the API is unreachable, or the browser is offline. */
  function showUnreached() {
    setChanged(false)
    const offline = !navigator.onLine
    setOutcome({ kind: 'error', status: 502, body: undefined, retryAfter: null, offline })
    setStatus({ say: (t) => t(offline ? needsNetwork : notReached) })
  }

  // the cartridge record's groove diameter, for the bore resistance of a fitted powder
  useEffect(() => {
    const id = cartridge?.id
    if (!id) return
    const controller = new AbortController()
    setGrooveFailed(undefined)
    fetchRecord<CartridgeDetail>('cartridges', id, controller.signal)
      .then((c) => (c ? setGroove({ id, z: cartridgeGrooveDiameterMm(c), record: c }) : setGrooveFailed(id)))
      .catch(() => {
        if (!controller.signal.aborted) setGrooveFailed(id)
      })
    return () => controller.abort()
  }, [cartridge?.id])

  /** Runs a changed load once it is complete and valid; an invalid value shows its error only. */
  function autoRun() {
    const loading = Object.values(asked).some((a) => a && !a.failed)
    // a value is checked on blur: one still being typed has no shown error yet
    const invalid =
      Object.values(form.errors).some(Boolean) ||
      !form.isValid() ||
      (gunWeight !== undefined && fieldError(firearmMassSpec, gunWeight, system, i18n) !== undefined) ||
      stepError() !== undefined ||
      inputsBlocked()
    if (!changed || loading) return
    if (cartridgeNeeded === 'cartridge') {
      setStatus({ say: (t) => t(cipRecordNeededMessage) })
      return
    }
    if (cartridgeNeeded) {
      setCapacityAsked(true)
      return
    }
    if (lengthNeeded) {
      setLengthAsked(true)
      return
    }
    if (invalid) return
    try {
      loadRequest()
    } catch (err) {
      if (err instanceof ValueError) refuse(err)
      return
    }
    void send()
  }
  const autoRunNow = useRef(autoRun)
  autoRunNow.current = autoRun
  const autoTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // each input change starts the wait again; Run clears it, the switch is read when it ends
  useEffect(() => {
    if (edits === 0 || !readAutoRun()) return
    autoTimer.current = setTimeout(() => {
      if (readAutoRun()) autoRunNow.current()
    }, 600)
    return () => clearTimeout(autoTimer.current)
  }, [edits])

  /** Put back once the records of the load have arrived, since each arriving record marks the load changed. */
  const restoring = useRef<{
    outcome: Outcome | undefined
    changed: boolean
    baseline: typeof baseline
  }>(undefined)
  const restoreResult = (outcome: Outcome | undefined, wasChanged: boolean, kept: typeof baseline) => {
    restoring.current = { outcome, changed: wasChanged, baseline: kept }
  }
  useEffect(() => {
    const r = restoring.current
    if (!r || Object.values(asked).some((a) => a && !a.failed)) return
    restoring.current = undefined
    setOutcome(r.outcome?.kind === 'ok' ? { ...r.outcome, restored: true } : r.outcome)
    setBaseline(r.baseline)
    setChanged(r.changed)
  }, [asked])
  /** The shown result becomes the run "what changed" compares with. */
  const keepBaseline = useCallback(() => {
    if (outcome?.kind === 'ok') setBaseline(outcome)
  }, [outcome])

  // a copied link fills the form once
  useEffect(() => {
    const query = linkParams(window.location)
    const link = linkedLoad(query)
    setDropped(droppedIds(query))
    // a link with `tab` opens that result tab (the Trajectory tab's inputs follow under `tab.`)
    const linked = resultTabs.find(([v]) => v === query.get('tab'))?.[0]
    if (linked) {
      setTab(linked)
      setSeen((s) => new Set([...s, linked]))
    }
    // a linked load is the record the page starts with, not unsaved work
    if (link?.kind === 'values') asNewLoad(() => fill(query))()
    // into the open load: the open loads restore it first (`useLoadTabs`), then put the record in
    else if (link?.kind === 'records' && query.get(intoParam) === 'open') return
    else if (link?.kind === 'records') newLoadWith(link)
    else startFromDefaults()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs on mount only
  }, [])

  // a copied link pasted into this tab changes the fragment only, which loads no page: reload it
  useEffect(() => {
    const open = () => {
      if (new URLSearchParams(window.location.hash.slice(1)).has('units')) window.location.reload()
    }
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])

  /** "Use in workbench" on a record page: a new load with the cartridge, the bullet's mass and the powder's model parameters, unsaved only after edits to what the records filled. */
  function newLoadWith(link: LinkedRecords) {
    asNewLoad(() => {
      fill(new URLSearchParams())
      return putLinked(link)
    })()
  }

  /** The linked records put into the load shown, its other values kept. */
  function putLinked(link: LinkedRecords) {
    // a result being restored predates these records
    if (restoring.current) restoring.current.changed = true
    const design = (ref: string | undefined) => ref?.startsWith('user:')
    return Promise.all([
      link.cartridge &&
        (design(link.cartridge) ? openCartridgeDesign(link.cartridge, true) : loadCartridge(link.cartridge)),
      link.bullet && (design(link.bullet) ? openBulletDesign(link.bullet, true, false) : chooseBullet(link.bullet)),
      link.powder && (design(link.powder) ? openPowderDesign(link.powder, new Set()) : choosePowder(link.powder)),
    ])
  }

  /** Tuned defaults start a new record, so a fresh page holds no unsaved work. */
  function startFromDefaults() {
    const d = readDefaults()
    if (defaultsText(d) === undefined) return
    asNewLoad(() => {
      setDefaults(d)
      form.setValues(exampleFields(interiorFields, d, system, fixedFieldText))
    })()
  }

  /** A defaulted field a link leaves out gets the default; a file opens as saved. */
  function fill(query: URLSearchParams, withDefaults = true) {
    const d = readDefaults()
    const { linked, missing } = linkedFieldsOf(query, system, d, withDefaults)
    setDefaults(d)
    setDefaulted(new Set(missing))
    setTyped(new Set())
    // a link follows the defaults of the fields it leaves out; a file opens as saved
    setFollowed(new Set(withDefaults ? followKeys.filter((k) => linked[k]?.si === undefined) : []))
    form.setValues(linked)
    setTypedBullet(typedBulletOf(query, system))
    spec.setTyped(typedSpecOf(query, system))
    // a linked value outside its bounds shows as written with its error
    form.setErrors(fieldErrorsOf(linked, system))
    const queried = queryLadder(query, system)
    if (queried) applyLadder(queried)
    fillGunAndSeating(query)
    fillRecords(query)
  }

  /** The ladder a link carries: its step count, kind, step size and direction. */
  function applyLadder(l: NonNullable<ReturnType<typeof queryLadder>>) {
    setLadderSteps(l.steps)
    setStepsDraft(undefined)
    setLadderKind(l.kind)
    if (l.kind === 'seating') setSeatStep({ seatStep: l.ladderStep })
    else if (l.kind === 'temperature') setTempStep({ tempStep: l.ladderStep })
    else setLadder({ ladderStep: l.ladderStep })
    setDirection(l.direction)
  }

  /** The seated bullet takes the seating once its records load. */
  function fillGunAndSeating(query: URLSearchParams) {
    // an id longer than the load file allows would make Save write a file Open rejects
    const firearmId = query.get('firearm')
    if (firearmId && firearmId.length <= 64) setFirearm(firearmId)
    gunFromFirearm.current = false
    const { firearmMass = emptyStep } = queryFields(query, [firearmMassSpec], system, fixedFieldText)
    setGunFields({ firearmMass: (firearmMass.si ?? 0) > 0 ? firearmMass : emptyStep })
    const own = queryFields(query, [measuredWaterCapacitySpec], system, fixedFieldText)
    if ((own.measuredWaterCapacity?.si ?? 0) > 0) {
      measuredShared.current = true
      setMeasured(own)
      setMeasuredFor(linkedId(query.get('cartridge')))
    }
    const by = seatingKeyOf(query)
    const barrel = Number(query.get('barrel'))
    const typedBarrel = Number.isFinite(barrel) && barrel > 0 ? barrel : undefined
    if (by || typedBarrel !== undefined)
      setPreviewInitial({
        ...(by && { seating: { by, value: Number(query.get(by)) } }),
        ...(typedBarrel !== undefined && { barrel: typedBarrel }),
      })
  }

  /** Without their fills: the linked values stay, and what the link carried of the records stands in for one that is missing. */
  function fillRecords(query: URLSearchParams) {
    // an id that does not fit the schema is dropped, else every Save fails on it
    const bulletId = linkedId(query.get('bullet'))
    if (bulletId) void chooseBullet(bulletId, false)
    const powderId = linkedId(query.get('powder'))
    if (powderId) void choosePowder(powderId, false)
    setLinked(carriedRecords(recordValues(query), bulletId, powderId))
    const id = linkedId(query.get('cartridge'))
    if (!id) return
    const signal = pick('cartridges')
    want('cartridge', id)
    fetchRecord<CartridgeDetail>('cartridges', id, signal)
      .then((c) => {
        if (signal.aborted) return
        if (!c) return lost('cartridge', id)
        got('cartridge')
        setCartridge(cartridgeChoice(c))
      })
      .catch(() => {
        if (!signal.aborted) lost('cartridge', id)
      })
  }

  /** The cartridge design `ref` (`user:<id>`) of an opened file, or of a designer's handoff (`fill`); kept in the load, as asked, when it does not resolve. */
  function openCartridgeDesign(ref: string, fill = false) {
    const signal = pick('cartridges')
    want('cartridge', ref)
    const id = parseRef(ref)?.id ?? ''
    return storedRecord(id)
      .then(async (raw) => {
        const r = userRecord.safeParse(raw)
        const resolved = r.success && r.data.kind === 'cartridge' && (await resolveCartridge(r.data.data, signal))
        if (signal.aborted) return
        if (!r.success || r.data.kind !== 'cartridge' || !resolved) return lost('cartridge', ref)
        const d = { id, name: r.data.name, data: r.data.data, resolved }
        if (workbenchDesign(d.data, resolved, d.name, unitsNow.current)) takeCartridgeDesign(d, fill)
        else lost('cartridge', ref)
      })
      .catch(() => {
        if (!signal.aborted) lost('cartridge', ref)
      })
  }

  /** The bullet design `ref` (`user:<id>`) of an opened load, or of a designer's handoff (`keepTyped` false); `fill` writes its mass into the Bullet mass field. */
  function openBulletDesign(ref: string, fill: boolean, keepTyped = true) {
    const signal = pick('bullets')
    want('bullet', ref)
    const id = parseRef(ref)?.id ?? ''
    return storedRecord(id)
      .then(async (raw) => {
        const r = userRecord.safeParse(raw)
        const resolved = r.success && r.data.kind === 'bullet' && (await resolveBullet(r.data.data, signal))
        if (signal.aborted) return
        if (!r.success || r.data.kind !== 'bullet' || !resolved || resolved.problem) return lost('bullet', ref)
        const mass = resolved.record.mass && toSi('mass', resolved.record.mass.value)
        takeBulletDesign({ id, name: r.data.name, data: r.data.data, si: { mass }, resolved }, fill, keepTyped)
      })
      .catch(() => {
        if (!signal.aborted) lost('bullet', ref)
      })
  }

  /** A catalogue record is chosen in the figure, a user record of that cartridge is the measured capacity and fills its field; one the store does not answer, or of another cartridge, stays in the load as asked. */
  function openCapacity(ref: string, forCartridge: string | undefined, fromGroup = false) {
    const target = parseRef(ref)
    if (!target) return
    const cartridgeId = forCartridge && parseRef(forCartridge)?.id
    if (!cartridgeId) {
      // no cartridge to apply it to: the request stays in the load
      want('capacity', ref)
      return lost('capacity', ref)
    }
    if (target.scope === 'catalogue') return setCapacityChoice({ cartridge: cartridgeId, id: target.id })
    openingCapacity.current = ref
    want('capacity', ref)
    storedRecord(target.id)
      .then((raw) => {
        if (openingCapacity.current !== ref) return
        const stored = capacityOfRecord(raw, forCartridge)
        if (stored === undefined) return lost('capacity', ref)
        measuredShared.current = stored.shared
        const si = waterVolume(stored.grams)
        setMeasured({
          measuredWaterCapacity: { text: fixedFieldText('capacity', unitsNow.current, si), si },
        })
        setMeasuredFor(cartridgeId)
        measuredFromGroup.current = fromGroup
        got('capacity')
      })
      .catch(() => {
        if (openingCapacity.current === ref) lost('capacity', ref)
      })
  }

  /** A catalogue product or a group of the user's cases; the group's measured capacity comes with the load's own capacity. */
  function openCase(ref: string | undefined, forCartridge: string | undefined) {
    const target = ref ? parseRef(ref) : undefined
    const cartridgeId = forCartridge && parseRef(forCartridge)?.id
    if (!target || !cartridgeId) return
    if (target.scope !== 'catalogue') return setOwnCaseChoice({ cartridge: cartridgeId, id: target.id })
    setCaseChoice({ cartridge: cartridgeId, id: target.id })
    whenGone('cases', target.id, () => {
      setCaseChoice((c) => (c?.id === target.id ? undefined : c))
      return i18n._(replacedCase.id, target, { message: replacedCase.message })
    })
  }

  /** A catalogue primer of an opened load. */
  function openPrimer(id: string | undefined) {
    setPrimerChoice(id)
    if (!id) return
    whenGone('primers', id, () => {
      setPrimerChoice((c) => (c === id ? undefined : c))
      return i18n._(replacedPrimer.id, { id }, { message: replacedPrimer.message })
    })
  }

  /** Clears a record the catalogue no longer holds and notes it; offline the choice stays, as nothing tells it is gone. */
  function whenGone(kind: 'cases' | 'primers', id: string, clear: () => string) {
    void fetchRecord(kind, id)
      .catch(() => true)
      .then((found) => {
        if (found === undefined) setStandIns((r) => [...r, clear()])
      })
  }

  /** A catalogue case product chosen in the figure replaces a group of the user's cases. */
  function chooseCase(choice: { cartridge: string; id: string } | undefined) {
    setOwnCaseChoice(undefined)
    setCaseChoice(choice)
  }

  /** Its measured capacity fills the measured capacity field, replacing the record's value and shown as measured. */
  function chooseOwnCase(id: string | undefined) {
    const cartridgeId = cartridge?.id
    if (!cartridgeId) return
    setOwnCaseChoice(id ? { cartridge: cartridgeId, id } : undefined)
    if (!id) return
    setCaseChoice(undefined)
    const capacity = cases.find((c) => c.id === id)?.capacity
    if (capacity) return openCapacity(capacity, `catalogue:${cartridgeId}`, true)
    // a group without a measured capacity leaves none of the previous group's in the field
    const opening = openingCapacity.current
    openingCapacity.current = undefined
    // the opened load's capacity still loading is no longer awaited: kept in the load as not loaded
    if (opening) lost('capacity', opening)
    if (!measuredFromGroup.current) return
    measuredFromGroup.current = false
    measuredShared.current = false
    setMeasured({ measuredWaterCapacity: emptyStep })
    setMeasuredFor(undefined)
    got('capacity')
  }

  /** A capacity chosen in the figure replaces the one the opened load still asks for. */
  function chooseCapacity(choice: { cartridge: string; id: string } | undefined) {
    openingCapacity.current = undefined
    got('capacity')
    setCapacityChoice(choice)
  }

  /** Replaces the one the opened load still asks for; while the text is not a number yet the request stays in the load as not loaded. */
  function typeMeasured(value: FieldValue) {
    openingCapacity.current = undefined
    measuredFromGroup.current = false
    measuredShared.current = false
    if (value.si !== undefined || value.text.trim() === '') got('capacity')
    else setAsked((a) => (a.capacity ? { ...a, capacity: { id: a.capacity.id, failed: true } } : a))
    setMeasured({ measuredWaterCapacity: value })
  }

  /** The load keeps every reference, so a Save never drops one only because its record is not in this browser (a catalogue session, or another browser's). */
  function openSessions(refs: string[]) {
    setSessionRefs(refs)
    openedRefs.current = refs
    const token = ++sessionsOpened.current
    Promise.all(
      refs.map(async (ref) => {
        const target = parseRef(ref)
        if (target?.scope !== 'user') return
        const r = userRecord.safeParse(await storedRecord(target.id).catch(() => undefined))
        return r.success && r.data.kind === 'session' ? r.data : undefined
      }),
    )
      .then((found) => {
        if (sessionsOpened.current !== token) return
        const list = found.filter((r) => r !== undefined)
        // a file read while the store answered stays
        const added = sessionsNow.current.filter((r) => !list.some((x) => x.id === r.id))
        sessionsNow.current = [...list, ...added]
        setSessionsState(sessionsNow.current)
      })
      .catch(() => {})
  }

  /** The form from its typed values, the records it names from their own; a value the load does not carry follows the Settings, the records, the gun and the seating. */
  function openLoad(d: Load) {
    reset()
    const { query, typed, fromDefault, sessions } = fromLoad(d)
    openedStart.current = {
      held: typed.has('startPressure'),
      marked: fromDefault?.has('startPressure'),
    }
    setOpenedUnmarked(typed.has('startPressure') && fromDefault === undefined)
    const cartridgeId = catalogueIdIn(d.cartridge)
    if (cartridgeId) query.set('cartridge', cartridgeId)
    setOpenedBare(d.cartridge === undefined)
    const firearmKey = userFirearmOf(d.firearm)
    if (firearmKey) query.set('firearm', firearmKey)
    fill(query)
    // the weight of a firearm of the library comes from the firearm once it is read
    gunPending.current = firearmKey !== undefined && !typed.has('firearmMass')
    setOpens((n) => n + 1)
    // a user cartridge or bullet is a record of this browser, read and resolved here
    const userCartridge = userCartridgeOf(d.cartridge)
    if (userCartridge) openCartridgeDesign(userCartridge)
    if (d.capacity) openCapacity(d.capacity, d.cartridge)
    openCase(d.case?.record, d.cartridge)
    openPrimer(catalogueIdIn(d.primer?.record))
    openBullet(d.bullet, !typed.has('bulletMass'))
    openPowder(d.powder, typed)
    setNotes(d.note ?? '')
    setLots(lotsFrom(d))
    setSnapshots(d.snapshots ?? [])
    setLadderRecords(d.ladderRecords ?? [])
    openedLadder.current = d.ladderRecords ?? []
    openSessions(sessions)
    powderTab.open(d.analysis?.powders)
  }

  /** The powder of an opened load: a catalogue record is chosen, a design of this browser is read. */
  function openPowder(ref: unknown, keep: ReadonlySet<string>) {
    const powderRef = typeof ref === 'string' ? ref : undefined
    const id = powderRef && catalogueIdOf(powderRef)
    if (id) void choosePowder(id, true, keep)
    else if (powderRef) openPowderDesign(powderRef, keep)
  }

  /** The bullet of an opened load: a catalogue record is chosen, a design of this browser is read. */
  function openBullet(ref: unknown, fillMass: boolean) {
    const bulletRef = typeof ref === 'string' ? ref : undefined
    const id = bulletRef && catalogueIdOf(bulletRef)
    if (id) void chooseBullet(id, fillMass, true)
    else if (bulletRef) openBulletDesign(bulletRef, fillMass)
  }

  const seating = keptSeating(seated, seatingStart, previewInitial?.seating, system)
  const cartridgeKey = cartridgeKeyOf(cartridge, cartridgeDesign, asked.cartridge)
  const measuredWaterCapacity = measuredCapacityOf(measuredFor, cartridgeKey, measured)
  const chosenCapacity = chosenCapacityOf(capacityChoice, cartridgeKey)
  const chosenCase = chosenCapacityOf(caseChoice, cartridgeKey)
  const chosenOwnCase = chosenCapacityOf(ownCaseChoice, cartridgeKey)
  // one list per cartridge and library read, so the brass field's matches last while they do
  const cartridgeCases = useMemo(
    () => (cartridge ? cases.filter((c) => c.cartridge === `catalogue:${cartridge.id}`) : []),
    [cartridge, cases],
  )

  const activeStep = ladderStepField(ladderKind, {
    seat: seatStep,
    temp: tempStep,
    charge: ladder,
  })[1]
  const opening = useRef(openLoad)
  opening.current = openLoad
  /** An opened load: `name` is the stored name of a record, kept as the typed one. */
  const onOpenFile = useCallback((d: Load, name?: string) => {
    opening.current(d)
    setCustomName(name)
  }, [])
  // a saved load keeps each session's snapshot as it was then, not as the load becomes
  const onStored = useCallback(() => {
    setSnapshots(snapshotsNow.current)
    setStoredTick((n) => n + 1)
  }, [])
  const unresolvedText = {
    cartridge: (id: string) => t('cartridge {id}', { id }),
    bullet: (id: string) => t('bullet {id}', { id }),
    powder: (id: string) => t('powder {id}', { id }),
    capacity: (id: string) => t('capacity {id}', { id }),
  }
  const unresolved = (['cartridge', 'bullet', 'powder', 'capacity'] as const).flatMap((k) =>
    asked[k]?.failed ? [unresolvedText[k](asked[k].id)] : [],
  )
  const cartridgeNote = cartridgeNoteOf(openedBare, noCartridge, t)

  /** A field's value with the display decimals, for the record lines; undefined when not valid. */
  const shown = (key: string, q: Parameters<typeof formatQuantity>[0]) => {
    const si = fields[key]?.si
    if (si === undefined || !Number.isFinite(si)) return
    return q === 'length' ? shownLength('travel', system, si) : withUnit(q, system, si)
  }

  // the charge formatted when the name shows, so a tab behind the shown one follows the language
  const parts = () =>
    nameParts({
      cartridge,
      cartridgeDesign,
      bulletLabel,
      bulletDesign,
      powder,
      powderLabel,
      charge: shown('charge', 'mass'),
    })
  /** The generated name worded when it shows, its charge included: a tab behind the shown one keeps it. */
  const generatedSay: Say = (t) => generatedName(parts(), t)
  const generated = generatedSay(t)
  /** The load's name: the typed one, else the generated one; Save names the record and the file by it. */
  const name = loadName(customName, generated)
  const nameSay: Say = (t) => loadName(customName, generatedSay(t))
  /** The long name of the tooltip and the printed sheet: what the load holds, whatever its name. */
  const fullNameSay: Say = (t) => fullName(parts(), t)

  const { bulletFit, bulletParams } = bulletFilter(allDiameters, cartridge)
  /** A bullet's mass and diameter, as a match's second line. */
  const bulletSize = (b: BulletSummary) =>
    `${withUnit('mass', system, toSi('mass', b.mass))}${b.diameter === null ? '' : `, ${withUnit('length', system, toSi('length', b.diameter))}`}`
  const describeBullet = (b: BulletSummary) => `${productLabel(b, names)}, ${bulletSize(b)}`

  const specValue = (side: string | undefined, symbol: string) =>
    cartridge && groove?.id === cartridge.id
      ? groove.record?.values.find((v) => v.side === side && v.symbol === symbol && !v.variant)?.value
      : undefined
  const siLength = (si: number | undefined) => (si === undefined ? undefined : shownLength('diameter', system, si))
  const mmText = (mm: number | undefined) =>
    mm === undefined ? undefined : shownLength('diameter', system, toSi('length', mm))
  const l3 = caseLengthOf(
    cartridgeCases.find((c) => c.id === chosenOwnCase),
    specValue('cartridge', 'L3'),
  )
  const caseLengthBrass = l3.brass
  /** The cartridge sheet's and the powder's values the user may type over them: the records', the typed and the ones a run reads. */
  const spec = useSpecValues(system, {
    pmax: specValue(undefined, 'Pmax'),
    caseLength: l3.mm,
    bulkDensity: recordBulkDensity(chosenPowder, linkedPowder),
  })
  const { yours: yourPmax, shown: shownPmax } = pmaxesOf(spec, cartridgeDesign)
  /** The Pmax a readout names, bar. */
  const pmax = pmaxBar(shownPmax)

  // the defaults of volume, bore diameter, twist and barrel length from what is chosen
  const gun = firearmList.find((f) => f.id === firearm)
  /** What the chosen cartridge design gives; the design's own values only. */
  const designLoad = useMemo(
    () =>
      cartridgeDesign && workbenchDesign(cartridgeDesign.data, cartridgeDesign.resolved, cartridgeDesign.name, system),
    [cartridgeDesign, system],
  )
  const baseSuggestions = suggestDefaults(
    {
      firearm: gunSource(gun),
      cartridge: cartridgeSource(
        {
          cartridge,
          design: cartridgeDesign,
          designLoad,
          recordTable,
          specValue,
          seated,
          measuredCapacity: measuredWaterCapacity,
          boreDiameter: fields.boreDiameter?.si,
        },
        system,
        t,
      ),
      bullet: bulletSource(bullet, bulletValues.bulletDiameter, names),
      settingsBarrelLength: defaults.barrelLength,
    },
    t,
  )
  const barrelNow = barrelNowOf(seated, previewInitial)
  const suggestions = withStartPressure(baseSuggestions, {
    barrel: barrelNow.barrel,
    barrelTyped: barrelNow.typed,
    construction: bulletRecord?.construction,
    current: defaults.startPressure,
    system,
    t,
  })
  // a compared powder record without a start pressure of its own runs at the load's default
  const fittedStart = suggestions.startPressure?.si
  // the references the load keeps
  const firearmRef = userRefOf(firearm)
  const { cartridgeRef, bulletRef, powderRef } = savedRefsOf(asked, {
    cartridge,
    cartridgeDesign,
    bullet,
    bulletDesign,
    powder,
    powderDesign,
  })
  const fieldValues: Record<string, number | undefined> = {
    ...Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.si])),
    ...bulletValues,
    ...spec.values,
    firearmMass: gunWeightUsed.si,
  }
  const saved = savedSuggestions(suggestions)
  const given = givenKeys(fieldValues, {
    origin,
    bullet: bulletGiven,
    specs: specsGiven(spec.record, cartridgeRef, powderRef, spec.typed),
    defaults,
    defaulted: savedDefaulted(defaulted, suggestions),
    followed,
    suggestions: Object.fromEntries(followKeys.map((k) => [k, saved[k]?.si])),
    previewed,
    seatingKept: seatingKeptOf(seated, suggestions),
    gunMass: gunFromFirearm.current && !!firearmRef,
  })
  /** What the user changed over the records, with each record's value; the one source of the marks and resets. */
  const changes = changedFromRecord(
    fieldValues,
    recordValuesOf({
      defaults,
      origin,
      bullet: recordBulletValues(bulletRecord),
      specs: spec.record,
      suggestions,
      seatingOwnsVolume: seatingOwnsVolume(seated),
      firearmMass: gun?.data.firearmMass,
    }),
    given,
  )
  /** Gives the changed values among `keys` their record's, default or seated value again; how many it reset. */
  const resetKeys = (keys: readonly string[]) => {
    const off = offSeating.filter((k) => keys.includes(k))
    const barrel = keys.includes('barrel')
    const records = resetToRecord(keys, {
      changes,
      system,
      bulletKeys: new Set(bulletFields.map((s) => s.key)),
      specKeys: new Set(specValueKeys),
      baseChanged,
      toDefault: (k) => resetsToDefault(k, suggestions, origin),
      restoreDefault: (back) => setDefaulted((s) => new Set([...s, ...back])),
      setField: form.setFieldValue,
      clearError: form.clearFieldError,
      unsetTypedBullet: (drop) =>
        setTypedBullet((f) => Object.fromEntries(Object.entries(f).filter(([k]) => !drop.includes(k)))),
      unsetTypedSpec: spec.unset,
      follow: (add) => setFollowed((f) => new Set([...f, ...add])),
      setGunWeight: (v) => {
        gunFromFirearm.current = true
        setGunFields({ firearmMass: v })
      },
    })
    for (const k of off) takeSeated(k)
    if (barrel) {
      setBarrelResets((c) => c + 1)
      setPreviewInitial(withoutBarrel)
    }
    const n = records + off.filter((k) => changes[k] === undefined).length + (barrel && seated.barrelTyped ? 1 : 0)
    if (n > 0) {
      markChanged()
      setReplaced(undefined)
      untype(keys)
    }
    return n
  }
  /** Notes that a record pick replaces the changed values among `keys` of the card. */
  const noteReplaced = (panel: InputPanel, keys: readonly string[] = cardKeys[panel]) => {
    const count = changedCount(panel, keys, changes, baseChanged)
    setReplaced(count > 0 ? { panel, count } : undefined)
  }
  /** A new cartridge takes the Cartridge card's changed values: they follow the record again. */
  const dropCartridgeChanges = () => {
    const keys = changedFieldKeys(changes)
    noteReplaced('cartridge')
    // the cartridge's own specs: a typed bulk density belongs to the powder and stays
    spec.unset(['pmax', 'caseLength'])
    for (const k of keys) form.setFieldValue(k, emptyStep)
    setFollowed((f) => new Set([...f, ...keys.filter(isFollowKey)]))
  }
  /** The record pickers of the cards: each notes the changed values the new record replaces. */
  const pickBullet = (id: string) => {
    noteReplaced('bullet')
    return chooseBullet(id)
  }
  const pickDesign = (id: string) => {
    noteReplaced('bullet')
    chooseDesign(id)
  }
  const pickCartridge = (c: CartridgeChoice) => {
    if (c.id !== cartridge?.id) dropCartridgeChanges()
    chooseCartridge(c)
  }
  const pickCartridgeDesign = (id: string) => {
    dropCartridgeChanges()
    chooseCartridgeDesign(id)
  }
  const pickPowder = (id: string) => {
    noteReplaced('powder')
    spec.unset(['bulkDensity'])
    return choosePowder(id)
  }
  const pickPowderDesign = (id: string) => {
    noteReplaced('powder')
    spec.unset(['bulkDensity'])
    choosePowderDesign(id)
  }
  const pickFirearm = (id: string | null) => {
    const f = firearmList.find((r) => r.id === id)
    noteReplaced('firearm', [
      ...(f?.data.twist === undefined ? [] : ['twist']),
      ...(f?.data.firearmMass === undefined ? [] : ['firearmMass']),
    ])
    chooseFirearm(id)
  }
  // the measured capacity is a user record of its own, stored with the load (`storeLoad`); a reference asked for and not loaded stays until a capacity is typed or chosen
  const { measuredCapacity, capacityRef } = capacityRefsOf(
    cartridgeRef,
    measuredWaterCapacity,
    asked.capacity?.id,
    chosenCapacity,
    measuredShared.current,
  )
  /** Save's browser copy: the load with the capacity record it names. */
  const storeLoad = useCallback(
    async (record: UserRecord) => {
      const c = measuredCapacity
      // the strings mapped to a charge name this load
      const ref = userRef(record.id)
      const attached = sessionsNow.current.map((s) => attachLoad(s, ref))
      const changed = attached.filter((s, i) => s !== sessionsNow.current[i])
      // a session another tab added to the stored load since this one opened it stays
      const stored = await storedRecord(record.id).catch(() => undefined)
      const merged = withStoredRecords(
        withStoredSessions(record, stored, openedRefs.current),
        stored,
        openedLadder.current,
      )
      await putRecords([...(c ? [capacityRecord(c.cartridge, c.m3, new Date(), c.origin)] : []), ...changed, merged])
      // a session another tab added stays unknown here, so every Save keeps it until the load is opened again
      openedRefs.current = record.kind === 'load' ? (record.data.sessions ?? []) : []
      const savedLadder = merged.kind === 'load' ? (merged.data.ladderRecords ?? []) : []
      openedLadder.current = savedLadder
      // a step another tab linked shows here too, so an edit of that step keeps it
      if (merged !== record && record.kind === 'load') {
        const sent = JSON.stringify(record.data.ladderRecords ?? [])
        setLadderRecords((rs) => (JSON.stringify(rs) === sent ? savedLadder : rs))
      }
      // edits made while the store wrote are kept; the strings they mapped name the load too
      const latest = sessionsNow.current.map((s) => attachLoad(s, ref))
      const late = latest.filter((s, i) => s !== sessionsNow.current[i])
      sessionsNow.current = latest
      setSessionsState(latest)
      if (late.length > 0) await putRecords(late)
      return true
    },
    [measuredCapacity],
  )
  const firearmData: Firearm | undefined = firearms.find((f) => f.id === firearm)?.data
  const effective = effectiveSnapshots(sessionRefs, snapshots, {
    lots,
    seating: storedSeating(seating),
    roundCount: firearmData?.roundCount,
  })
  useCommit(snapshotsNow, effective)
  const noteList = notesOf(sessionRefs, effective, chronoSessions, fieldValues.charge, firearmData?.noteAtRoundCount)
  const sessionNames = Object.fromEntries(chronoSessions.map((r) => [sessionRef(r.id), r.name]))
  const noteKey = JSON.stringify([lots, noteList, sessionNames])
  const loadNotes = useMemo<LoadNotesState>(
    () => ({
      lots,
      setLots,
      notes: noteList,
      sessionName: (ref) => sessionNames[ref] ?? t('a session of another browser'),
      dismiss: (session, rule) => setSnapshots((stored) => dismissed(stored, snapshotsNow.current, session, rule)),
    }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `noteKey` holds the values
    [noteKey, t],
  )
  const loadParts: LoadParts = {
    lots,
    snapshots: effective,
    values: fieldValues,
    given,
    fromDefault: savedFromDefault(followed, suggestions, openedUnmarked, typed),
    cartridge: cartridgeRef,
    firearm: firearmRef,
    bullet: bulletRef,
    powder: powderRef,
    notes,
    capacity: capacityRef,
    caseRecord: caseRecordRef(chosenOwnCase, chosenCase),
    primerRecord: catalogueRefIn(primerChoice),
    seating,
    ladder: ladderPartOf(ladderSteps, ladderKind, activeStep.si, direction),
    bulletBase: savedBaseType,
    barrelLength: barrelNow.saved,
    sessions: sessionRefs,
    powders: powderTab.saved,
    ladderRecords,
  }
  const loadFile = toLoad(loadParts)
  // the file for the API: every value of the moment typed, the design's Pmax among them, the catalogue records only, and the cartridge design the file carries
  const apiFile = toApiLoad(
    { ...loadParts, values: { ...fieldValues, pmax: shownPmax } },
    {
      cartridge: apiCartridgeRef(cartridge, cartridgeDesign),
      bullet: refOf(bullet),
      powder: refOf(powder),
    },
  )
  const apiRecords = useCallback(
    (record: Extract<UserRecord, { kind: 'load' }>) => apiFileRecords(record, cartridgeDesign),
    [cartridgeDesign],
  )
  // the File menu's props stay the same objects while the load is unchanged, so its memo holds and its window listeners keep no earlier render, and so no earlier result, alive
  const fileKey = JSON.stringify(loadFile)
  const fileData = useMemo(() => JSON.parse(fileKey) as Load, [fileKey])
  const apiKey = JSON.stringify(apiFile)
  const apiData = useMemo(() => JSON.parse(apiKey) as Load, [apiKey])
  /** A followed field's default or firearm value while it is the field's value; the seating owns the volume once a bullet is seated. */
  const defaultOf = (key: string) => {
    const k = followKeys.find((x) => x === key)
    if (!k || !followed.has(k) || (k === 'volume' && seatingOwnsVolume(seated))) return
    const given = suggestions[k]
    return given && fields[key]?.si === given.si ? given : undefined
  }
  const seatedSources = seatedSourcesOf(
    { seated, barrelDefault: suggestions.barrelLength, cartridge, design: cartridgeDesign, system },
    t,
  )
  const suggestionKey = JSON.stringify(followKeys.map((k) => suggestions[k]?.si))
  const seatedVolume = seatingOwnsVolume(seated)
  // a followed field takes its default when it changes; what was typed is not in `followed`
  useEffect(() => {
    const writes = followWrites({
      followed,
      seatedVolume: seatingOwnsVolume(seatedNow.current),
      now: form.getValues(),
      suggestions,
      written: written.current,
      system,
    })
    if (writes.length > 0)
      keepClean(true, () => {
        for (const [k, value] of writes) {
          form.setFieldValue(k, value)
          form.clearFieldError(k)
        }
      })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on a change of a default or of what follows
  }, [suggestionKey, followed, seatedVolume])
  // once the opened load's records (and without a known barrel its cartridge record) have arrived, a start pressure it saved as a default, or one equal to the default of the earlier rule (saved before the mark), follows the current rule; one it did not save says what it moved from
  useEffect(() => {
    const opened = openedStart.current
    if (!opened) return
    const pending = startRecordsPending({
      asked,
      firearmPending: firearm !== undefined && !firearmsRead,
      barrelKnown: barrelNow.typed || baseSuggestions.barrelLength?.fromFirearm === true,
      cartridge: cartridge?.id,
      read: [groove?.id, grooveFailed],
    })
    if (pending) return
    openedStart.current = undefined
    const current = suggestions.startPressure
    if (!current || typed.has('startPressure')) return
    const move = openedStartMove({
      opened,
      si: fields.startPressure?.si,
      current: current.si,
      barrel: barrelNow.barrel ?? baseSuggestions.barrelLength?.si,
      barrelTyped: barrelNow.typed,
      barrelDefault: baseSuggestions.barrelLength,
      construction: bulletRecord?.construction,
      settings: defaults.startPressure,
      fittedPowder: fittedAtDefaultStart(powder),
      recordStart: origin?.startPressure !== undefined,
    })
    if (move.follow) setFollowed((s) => followingStart(s, true))
    if (move.was === undefined) return
    const was = withUnit('pressure', system, move.was)
    const now = withUnit('pressure', system, current.si)
    const say: LinguiSay = (t) =>
      t('The start pressure {was} was the default of an earlier rule: it now follows the current one, {now}.', {
        was,
        now,
      })
    startMoved.current = { say, si: current.si }
    setStatus({ say })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per opened load, when its records, the firearm library and the cartridge record have arrived
  }, [asked, firearm, firearmsRead, opens, groove, grooveFailed])
  const [dragModel] = useDragModel()
  const bc = bcOf(bulletNow, dragModel)
  // the defaults line reads this render's values, as a run pressed now would
  const untyped = untypedRowsOf(
    { seated, fields, previewed },
    runSeatingOf({ seated, fields, previewed }).fromSeating,
    {
      cartridge,
      design: cartridgeDesign,
      bulletRecord,
      fittedPowder: fittedAtDefaultStart(powder),
      baseSuggestions,
      followed,
      suggestions,
      defaulted,
      typed,
      defaults,
      system,
    },
    t,
  )

  const fresh = isFresh({
    chosen: [cartridge, cartridgeDesign, bullet, bulletDesign, powder, powderDesign, outcome],
    byHand,
    ladderRecords,
    fields,
    defaulted,
  })
  const has = (keys: readonly string[]) => keys.every((k) => fields[k]?.si !== undefined)
  const todo = todoOf({
    cartridge,
    cartridgeDesign,
    bulletLabel,
    bulletDesign,
    powderLabel,
    has,
    lengthNeeded: lengthNeeded !== undefined,
    cartridgeNeeded: cartridgeNeeded !== undefined,
    t,
  })
  const next = todo.findIndex((s) => !s.done)
  const nextPanel = outcome ? undefined : nextPanelOf(next, has(['volume']))

  const recordBore = recordBoreOf({
    fields,
    powder,
    cartridge,
    groove,
    qUsed,
    grooveM,
    bulletLength,
  })

  const bulletNote = bulletNoteOf(clearedBullet, bulletValues.bulletDiameter, gunData, {
    system,
    siLength,
    t,
    cartridge,
  })

  const recordLink = recordLinkOf({
    asked,
    bullet,
    powder,
    names,
    recordBore,
    linkedBullet,
    linkedPowder,
  })

  const shownPending = useLateRun(pending)
  return {
    powderTab,
    refusals,
    allDiameters,
    bc,
    untyped,
    bulletNow,
    bulletRecord,
    bulletValues,
    lengthAsked,
    lengthNeeded,
    capacityError: capacityErrorOf(capacityAsked, cartridgeNeeded, t),
    bulletBaseType,
    baseChanged,
    typedBulletFields,
    setTypedBullet,
    specs: spec.values,
    recordSpecs: spec.record,
    burnless,
    caseLengthBrass,
    typedSpecFields: spec.typed,
    setTypedSpec: spec.setTyped,
    bulletFit,
    bulletParams,
    describeBullet,
    bulletSize,
    bulletLabel,
    powderLabel,
    fresh,
    mmText,
    siLength,
    nextPanel,
    pmax,
    yourPmax,
    changes,
    resetKeys,
    replaced,
    pickBullet,
    pickDesign,
    pickCartridge,
    pickCartridgeDesign,
    pickPowder,
    pickPowderDesign,
    pickFirearm,
    shown,
    specValue,
    todo,
    asNewLoad,
    bullet,
    bulletDesign,
    bulletNote,
    cartridge,
    cartridgeDesign,
    cartridgeDesigns,
    chooseCartridgeDesign,
    designLoad,
    changed,
    chartSlot,
    chartView,
    choice,
    chooseBullet,
    chooseCartridge,
    chooseDesign,
    chooseFirearm,
    applyCharge,
    choosePowder,
    defaulted,
    defaultOf,
    grooveDiameter: grooveM,
    cartridgeBoreArea: qUsed,
    defaults,
    designs,
    direction,
    fields,
    figureView,
    figureTab,
    setFigureTab,
    apiData,
    apiRecords,
    fileData,
    fileMenu,
    generated,
    customName,
    name,
    nameSay,
    fullName: fullNameSay(t),
    fullNameSay,
    /** Records of an opened load still on their way: the generated name reads them. */
    recordsPending: Object.values(asked).some((r) => r && !r.failed),
    setCustomName,
    firearm,
    firearmGone,
    firearmList,
    firearms,
    follow,
    form,
    gunWeight,
    gunWeightUsed,
    setGunWeight,
    framed,
    groove,
    inputs,
    ladder,
    ladderError,
    ladderKind,
    ladderSteps,
    loadRequest,
    markChanged,
    measured,
    measuredFor,
    notes,
    chronoSessions,
    onOpenFile,
    onStored,
    opened,
    origin,
    outcome,
    baseline,
    keepBaseline,
    measuredWaterCapacity,
    capacityId: chosenCapacity,
    setCapacityChoice: chooseCapacity,
    caseId: chosenCase,
    setCaseChoice: chooseCase,
    primerId: primerChoice,
    primerDefault: primerDefaultOf(cartridge, groove),
    standIns,
    setPrimerChoice,
    ownCases: cartridgeCases,
    ownCaseId: chosenOwnCase,
    chooseOwnCase,
    storeLoad,
    pending: shownPending,
    powder: chosenPowder,
    powderDesign,
    powderDesigns: powderDesignList,
    choosePowderDesign,
    previewInitial,
    previewed,
    printMedia,
    printing,
    setPrinting,
    edits,
    readDesigns,
    reset,
    restoreResult,
    putLinked,
    newLoadWith,
    run,
    searchKey,
    seated,
    offSeating,
    barrelResets,
    editBarrel,
    seatedSources,
    seatAt,
    seating,
    select,
    setAllDiameters,
    setBulletDesign,
    setByHand,
    setChartView,
    setDefaulted,
    setFollowed,
    markTyped,
    setDirection,
    setFigureView,
    setLadder,
    setLadderError,
    setLadderKind,
    setSeatAt,
    setSeatStep,
    setTempStep,
    seatingBlock: seatingBlock?.(t, i18n),
    seatStep,
    tempStep,
    setLadderSteps,
    setMeasured,
    typeMeasured,
    setMeasuredFor,
    seatingSlots,
    slotRefs,
    recordBore,
    recordLink,
    linkedBullet,
    linkedPowder,
    setNotes,
    ladderRecords,
    setLadderRecords,
    ladderOpened: openedLadder,
    setChronoSessions,
    manufacturerRef,
    manufacturerName: manufacturers.nameOf,
    loadNotes,
    sessionRefCount: sessionRefs.length,
    handOffTune,
    focusField,
    tuneHeld: tuneHeldOf(asked, cartridge, groove, grooveFailed),
    setSeen,
    setStepsDraft,
    setTab,
    showChart,
    sight,
    suggestions,
    status: statusLineOf(status, outcome, system, t, i18n),
    stepError,
    stepsDraft,
    storedTick,
    system,
    tab,
    trajectory,
    unresolved,
    cartridgeNote,
    dropped,
    workspace,
  }
}

export type UseWorkbenchStateResult = ReturnType<typeof useWorkbenchState>
