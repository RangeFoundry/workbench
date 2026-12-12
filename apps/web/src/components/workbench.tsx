import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { Button, Indicator, Menu, UnstyledButton } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { spotlight } from '@mantine/spotlight'
import { bulletWindow } from '@rangefoundry/ballistics'
import { savedLoad, toSi } from '@rangefoundry/schema'
import { Ellipsis, Play, Printer, Search as SearchIcon, Signpost } from 'lucide-react'
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { flushSync } from 'react-dom'
import { buildTag } from '@/platform/build-env.ts'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { formatNumber, localizeNumber, plainNumber } from '../i18n/number.ts'
import { msg, type Translator } from '../i18n/translate.ts'
import type { InteriorResponse } from '../lib/api-types.ts'
import { summaryFitSource } from '../lib/bullet-fit.ts'
import { classifyPowder, typedBurn } from '../lib/burn-rate.ts'
import { translateMessage } from '../lib/core-messages.ts'
import { localDay } from '../lib/dates.ts'
import { siValues, specText } from '../lib/field-spec.ts'
import { activeClick } from '../lib/firearm.ts'
import { interiorFields } from '../lib/interior-input.ts'
import { type Attach, attached, type StepKey, withRecord } from '../lib/ladder-records.ts'
import { limitShare } from '../lib/limit-text.ts'
import { lotsLine } from '../lib/load-notes.ts'
import { sampler } from '../lib/playback.ts'
import { powderDesignNote } from '../lib/powder-designs.ts'
import { loadFitMark } from '../lib/powder-record.ts'
import { printedField, printedValue } from '../lib/print-format.ts'
import type { PrintChoice } from '../lib/print-sections.ts'
import { inputsQuery, withRecordValues, withTab } from '../lib/query.ts'
import { seatingLengthName } from '../lib/seating-ladder.ts'
import { shortcutAriaKeys, shortcutLabel, shortcuts } from '../lib/shortcuts.ts'
import { userBulletRows, userRecordId } from '../lib/sources.ts'
import { mmLength, shownLength, type UnitSystem, withUnit } from '../lib/units.ts'
import { readAutoRun, subscribeAutoRun } from '../lib/workbench-defaults.ts'
import englishMessages from '../locales/en/components/workbench.json' with { type: 'json' }
import { OpenRangeTarget, type UsedKind } from '../platform/page-host.tsx'
import { BarrelTable } from './barrel-length.tsx'
import type { ChargeTargetDialog } from './charge-target-dialog.tsx'
import { FileMenu } from './file-menu.tsx'
import { focusBack, focusIfLost } from './focus-back.ts'
import { preloadInteriorChart } from './lazy-chart.tsx'
import { LoadSheets, printSheets } from './load-sheets.tsx'
import { LoadTabs, loadPanelId, loadTabId } from './load-tabs.tsx'
import { LotChartBlock, preloadLotChart } from './lot-rows.tsx'
import { PageBar } from './page-bar.tsx'
import { PrintReport } from './print-report.tsx'
import { PrintSectionItems, usePrintChoice } from './print-sections.tsx'
import { useReportOptions } from './report-host.ts'
import { SavedLoads, useExportReminder } from './saved-loads.tsx'
import type { ScanLabelDialog } from './scan-label-dialog.tsx'
import { useShortcuts } from './shortcuts.tsx'
import { useSidePane } from './side-pane.tsx'
import { SimulationNotice } from './simulation-notice.tsx'
import { stepKeyAt } from './step-record.tsx'
import { useTour } from './tour-button.tsx'
import { untypedLines, untypedTitle } from './untyped-values.tsx'
import { useBarrelStudy } from './use-barrel-study.ts'
import { useLoadTabs } from './use-load-tabs.ts'
import { useLotRows } from './use-lot-rows.ts'
import { useManufacturerNames } from './use-manufacturer-names.ts'
import { useWorkbenchState } from './use-workbench-load.ts'
import {
  ChargeTargetOpen,
  InputEcho,
  LoadContext,
  ResultContext,
  type ResultState,
  useResult,
} from './workbench-context.ts'
import { emptyStep, InputCards, modelFields, powderMoreFields, StartCard } from './workbench-inputs.tsx'
import {
  derived,
  type Outcome,
  resultNotes,
  type ShownStep,
  selectedLabel,
  selectedMain,
  shownSteps,
  singleCharge,
  volumeNoteText,
  warningLines,
} from './workbench-outcome.ts'
import { RangeView } from './workbench-range.tsx'
import { LadderTable, LimitsView, ladderName, Readouts, refusalOf } from './workbench-readouts.tsx'
import { InspectorBurnFigure, ResultsArea } from './workbench-results.tsx'
import { WorkbenchSearch } from './workbench-search.tsx'
import { Toolbar, useCopyLink, Workspace } from './workspace.tsx'

loadEnglish(englishMessages)

/** The model parameters the typed burn law reads. */
const burnKeys = ['vivacity', 'exponent', 'referencePressure', 'formA', 'formM', 'formQ', 'formZ1']

type OkOutcome = Extract<Outcome, { kind: 'ok' }>
type Load = ReturnType<typeof useWorkbenchState>
type PrintRows = [string, string | undefined][]

type Translate = Translator['t']

/** COAL or CBTO of the run; the one the bullet was seated by is "set", the other "derived". */
function seatingRow(
  k: 'overallLength' | 'baseToOgive',
  ok: OkOutcome | undefined,
  system: UnitSystem,
  t: Translate,
): [string, string | undefined] {
  const name = seatingLengthName[k]
  const runSeated = ok?.printed.seated
  // a seating ladder's shown step has its own length of the one it seats by; the other is not derived
  const stepSeating = ok?.ladder.kind === 'seating' ? ok.steps[ok.selected]?.seating : undefined
  if (stepSeating)
    return [
      name,
      k === (ok?.ladder.seatingBy ?? 'overallLength')
        ? t('{value}, set', { value: printedValue('length', system, stepSeating.value) })
        : undefined,
    ]
  const v = runSeated?.[k]
  // a seated bullet without a base-to-ogive prints why CBTO is missing
  if (v === undefined) return [name, runSeated?.mode ? t('needs the bullet base-to-ogive') : undefined]
  const value = printedValue('length', system, v)
  if (!runSeated?.mode) return [name, value]
  return [name, runSeated.mode === k ? t('{value}, set', { value }) : t('{value}, derived', { value })]
}

const seatingRowsOf = (ok: OkOutcome | undefined, system: UnitSystem, t: Translate) =>
  (['overallLength', 'baseToOgive'] as const).map((k) => seatingRow(k, ok, system, t))

/** A field as the print shows it: its label and its value with the unit; none while empty. */
function printRow(load: Load, key: string, t: Translate, i18n: I18n): [string, string | undefined] {
  const spec = interiorFields.find((f) => f.key === key)
  return [spec ? specText(spec.label, i18n) : key, spec && printedField(spec.quantity, load.system, load.fields[key])]
}

function cartridgePrintRows(load: Load, ok: OkOutcome | undefined, seatingRows: PrintRows, t: Translate, i18n: I18n) {
  const { system, cartridge, cartridgeDesign, pmax, yourPmax, siLength, specs } = load
  const { measuredFor, measured, typedSpecFields } = load
  const depth = ok?.printed.seated?.depth
  return [
    [t('Cartridge'), cartridge?.name ?? (cartridgeDesign && t('{name} (user design)', { name: cartridgeDesign.name }))],
    [
      yourPmax === undefined ? t('CIP Pmax') : t('Pmax, typed'),
      pmax === undefined ? undefined : withUnit('pressure', system, toSi('pressure', pmax)),
    ],
    [
      typedSpecFields.caseLength?.si ? t('Case length L3, typed') : t('Case length, CIP L3'),
      siLength(specs.caseLength),
    ],
    printRow(load, 'volume', t, i18n),
    printRow(load, 'boreDiameter', t, i18n),
    printRow(load, 'boreArea', t, i18n),
    [
      t('Case capacity (H₂O), measured'),
      measuredFor === cartridge?.id && measured.measuredWaterCapacity?.si !== undefined
        ? `${localizeNumber(measured.measuredWaterCapacity.text)} ${system.capacity.symbol}`
        : undefined,
    ],
    ...seatingRows,
    [t('Seating depth'), depth === undefined ? undefined : printedValue('length', system, depth)],
  ] as PrintRows
}

function bulletPrintRows(load: Load, t: Translate, i18n: I18n): PrintRows {
  const { bulletLabel, bulletDesign, bulletValues, bc, system, typedBulletFields } = load
  // a typed value prints as typed (.30857 in); a record's with the field's decimals
  const length = (key: 'bulletDiameter' | 'bulletLength') => {
    const si = bulletValues[key]
    if (si === undefined) return
    const typed = typedBulletFields[key]
    return typed?.si === si ? printedField('length', system, typed) : printedValue('length', system, si)
  }
  return [
    [t('Bullet'), bulletLabel ?? bulletDesign?.name],
    [t('Diameter'), length('bulletDiameter')],
    [t('Length'), length('bulletLength')],
    [t('Ballistic coefficient'), bc && `${bc.dragModel} ${plainNumber(bc.value)}`],
    printRow(load, 'bulletMass', t, i18n),
  ]
}

/** What a ladder's direction is called in the print's sentence about it. */
const directionWords = {
  up: msg('upward'),
  down: msg('downward'),
  around: msg('around the main charge'),
} as const

/** The ladder as the print words it: its kind, steps, direction and step size. */
function ladderPrintText(load: Load, t: Translate) {
  const { ladderSteps, ladderKind, seatAt, direction, seatStep, tempStep, ladder, system } = load
  if (ladderSteps <= 1) return
  const kind = {
    seating: { step: seatStep.seatStep?.text, unit: system.length.symbol },
    temperature: { step: tempStep.tempStep?.text, unit: system.temperatureDifference.symbol },
    charge: { step: ladder.ladderStep?.text, unit: system.charge.symbol },
  }[ladderKind === 'seating' || ladderKind === 'temperature' ? ladderKind : 'charge']
  if (!kind.step) return
  const values = {
    count: ladderSteps,
    direction: t(directionWords[direction]),
    step: localizeNumber(kind.step),
    unit: kind.unit,
  }
  if (ladderKind === 'seating')
    return t('{count} {name} values, {direction}, {step} {unit} apart', {
      ...values,
      name: seatAt ? seatingLengthName[seatAt.lengthKind] : t('seating'),
    })
  if (ladderKind === 'temperature') return t('{count} powder temperatures, {direction}, {step} {unit} apart', values)
  return t('{count} charges, {direction}, {step} {unit} apart', values)
}

function powderPrintRows(load: Load, runTemperature: string | undefined, t: Translate, i18n: I18n): PrintRows {
  const { powderDesign, origin, fields, system } = load
  const mark = loadFitMark(powderDesign, origin, siValues(fields), system, (day) => day, i18n)
  const name = load.powderLabel ?? ''
  return [
    [
      t('Powder'),
      powderDesign
        ? mark
          ? t('{name} (user design), {mark}', { name, mark })
          : t('{name} (user design)', { name })
        : load.powderLabel,
    ],
    printRow(load, 'charge', t, i18n),
    [t('Powder temperature'), runTemperature],
    [t('Ladder'), ladderPrintText(load, t)],
    ...modelFields.map((k) => printRow(load, k, t, i18n)),
    ...powderMoreFields.map((k) => printRow(load, k, t, i18n)),
  ]
}

function gunPrintRows(load: Load, ok: OkOutcome | undefined, t: Translate, i18n: I18n): PrintRows {
  const { system, gunWeightUsed } = load
  const barrel = ok?.printed.seated?.barrel
  return [
    [t('Firearm'), ok?.printed.firearm],
    [t('Barrel length'), barrel === undefined ? undefined : withUnit('barrelLength', system, barrel)],
    printRow(load, 'travel', t, i18n),
    printRow(load, 'twist', t, i18n),
    [
      t('Gun weight'),
      gunWeightUsed.si === undefined ? undefined : `${localizeNumber(gunWeightUsed.text)} ${system.firearmMass.symbol}`,
    ],
  ]
}

/** The inputs of the print, in groups of rows. */
function printGroupsOf(
  load: Load,
  ok: OkOutcome | undefined,
  seatingRows: PrintRows,
  runTemperature: string | undefined,
  t: Translate,
  i18n: I18n,
): [string, PrintRows][] {
  return [
    [t('Cartridge'), cartridgePrintRows(load, ok, seatingRows, t, i18n)],
    [t('Bullet'), bulletPrintRows(load, t, i18n)],
    [t('Powder and charge'), powderPrintRows(load, runTemperature, t, i18n)],
    [t('Gun and barrel'), gunPrintRows(load, ok, t, i18n)],
  ]
}

type ReportProps = {
  ok: OkOutcome
  chartSlot: Load['chartSlot']
  steps: ShownStep[]
  ladderTable: ReactNode
  lot: ReturnType<typeof useLotRows>
  barrel: ReturnType<typeof useBarrelStudy>
  barrelError: string | undefined
  notes: string
  system: UnitSystem
  loadTitle: string
  stale: boolean
  fromDesign: string | undefined
  approximate: string | undefined
  untyped: ReturnType<typeof untypedLines>
  printGroups: [string, PrintRows][]
  stepValue: (s: ShownStep) => string
  warnings: ReturnType<typeof warningLines> | undefined
  /** The sections the reader chose to print (the chart: `usePrintChoice`'s print rule). */
  sections: PrintChoice
  /** The main charge as its field shows it, while the run is of that charge. */
  mainCharge?: string | undefined
  t: Translate
}

/** What follows the report's readouts: the ladder, the barrel length study, the limits and the notes. */
function ReportAfter({ ok, steps, ladderTable, lot, barrel, barrelError, notes, system, sections, t }: ReportProps) {
  const { i18n } = useLingui()
  const study =
    barrel.base === undefined ? (
      <p>{t('Needs a seated bullet in the cartridge figure.')}</p>
    ) : barrelError ? (
      <p>{t('Not computed: {reason}', { reason: barrelError })}</p>
    ) : (
      <BarrelTable study={barrel} system={system} />
    )
  return (
    <>
      {steps.length > 1 && sections.ladder && (
        <>
          <h2>{ladderName(ok, t)}</h2>
          {ladderTable}
          {lot.message && <p>{t('Lot rows failed: {message}', { message: translateMessage(lot.message, i18n) })}</p>}
          <LotChartBlock lot={lot} system={system} note={false} />
        </>
      )}
      {sections.barrel && (
        <>
          <h2>{t('Barrel length')}</h2>
          {study}
        </>
      )}
      {sections.limits && <LimitsView body={ok.body} printed />}
      {notes && sections.notes && (
        <>
          <h2>{t('Notes')}</h2>
          <p>{notes}</p>
        </>
      )}
    </>
  )
}

/** The charge field's text (37.04 gr) while the run's main charge is that value; none otherwise. */
function mainChargeText(load: Load, ok: OkOutcome | undefined) {
  const typed = load.fields.charge
  // the title is the main step's only: then the shown run is the main charge's
  const main = ok?.load.charge
  if (typed?.si === undefined || main === undefined) return
  return Math.abs(typed.si - main) <= 1e-9 * main ? printedField('charge', load.system, typed) : undefined
}

/** The print's result title of the main step: its charge, or the seating or temperature a ladder of those varies. */
const mainResultTitle = (ok: OkOutcome, value: string, t: Translate) =>
  singleCharge(ok)
    ? t('Result, {value}', { value: t('{label}, as entered', { label: value }) })
    : t('Result, charge as entered: {value}', { value })

/** The workbench's print view: the load, its inputs, the result, the warnings and what follows. */
function Report(props: ReportProps) {
  const { ok, chartSlot, steps, loadTitle, stale, fromDesign, approximate, untyped, printGroups } = props
  const { stepValue, warnings, system, sections, t } = props
  const shownStep = steps.find((s) => s.n - 1 === ok.selected) ?? steps[0]
  return (
    <PrintReport chartSlot={chartSlot} after={<ReportAfter {...props} />}>
      <h1>{loadTitle}</h1>
      <p className="report-sub">
        {t('Printed {date}', { date: localDay(new Date()) })}
        <span className="report-build"> · {buildTag}</span>.{stale && ` ${t('Inputs changed since this result.')}`}
        {fromDesign && ` ${fromDesign}`}
        {approximate && ` ${approximate}`}
      </p>
      <div className="report-inputs" hidden={!sections.inputs}>
        {printGroups.map(([title, rows]) => (
          <table key={title} className="sheet-table">
            <caption>{title}</caption>
            <tbody>
              {rows
                .filter((r): r is [string, string] => Boolean(r[1]))
                .map(([k, v]) => (
                  <tr key={k}>
                    <th scope="row">{k}</th>
                    <td>{v}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        ))}
      </div>
      {/* every value the run assumed, also when the inputs are not printed */}
      {untyped.length > 0 && (
        <table className="sheet-table">
          <caption>{untypedTitle(untyped.length, t)}</caption>
          <tbody>
            {untyped.map((l) => (
              <tr key={l.key}>
                <th scope="row">{l.label}</th>
                <td>{t('{value}: {source}', l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2>
        {steps.length > 1 && shownStep
          ? selectedMain(ok)
            ? mainResultTitle(ok, props.mainCharge ?? stepValue(shownStep), t)
            : t('Result, step {step}: {value}', {
                step: selectedLabel(ok),
                value: stepValue(shownStep),
              })
          : t('Result')}
      </h2>
      <Readouts ok={ok} system={system} stale={false} printed />
      {warnings && warnings.length > 0 && (
        <ul>
          {warnings.map((w) => (
            <li key={w.text}>{w.text}</li>
          ))}
        </ul>
      )}
    </PrintReport>
  )
}

/** The components of a load sheet: what the run was made of, as shown; empty ones left out. */
function sheetComponents(
  ok: OkOutcome,
  system: UnitSystem,
  seatingRows: PrintRows,
  runTemperature: string | undefined,
  charge: (kg: number) => string,
  lots: string | undefined,
  t: Translate,
) {
  const mass = withUnit('mass', system, ok.load.bullet.mass)
  return (
    [
      [t('Cartridge'), ok.identity.cartridge],
      [
        t('Bullet'),
        ok.identity.bullet
          ? t('{name}, {mass}', { name: ok.identity.bullet, mass })
          : t('no record, {mass} typed', { mass }),
      ],
      [t('Powder'), ok.identity.powder],
      ...seatingRows,
      // a seating or temperature ladder's charge is one for all steps; the other values are those of the shown step
      ...(singleCharge(ok) ? [[t('Charge'), charge(ok.load.charge)]] : []),
      [t('Usable case volume'), withUnit('capacity', system, ok.load.chamber.volume)],
      [t('Bullet travel'), shownLength('travel', system, ok.load.barrel.length)],
      [t('Firearm'), ok.printed.firearm],
      [t('Powder temperature'), runTemperature],
      [t('Lots'), lots],
    ] as PrintRows
  ).filter((r): r is [string, string] => Boolean(r[1]))
}

/** What the ladder varies besides the charge, for the load sheet's value column. */
const sheetBy = (ok: OkOutcome) =>
  ok.ladder.kind === 'seating'
    ? (ok.ladder.seatingBy ?? 'overallLength')
    : ok.ladder.kind === 'temperature'
      ? 'temperature'
      : undefined

/** One load sheet row per ladder step. */
function sheetSteps(
  steps: ShownStep[],
  system: UnitSystem,
  stepValue: (s: ShownStep) => string,
  velocity: (r: InteriorResponse['result']) => string,
) {
  return steps.map((s) => ({
    n: s.n,
    label: s.label,
    main: s.main,
    charge: stepValue(s),
    pressure:
      s.at &&
      `${withUnit('pressure', system, s.at.body.pressureRange.nominalPressure)} (${withUnit('pressure', system, s.at.body.pressureRange.lowPressure)} to ${withUnit('pressure', system, s.at.body.pressureRange.highPressure)})`,
    ofMax: s.d?.ofMax && `${formatNumber(s.d.ofMax.percent, 0)} %`,
    velocity: s.at && velocity(s.at.body.result),
    energy: s.at && withUnit('energy', system, s.at.body.result.muzzleEnergy),
    flag: s.flag,
  }))
}

/** The fields of a link: a ladder's step is the one of its kind. */
function linkFields(load: Load) {
  const { fields, ladderSteps, ladderKind, seatStep, tempStep, ladder } = load
  if (ladderSteps <= 1) return fields
  if (ladderKind === 'seating') return { ...fields, ladderStep: seatStep.seatStep ?? emptyStep }
  if (ladderKind === 'temperature') return { ...fields, ladderStep: tempStep.tempStep ?? emptyStep }
  return { ...fields, ...ladder }
}

/** The query of Copy link: the inputs, and the Trajectory tab's while it is open. */
function workbenchLinkQuery(load: Load) {
  const { choice, ladderSteps, ladderKind, direction, cartridge, recordLink, firearm } = load
  const { measuredWaterCapacity, seating, tab, trajectory, gunWeightUsed } = load
  const { typedBulletFields, typedSpecFields } = load
  const query = inputsQuery(
    choice.preset,
    { ...linkFields(load), ...typedBulletFields, ...typedSpecFields, firearmMass: gunWeightUsed },
    {
      cartridge: cartridge?.id,
      bullet: recordLink.bulletId,
      powder: recordLink.powderId,
      ladderSteps: ladderSteps > 1 ? String(ladderSteps) : undefined,
      ladderDirection: ladderSteps > 1 ? direction : undefined,
      ladderKind: ladderSteps > 1 && ladderKind !== 'charge' ? ladderKind : undefined,
      firearm,
      measuredWaterCapacity: measuredWaterCapacity === undefined ? undefined : String(measuredWaterCapacity),
      ...(seating && { [seating.by]: String(seating.value) }),
    },
  )
  // the records' values, for a deploy without them
  const full = withRecordValues(query, recordLink.values)
  // the open Trajectory tab travels with its inputs (`/trajectory` answers 404)
  const inputs = tab === 'trajectory' && trajectory.current?.query()
  return inputs ? withTab(full, 'trajectory', inputs) : full
}

/** The chart code once the cards show and the page is idle, so a result never waits for it and the start card loads none of it. */
function useIdlePreload(fresh: boolean) {
  useEffect(() => {
    if (fresh) return
    if (typeof requestIdleCallback === 'undefined') {
      const timer = setTimeout(preloadInteriorChart, 1000)
      return () => clearTimeout(timer)
    }
    const idle = requestIdleCallback(preloadInteriorChart, { timeout: 2000 })
    return () => cancelIdleCallback(idle)
  }, [fresh])
}

/** What a ladder step varies, as the strip and the table show it: its seating, its temperature, else its charge. */
function stepValueOf(s: ShownStep, system: UnitSystem) {
  if (s.seating) return withUnit('length', system, s.seating.value)
  if (s.temperature !== undefined) return withUnit('temperature', system, s.temperature)
  return withUnit('charge', system, s.charge)
}

/** The load of the shown result: cartridge, bullet, mass, powder with charge. */
function identityOf(
  ok: OkOutcome,
  bulletLabel: string | undefined,
  system: UnitSystem,
  charge: (kg: number) => string,
  t: Translator['t'],
) {
  return [
    ok.identity.cartridge ?? t('No cartridge'),
    // a run sent before the record arrived names the record chosen since
    ok.identity.bullet ?? bulletLabel ?? t('no bullet record'),
    withUnit('mass', system, ok.load.bullet.mass),
    t('{name} {amount}', {
      name: ok.identity.powder ?? t('powder parameters typed'),
      amount: charge(ok.load.charge),
    }),
  ]
}

/** Where the shown run starts, peaks and leaves the barrel on the burnt-fraction axis. */
function runMarksOf(r: InteriorResponse['result'] | undefined, t: Translator['t']) {
  if (!r) return
  const at = sampler(r.points)
  return [
    { z: at(r.shotStartTime).burntFraction, label: t('start') },
    { z: at(r.maxPressureTime).burntFraction, label: t('peak') },
    r.burnout ? { z: 1, label: t('burnout') } : { z: r.muzzleBurntFraction, label: t('muzzle') },
  ]
}

type PrintAsked = { key?: string | undefined; lot?: string | undefined; edits: number }

/** Prints once the longer runs have answered. */
function usePrintWhenReady({
  printAsked,
  setPrintAsked,
  barrel,
  lot,
  edits,
  setPrinting,
}: {
  printAsked: PrintAsked | undefined
  setPrintAsked: (asked: PrintAsked | undefined) => void
  barrel: ReturnType<typeof useBarrelStudy>
  lot: ReturnType<typeof useLotRows>
  edits: number
  setPrinting: (printing: boolean) => void
}) {
  // `print()` runs from a frame, not this effect: `flushSync` in the `beforeprint` handler does nothing inside a commit, and the print state must be in the document at the browser's snapshot; a new run, load, range or edit drops the request
  useEffect(() => {
    if (!printAsked) return
    if (printAsked.key !== barrel.key || printAsked.lot !== lot.key || printAsked.edits !== edits)
      return setPrintAsked(undefined)
    if (barrel.pending || lot.pending) return
    setPrinting(true)
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setPrintAsked(undefined)
        print()
        setPrinting(false)
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      setPrinting(false)
    }
  }, [printAsked, barrel.key, barrel.pending, lot.key, lot.pending, edits, setPrinting, setPrintAsked])
}

/** The result's state for a bar: not run, refused, stale or its time; the phone bar words it shorter. */
function resultStatus(
  outcome: Outcome | undefined,
  changed: boolean,
  phone: boolean,
  { t, i18n }: { t: Translator['t']; i18n: I18n },
) {
  // an edit since a refusal leaves it to the next run, as at the field
  const refused = changed ? undefined : refusalOf(outcome, t, i18n)
  if (refused) return refused.line
  const ok = outcome?.kind === 'ok' ? outcome : undefined
  if (!ok) return t('Not run')
  if (changed) return phone ? t('Inputs changed, result is old') : t('Inputs changed since this result')
  return t('Result of {time}', { time: ok.at })
}

/** The page bar's short result state; the sentence of `resultStatus` is its tooltip. */
function resultBrief(outcome: Outcome | undefined, changed: boolean, t: Translator['t']) {
  // a run that never reached the model is not run, as offline
  if (!changed && outcome?.kind === 'error' && outcome.status === 422) return t('Run refused')
  if (outcome?.kind !== 'ok') return t('Not run')
  return changed ? t('Inputs changed') : t('Result of {time}', { time: outcome.at })
}

/** The length of the longest text `resultBrief` gives: its span keeps that width, so the file status after it never moves. */
const briefLength = (ok: OkOutcome | undefined, t: Translator['t']) =>
  Math.max(
    ...[t('Not run'), t('Run refused'), t('Inputs changed'), t('Result of {time}', { time: ok?.at ?? '00:00:00' })].map(
      (text) => text.length,
    ),
  )

/** Ctrl+Enter, or Enter in a field of the inputs, from any control of the bar and the workspace runs. */
function frameKeyDown(inputs: Load['inputs'], run: Load['run']) {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || e.defaultPrevented) return
    const inField = e.target instanceof HTMLInputElement && inputs.current?.contains(e.target)
    if (e.ctrlKey || e.metaKey || inField) {
      e.preventDefault()
      run()
    }
  }
}

const replacedNote = /*i18n*/ {
  id: 'workbench.replacedNote',
  message: 'Not in the catalogue, the generic one of the cartridge is used: {list}.',
}

/** A draft the browser refused, what the File menu could not load and the cartridge an opened load lacks, as its note. */
function fileNote(
  drafted: boolean,
  unresolved: string[],
  dropped: string[],
  t: Translator['t'],
  cartridgeNote: string | undefined,
  replacedNote?: string,
) {
  return (
    [
      !drafted &&
        t('This browser did not keep the draft. Save keeps the load in this browser; Export to a file… writes it out.'),
      cartridgeNote,
      unresolved.length && t('Not loaded, kept in the file: {list}.', { list: unresolved.join(', ') }),
      dropped.length && t('Not a record id, left out: {list}.', { list: dropped.join(', ') }),
      replacedNote,
    ]
      .filter(Boolean)
      .join(' ') || undefined
  )
}

/** Steps to the adjacent valid ladder step in `dir`, when one exists. */
function stepAdjacent(
  ok: OkOutcome | undefined,
  steps: readonly { n: number; body?: unknown }[],
  dir: -1 | 1,
  select: (i: number) => void,
) {
  if (!ok || steps.length <= 1) return
  const valid = steps.flatMap((s) => (s.body ? [s.n - 1] : []))
  const pos = valid.indexOf(ok.selected)
  const target = pos >= 0 ? valid[pos + dir] : undefined
  if (target !== undefined) select(target)
}

/** The bar's rarer actions under More: Search (also its shortcut) and the tour; a dot marks More until the tour was opened once. */
function PageMore({ onSearch }: { onSearch: () => void }) {
  const { t } = useTranslation()
  const { seen, start, button } = useTour('workbench')
  return (
    <Indicator disabled={seen} size={8} offset={4}>
      {/* no focus placeholder: a menu holds only menu items (axe aria-required-children) */}
      <Menu position="bottom-end" withinPortal shadow="sm" withInitialFocusPlaceholder={false}>
        <Menu.Target>
          <Button
            ref={button}
            variant="default"
            className="bar-icon"
            leftSection={<Ellipsis size={18} aria-hidden="true" />}
            aria-label={t('More for this page')}
          >
            {t('More')}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item
            leftSection={<SearchIcon size={16} aria-hidden="true" />}
            rightSection={<kbd className="search-keys">{shortcutLabel('search')}</kbd>}
            aria-keyshortcuts={shortcutAriaKeys('search')}
            onClick={onSearch}
          >
            {t('Search')}
          </Menu.Item>
          <Menu.Item leftSection={<Signpost size={16} aria-hidden="true" />} onClick={() => void start()}>
            {t('Tour of this page')}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    </Indicator>
  )
}

/** The page bar's Print menu: the report and the load sheets. */
function PrintMenu({ ok, printReport }: { ok: OkOutcome | undefined; printReport: () => void }) {
  const { t } = useTranslation()
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <Button
          variant="default"
          className="bar-icon"
          title={t('Print')}
          leftSection={<Printer size={18} aria-hidden="true" />}
        >
          {t('Print')}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item disabled={!ok} onClick={printReport}>
          {t('Workbench report (also {keys})', { keys: shortcutLabel('print') })}
        </Menu.Item>
        <Menu.Item disabled={!ok} onClick={() => printSheets(false)}>
          {t('Load sheet: one page')}
        </Menu.Item>
        <Menu.Item disabled={!ok} onClick={() => printSheets(true)}>
          {t('Load sheet and a page per charge')}
        </Menu.Item>
        <PrintSectionItems />
      </Menu.Dropdown>
    </Menu>
  )
}

/** Whether Run automatically is currently switched on in Settings. */
const useAutoRun = () => useSyncExternalStore(subscribeAutoRun, readAutoRun, () => true)

/** Desktop page-bar Run button: hidden once a result exists while Run automatically is on, shown when off, before first run, or after an error. */
function BarRunButton({
  ok,
  stale,
  outcome,
  pending,
  run,
}: {
  ok: OkOutcome | undefined
  stale: boolean
  outcome: Outcome | undefined
  pending: boolean
  run: Load['run']
}) {
  const { t } = useTranslation()
  const autoRun = useAutoRun()
  if (autoRun && ok && !stale && outcome?.kind !== 'error') return null
  return (
    <Button
      className="bar-run"
      aria-label={t('Run simulation')}
      aria-keyshortcuts={shortcutAriaKeys('run')}
      loading={pending}
      loaderProps={{ type: 'dots' }}
      leftSection={<Play size={14} fill="currentColor" aria-hidden="true" />}
      title={t('Run simulation ({keys})', { keys: shortcutLabel('run') })}
      onClick={() => run()}
    >
      {t('Run')}
    </Button>
  )
}

/** Phone and tablet Run button, hidden once a live auto-run result is showing. */
function PhoneBarRun({
  outcome,
  ok,
  stale,
  pending,
  run,
  show,
}: {
  outcome: Outcome | undefined
  ok: OkOutcome | undefined
  stale: boolean
  pending: boolean
  run: Load['run']
  show: () => void
}) {
  const { t } = useTranslation()
  const autoRun = useAutoRun()
  if (autoRun && ok && !stale && outcome?.kind !== 'error') return null
  return (
    <Button
      className="bar-run-phone"
      aria-label={t('Run simulation')}
      loading={pending}
      loaderProps={{ type: 'dots' }}
      leftSection={<Play size={14} fill="currentColor" aria-hidden="true" />}
      onClick={() => {
        // a tablet shows the results below the inputs: the bar's readouts change in place
        if (run() && matchMedia('(width < 48em)').matches) show()
      }}
    >
      {t('Run')}
    </Button>
  )
}

/** The phone and tablet result footer: the simulation label, peak, share of Pmax, velocity and the refusal or first warning, which goes to its field, then Run. */
function PhoneBar({
  outcome,
  ok,
  changed,
  system,
  pending,
  run,
  show,
}: {
  outcome: Outcome | undefined
  ok: OkOutcome | undefined
  /** The inputs changed since the outcome shown. */
  changed: boolean
  system: UnitSystem
  pending: boolean
  run: Load['run']
  show: () => void
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { resultNotes, focusField } = useResult()
  const ofMax = ok && derived(ok, t).ofMax
  const warning = resultNotes?.find((n) => n.kind === 'warning')
  const stale = Boolean(ok && changed)
  const refused = changed ? undefined : refusalOf(outcome, t, i18n)
  const field = refused ? refused.field : !stale ? warning?.field : undefined
  const state = (
    <>
      <SimulationNotice screenOnly />
      {ok && (
        <span className="bar-values">
          {[
            withUnit('pressure', system, ok.body.pressureRange.nominalPressure),
            ofMax?.limit.pressure && limitShare(ofMax.limit, formatNumber(ofMax.percent, 0), t),
            withUnit('velocity', system, ok.body.result.muzzleVelocity),
          ]
            .filter(Boolean)
            .join(', ')}
        </span>
      )}
      {/* the refusal, the result's state while it is not current, else the first warning */}
      {refused ? (
        <span className="bar-warning">{refused.line}</span>
      ) : !ok || stale ? (
        <span className="bar-result" data-stale={stale || undefined}>
          {resultStatus(outcome, changed, true, { t, i18n })}
        </span>
      ) : (
        warning && <span className="bar-warning">{warning.line}</span>
      )}
    </>
  )
  return (
    <>
      {field ? (
        <UnstyledButton className="bar-state" title={t('Go to the field')} onClick={() => focusField(field)}>
          {state}
          <span className="visually-hidden">{t('Go to the field')}</span>
        </UnstyledButton>
      ) : (
        <span className="bar-state">{state}</span>
      )}
      <PhoneBarRun outcome={outcome} ok={ok} stale={stale} pending={pending} run={run} show={show} />
    </>
  )
}

type CommandArgs = {
  t: Translator['t']
  i18n: I18n
  run: Load['run']
  fileMenu: Load['fileMenu']
  ok: boolean
  printReport: () => void
  phone: boolean
  workspace: Load['workspace']
  openTarget: () => void
  openList: () => void
  openScan: () => void
  link: ReturnType<typeof useCopyLink>
  asNewLoad: Load['asNewLoad']
  reset: Load['reset']
}

/** The page bar's actions as search commands, with the shortcuts that exist. */
function searchCommands(a: CommandArgs) {
  const { t } = a
  return [
    { label: t('Run simulation'), run: () => a.run(), keys: shortcutLabel('run') },
    {
      label: a.i18n._(shortcuts.save.action),
      run: () => a.fileMenu.current?.save(),
      keys: shortcutLabel('save'),
    },
    {
      label: a.i18n._(shortcuts.open.action),
      run: () => a.fileMenu.current?.openFile(),
      keys: shortcutLabel('open'),
    },
    ...(a.ok
      ? [
          {
            label: a.i18n._(shortcuts.print.action),
            run: a.printReport,
            keys: shortcutLabel('print'),
          },
        ]
      : []),
    // the Range tab exists below 48em only
    ...(a.phone ? [{ label: t('Range tab'), run: () => a.workspace.current?.showRange() }] : []),
    { label: t('Charge for a target'), run: a.openTarget },
    { label: t('Saved loads'), run: a.openList },
    { label: t('Scan box label'), run: a.openScan },
    { label: t('Copy link'), run: a.link.copy },
    { label: t('Reset load'), run: a.asNewLoad(a.reset) },
  ]
}

/** A bullet chosen in the search: a design of this browser or a record. */
function chooseSearchedBullet(id: string, pickDesign: Load['pickDesign'], pickBullet: Load['pickBullet']) {
  const design = userRecordId(id)
  if (design) pickDesign(design)
  else void pickBullet(id)
}

/** The search's Bullets group heading: all diameters, or the ones the cartridge takes. */
function bulletsLabelOf(
  bulletFit: Load['bulletFit'],
  system: UnitSystem,
  cartridgeName: string | undefined,
  t: Translator['t'],
) {
  if (bulletFit === undefined) return t('Bullets, all diameters')
  return t('Bullets over {above}, up to {upTo} (CIP of {name})', {
    above: mmLength(system, bulletWindow(bulletFit).above),
    upTo: mmLength(system, bulletFit.g1),
    name: cartridgeName ?? '',
  })
}

/** Each requested once its tab was opened or a print asked for it, and the print request that waits for both. */
function useLongerRuns({
  ok,
  steps,
  system,
  tab,
  edits,
  setPrinting,
}: {
  ok: OkOutcome | undefined
  steps: ShownStep[]
  system: UnitSystem
  tab: Load['tab']
  edits: number
  setPrinting: (printing: boolean) => void
}) {
  // the longer run is requested once the tab was opened or a print asked for it
  const [printAsked, setPrintAsked] = useState<PrintAsked>()
  const [barrelWanted, setBarrelWanted] = useState(false)
  if (!barrelWanted && (tab === 'barrel' || printAsked)) setBarrelWanted(true)
  // a seating ladder's study is the shown step's: the longer run has one charge and one seating
  const barrel = useBarrelStudy({
    ok,
    steps: ok && singleCharge(ok) ? steps.filter((s) => s.n - 1 === ok.selected) : steps,
    system,
    enabled: barrelWanted,
  })
  // the lot rows are requested once the Ladder table was opened, the chart shows them or a print asked for them
  const [lotWanted, setLotWanted] = useState(false)
  const [lotShown, setLotShown] = useState(false)
  if (!lotWanted && (tab === 'ladder' || printAsked || lotShown)) {
    setLotWanted(true)
    preloadLotChart()
  }
  const lot = useLotRows({ ok, system, enabled: lotWanted })
  // one request at a time, tied to the longer run it waits for and to the inputs it was asked at
  const printReport = useCallback(
    () => setPrintAsked((asked) => asked ?? { key: barrel.key, lot: lot.key, edits }),
    [barrel.key, lot.key, edits],
  )
  usePrintWhenReady({ printAsked, setPrintAsked, barrel, lot, edits, setPrinting })
  return { barrel, lot, lotShown, setLotShown, printReport }
}

type PrintViewsProps = {
  load: Load
  ok: OkOutcome | undefined
  stale: boolean
  stepValue: (s: ShownStep) => string
  velocity: (r: InteriorResponse['result']) => string
  charge: (kg: number) => string
  lot: ReturnType<typeof useLotRows>
  barrel: ReturnType<typeof useBarrelStudy>
}

/** The report and the load sheets of the last run: print only, not on screen. */
function PrintViews({ load, ok, stale, stepValue, velocity, charge, lot, barrel }: PrintViewsProps) {
  const { system, chartSlot, notes } = load
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const sections = usePrintChoice()
  const steps = useMemo(() => shownSteps(ok, t), [ok, t])
  const warnings = useMemo(() => ok && warningLines(ok, system, t, i18n), [ok, system, t, i18n])
  const barrelError = barrel.errors && Object.values(barrel.errors).join(' ')
  /** The report's and the load sheets' title: cartridge, bullet and powder of the run. */
  const loadTitle = ok ? [ok.identity.cartridge, ok.identity.bullet, ok.identity.powder].filter(Boolean).join(', ') : ''
  const seatingRows = seatingRowsOf(ok, system, t)
  const runTemperature = ok && withUnit('temperature', system, ok.load.propellantTemperature)
  const approximate = volumeNoteText(ok, t)
  const untyped = ok ? untypedLines(ok.printed.untyped, system, i18n) : []
  /** The load sheets have no room for the sources: they name the fields, the report lists them. */
  const untypedNote =
    untyped.length > 0
      ? t('Values you did not type: {fields}.', { fields: untyped.map((l) => l.label).join(', ') })
      : undefined
  /** Said on every print and result that took values from a user cartridge design. */
  const fromDesign =
    [
      ok?.cartridgeDesign &&
        t('Case values from the user design {name}, not a catalogue record.', {
          name: ok.cartridgeDesign,
        }),
      ok?.powderDesign && powderDesignNote(ok.powderDesign, i18n),
    ]
      .filter(Boolean)
      .join(' ') || undefined
  const printGroups = printGroupsOf(load, ok, seatingRows, runTemperature, t, i18n)
  const ladderTable = (
    <LadderTable ok={ok} steps={steps} system={system} value={stepValue} velocity={velocity} lot={lot.rows} />
  )
  /** The workbench's print view: what Ctrl+P prints, no controls. */
  const report = ok && (
    <Report
      ok={ok}
      chartSlot={chartSlot}
      steps={steps}
      ladderTable={ladderTable}
      lot={lot}
      barrel={barrel}
      barrelError={barrelError}
      notes={notes}
      system={system}
      loadTitle={loadTitle}
      stale={stale}
      fromDesign={fromDesign}
      approximate={approximate}
      untyped={untyped}
      printGroups={printGroups}
      stepValue={stepValue}
      warnings={warnings}
      sections={sections}
      mainCharge={mainChargeText(load, ok)}
      t={t}
    />
  )
  /** The load sheets of the last run: what the run computed, as shown. */
  const sheets = ok && (
    <LoadSheets
      title={loadTitle}
      components={sheetComponents(ok, system, seatingRows, runTemperature, charge, lotsLine(load.loadNotes.lots, t), t)}
      note={[stale && t('Inputs changed since this result.'), fromDesign, approximate, untypedNote]
        .filter(Boolean)
        .join(' ')}
      by={sheetBy(ok)}
      steps={sheetSteps(steps, system, stepValue, velocity)}
    />
  )
  return (
    <>
      {sheets}
      {report}
    </>
  )
}

/** The charge ladder the Groups tab follows; none for a seating ladder or one step. */
function useGroupsLadder(load: Pick<Load, 'fields' | 'ladder' | 'ladderKind' | 'ladderSteps' | 'direction'>) {
  const { fields, ladder, ladderKind, ladderSteps, direction } = load
  const [chargeSi, stepSi] = [fields.charge?.si, ladder.ladderStep?.si]
  return useMemo(
    () =>
      ladderKind === 'charge' && ladderSteps > 1 && chargeSi !== undefined && stepSi !== undefined
        ? { charge: chargeSi, step: stepSi, steps: ladderSteps, direction }
        : undefined,
    [ladderKind, ladderSteps, chargeSi, stepSi, direction],
  )
}

/** The Trajectory tab's load: the run's muzzle velocity, the bullet, the twist and the sight. */
function useTrajectoryLoad(
  ok: OkOutcome | undefined,
  load: Pick<Load, 'bullet' | 'bulletValues' | 'fields' | 'sight'>,
) {
  const { bullet, bulletValues, fields, sight } = load
  const [muzzleVelocity, bulletId, twistSi] = [ok?.body.result.muzzleVelocity, bullet?.id, fields.twist?.si]
  const [sightHeight, zeroRange] = [sight?.sightHeight, sight?.zeroRange]
  const [zeroTemperature, zeroPressure, zeroHumidity, dragFactor, dragFactorSource] = [
    sight?.zeroTemperature,
    sight?.zeroPressure,
    sight?.zeroHumidity,
    sight?.dragFactor,
    sight?.dragFactorSource,
  ]
  return useMemo(
    () => ({
      muzzleVelocity,
      bullet: bulletId,
      // the tab fetches the record itself: it gets the values typed over it, and the mass
      bulletValues,
      twist: twistSi,
      sightHeight,
      zeroRange,
      zeroTemperature,
      zeroPressure,
      zeroHumidity,
      dragFactor,
      dragFactorSource,
    }),
    [
      muzzleVelocity,
      bulletId,
      bulletValues,
      twistSi,
      sightHeight,
      zeroRange,
      zeroTemperature,
      zeroPressure,
      zeroHumidity,
      dragFactor,
      dragFactorSource,
    ],
  )
}

/** The charge the inputs echo: the run's, else the typed one, else none. */
function chargeTextOf(ok: OkOutcome | undefined, shown: Load['shown'], system: UnitSystem, t: Translate) {
  return ok ? withUnit('charge', system, ok.load.charge) : (shown('charge', 'charge') ?? t('no charge'))
}

/** The load's name as far as Save counts it: the typed name, empty for a generated one. */
const customNameKey = (name: string | undefined) => (name?.trim() ? name : '')

/** The state lives in `useWorkbenchState`; the cards read it through `LoadContext`, the result side through `ResultContext`; the tabs after Results go in an aside from 88em. */
export function Workbench() {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const load = useWorkbenchState()
  const names = useManufacturerNames()
  const tabs = useLoadTabs(load)
  const reminder = useExportReminder()
  const [listOpen, setListOpen] = useState(false)
  const [targetOpen, setTargetOpen] = useState(false)
  const [TargetDialog, setTargetDialog] = useState<typeof ChargeTargetDialog>()
  // a plain import() on first open keeps the dialog out of the route's first load
  const openTarget = useCallback(
    () =>
      import('./charge-target-dialog.tsx').then((m) => {
        setTargetDialog(() => m.ChargeTargetDialog)
        setTargetOpen(true)
      }),
    [],
  )
  const [scanOpen, setScanOpen] = useState(false)
  const [ScanDialog, setScanDialog] = useState<typeof ScanLabelDialog>()
  const { changed: countChange } = reminder
  const { onStored } = load
  const stored = useCallback(() => {
    onStored()
    countChange()
  }, [onStored, countChange])
  const {
    asNewLoad,
    bulletValues,
    bulletLabel,
    cartridge,
    changed,
    chartView,
    pickBullet,
    pickCartridge,
    pickDesign,
    pickPowder,
    bulletFit,
    describeBullet,
    designs,
    fields,
    apiData,
    apiRecords,
    fileData,
    fileMenu,
    firearm,
    firearms,
    fresh,
    inputs,
    notes,
    ladderRecords,
    setLadderRecords,
    chronoSessions,
    edits,
    onOpenFile,
    opened,
    outcome,
    storeLoad,
    pending,
    powder,
    powderLabel,
    reset,
    run,
    select,
    setChartView,
    setNotes,
    setChronoSessions,
    manufacturerRef,
    manufacturerName,
    loadNotes,
    sessionRefCount,
    handOffTune,
    focusField,
    tuneHeld,
    baseline,
    keepBaseline,
    setPrinting,
    setSeen,
    setTab,
    showChart,
    shown,
    status,
    storedTick,
    system,
    tab,
    todo,
    trajectory,
    unresolved,
    cartridgeNote,
    dropped,
    workspace,
  } = load
  const designRows = useMemo(() => userBulletRows(designs), [designs])

  useIdlePreload(fresh)
  // the cards replace the start card and with it the button pressed; a saved load that opens by itself on arrival leaves the focus where it is
  const wasFresh = useRef(fresh)
  const startCardUsed = useRef(false)
  const markStartCardUsed = useCallback(() => {
    startCardUsed.current = true
  }, [])
  useEffect(() => {
    const replaced = wasFresh.current && !fresh
    wasFresh.current = fresh
    if (!replaced) return
    const used = startCardUsed.current
    startCardUsed.current = false
    if (used && document.activeElement === document.body)
      focusIfLost('.panel[data-next] :is(input, button)', '.panel-head :is(input, button)')
  }, [fresh])

  const ok = outcome?.kind === 'ok' ? outcome : undefined
  const stale = Boolean(ok && changed)
  const shownNotes = useMemo(
    () => ok && resultNotes(ok, warningLines(ok, system, t, i18n), system, t, i18n),
    [ok, system, t, i18n],
  )

  const chargeText = chargeTextOf(ok, shown, system, t)
  const charge = useCallback((kg: number) => withUnit('charge', system, kg), [system])
  const stepValue = useCallback((s: ShownStep) => stepValueOf(s, system), [system])
  const identity = useMemo(
    () => ok && identityOf(ok, bulletLabel, system, charge, t),
    [ok, bulletLabel, system, charge, t],
  )
  const velocity = useCallback(
    (r: InteriorResponse['result']) => withUnit('velocity', system, r.muzzleVelocity),
    [system],
  )
  const steps = useMemo(() => shownSteps(ok, t), [ok, t])
  const { barrel, lot, lotShown, setLotShown, printReport } = useLongerRuns({
    ok,
    steps,
    system,
    tab,
    edits,
    setPrinting,
  })

  // the result side's values, each the same object while a keystroke leaves it unchanged
  /** The chart's burn law: the powder record's fit, else the typed model parameters. */
  const typedKey = JSON.stringify(burnKeys.map((k) => fields[k]?.si ?? null))
  const burn = useMemo(() => {
    if (powder) return classifyPowder(powder, names)
    const typed = JSON.parse(typedKey) as (number | null)[]
    return typedBurn(Object.fromEntries(burnKeys.map((k, i) => [k, typed[i] ?? undefined])), i18n)
  }, [powder, names, typedKey, i18n])
  // by the result, not the outcome: the band and the cold peak that arrive later would redraw the chart and drop its tooltip
  const runResult = ok?.body.result
  const runMarks = useMemo(() => runMarksOf(runResult, t), [runResult, t])
  const todoKey = JSON.stringify(todo)
  const shownTodo = useMemo(() => JSON.parse(todoKey) as typeof todo, [todoKey])
  const optic = useMemo(() => activeClick(firearms.find((r) => r.id === firearm)), [firearms, firearm])
  const { bulletDiameter } = bulletValues
  // the File menu's id: set by Save and Open, which re-render the page
  const fileId = fileMenu.current?.id()
  const { groupLoadId } = tabs
  const ownFirearm = firearms.some((f) => f.id === firearm) ? firearm : undefined
  const tabItems = useRef(tabs.items)
  tabItems.current = tabs.items
  const otherLoads = useCallback(
    () =>
      tabItems.current.flatMap((x) =>
        !x.active && x.outcome?.kind === 'ok'
          ? [{ key: x.key, title: x.title, ok: x.outcome, records: x.records }]
          : [],
      ),
    [],
  )
  const result = useMemo<ResultState>(
    () => ({
      ok,
      outcome,
      identity,
      stale,
      resultNotes: shownNotes || undefined,
      focusField,
      system,
      todo: shownTodo,
      burn,
      powder,
      powderLabel,
      runMarks,
      steps,
      stepValue,
      velocity,
      select,
      tab,
      setTab,
      setSeen,
      opened,
      fileId,
      groupLoadId,
      storedTick,
      optic,
      bulletDiameter,
      trajectory,
      notes,
      setNotes,
      ladderRecords,
      setLadderRecords,
      otherLoads,
      chronoSessions,
      setChronoSessions,
      manufacturerRef,
      manufacturerName,
      loadNotes,
      sessionRefCount,
      ownFirearm,
      handOffTune,
      tuneHeld,
      baseline,
      keepBaseline,
      barrel,
      lot,
      lotShown,
      setLotShown,
      chartView,
      setChartView,
      showChart,
      status,
      pending,
    }),
    [
      ok,
      outcome,
      identity,
      stale,
      shownNotes,
      focusField,
      system,
      shownTodo,
      burn,
      powder,
      powderLabel,
      runMarks,
      steps,
      stepValue,
      velocity,
      select,
      tab,
      setTab,
      setSeen,
      opened,
      fileId,
      groupLoadId,
      storedTick,
      optic,
      bulletDiameter,
      trajectory,
      notes,
      setNotes,
      ladderRecords,
      setLadderRecords,
      otherLoads,
      chronoSessions,
      setChronoSessions,
      manufacturerRef,
      manufacturerName,
      loadNotes,
      sessionRefCount,
      ownFirearm,
      handOffTune,
      tuneHeld,
      baseline,
      keepBaseline,
      barrel,
      lot,
      lotShown,
      setLotShown,
      chartView,
      setChartView,
      showChart,
      status,
      pending,
    ],
  )
  const groupsLadder = useGroupsLadder(load)
  const trajectoryLoad = useTrajectoryLoad(ok, load)
  const echo = useMemo(() => ({ chargeText, groupsLadder, trajectoryLoad }), [chargeText, groupsLadder, trajectoryLoad])

  const linkQuery = () => workbenchLinkQuery(load)
  // the page bar's Copy link and the search's command share one copy and its "Link copied"
  const link = useCopyLink(linkQuery)
  useReportOptions([
    {
      label: t('Include my current load'),
      heading: 'Current load',
      text: () => `${window.location.origin}${window.location.pathname}#${linkQuery()}`,
    },
  ])
  // Ctrl+Enter is caught by the frame below, Ctrl+P prints the report once the barrel length study has computed
  useShortcuts({
    run: null,
    print: ok ? printReport : null,
    prevStep: () => stepAdjacent(ok, steps, -1, select),
    nextStep: () => stepAdjacent(ok, steps, 1, select),
    keepBaseline: () => {
      if (ok && baseline?.id !== ok.id) keepBaseline()
    },
  })
  const phone = useMediaQuery('(width < 48em)')
  const { putLinked } = load
  const putRecord = useCallback((kind: UsedKind, id: string) => void putLinked({ [kind]: id }), [putLinked])
  const shownTab = tabs.items.find((x) => x.active)
  const loadTitle = shownTab?.title ?? ''
  const rangeTarget = useMemo(
    () =>
      ok && {
        name: loadTitle,
        steps: steps.flatMap((s, i) => {
          const key = stepKeyAt(ok, i)
          return key ? [{ key, label: t('Step {label}, {value}', { label: s.label, value: stepValue(s) }) }] : []
        }),
        // throws here, not in a state update, so Link to load reports a limit
        attach: (key: StepKey, a: Attach) => setLadderRecords(withRecord(ladderRecords, key, (r) => attached(r, a))),
      },
    [ok, steps, stepValue, ladderRecords, setLadderRecords, loadTitle, t],
  )
  // on a phone a link opens its page, so Back returns
  const side = useSidePane(putRecord, phone === false)
  /** What opened Saved loads, which gets the focus back: a selector, none for the menu's item. */
  const listOpener = useRef<string | undefined>(undefined)
  const openList = useCallback(() => setListOpen(true), [])
  // a plain import() on first open keeps the dialog out of the route's first load
  const openScan = useCallback(
    () =>
      import('./scan-label-dialog.tsx').then((m) => {
        setScanDialog(() => m.ScanLabelDialog)
        setScanOpen(true)
      }),
    [],
  )
  const openListFromSwitcher = useCallback(() => {
    listOpener.current = '.load-switch'
    setListOpen(true)
  }, [])
  /** A new load starts at its cartridge: the search takes the focus once the load is shown. */
  const newLoad = () => {
    if (!tabs.newTab()) return false
    requestAnimationFrame(() => {
      flushSync(() => workspace.current?.showInputs())
      document.querySelector<HTMLInputElement>('input[name="cartridge-search"]')?.focus()
    })
    return true
  }
  const openListFromStart = useCallback(() => {
    listOpener.current = '.start-open'
    setListOpen(true)
  }, [])
  // the Open menu's starts keep their identity, so the File menu's memo holds; they run the actions of the latest render
  const starts = useRef({ asNewLoad, reset })
  starts.current = { asNewLoad, reset }
  const startItems = useMemo(
    () => [{ label: t('Reset load'), run: () => starts.current.asNewLoad(starts.current.reset)() }],
    [t],
  )

  return (
    <LoadContext value={load}>
      <OpenRangeTarget value={rangeTarget}>
        <ChargeTargetOpen value={openTarget}>
          <ResultContext value={result}>
            <InputEcho value={echo}>
              <div
                className="page-frame"
                role="presentation"
                onKeyDown={frameKeyDown(inputs, run)}
                onClickCapture={side.onClickCapture}
              >
                <PageBar
                  title={/*i18n*/ { id: 'page.workbench', message: 'Load workbench' }}
                  translated
                  // line 1 the shown result, line 2 the File menu's state (portalled after it)
                  status={
                    <span
                      className="bar-result"
                      data-stale={stale || undefined}
                      data-full={resultStatus(outcome, changed, false, { t, i18n })}
                      style={{ '--count-w': `${briefLength(ok, t)}ch` } as CSSProperties}
                    >
                      {resultBrief(outcome, changed, t)}
                    </span>
                  }
                  after={
                    <>
                      <LoadTabs
                        items={tabs.items}
                        onSwitch={tabs.switchTo}
                        onClose={tabs.close}
                        onMove={tabs.move}
                        onNew={newLoad}
                        onList={openListFromSwitcher}
                        due={reminder.text !== undefined}
                        name={load.name}
                        generated={tabs.generated}
                        onRename={tabs.rename}
                      />
                      {/* the page's main action beside the loads; hides once auto-run succeeds */}
                      <BarRunButton ok={ok} stale={stale} outcome={outcome} pending={pending} run={run} />
                    </>
                  }
                  actions={
                    <Toolbar
                      link={link}
                      file={
                        <FileMenu
                          ref={fileMenu}
                          kind="load"
                          name={load.name}
                          nameKey={customNameKey(load.customName)}
                          data={fileData}
                          problem={savedLoad.safeParse(fileData).success ? undefined : t('Choose the cartridge.')}
                          apiData={apiData}
                          apiRecords={apiRecords}
                          store={storeLoad}
                          onOpen={onOpenFile}
                          onStored={stored}
                          onExported={reminder.exported}
                          onUnsaved={tabs.setUnsaved}
                          // the draft keeps a load with something set: an empty load's typed name alone is unsaved
                          drafted={tabs.drafted && !fresh}
                          draftId={tabs.draftId}
                          savesInBrowser
                          onList={openList}
                          starts={startItems}
                          note={fileNote(
                            tabs.drafted,
                            unresolved,
                            dropped,
                            t,
                            cartridgeNote,
                            load.standIns.length > 0
                              ? i18n._(
                                  replacedNote.id,
                                  { list: load.standIns.join(', ') },
                                  { message: replacedNote.message },
                                )
                              : undefined,
                          )}
                        />
                      }
                      after={
                        <>
                          <PrintMenu ok={ok} printReport={printReport} />
                          <PageMore onSearch={() => spotlight.open()} />
                          <PrintViews
                            load={load}
                            ok={ok}
                            stale={stale}
                            stepValue={stepValue}
                            velocity={velocity}
                            charge={charge}
                            lot={lot}
                            barrel={barrel}
                          />
                        </>
                      }
                    />
                  }
                />
                <Workspace
                  ref={workspace}
                  className="workbench"
                  // from 48em the load tabs name it; a phone lists the loads in a sheet
                  panel={phone || !shownTab ? undefined : { id: loadPanelId, labelledBy: loadTabId(shownTab.key) }}
                  inputsLabel={t('Load')}
                  resultsLabel={t('Results')}
                  inputs={
                    fresh ? (
                      <StartCard onAct={markStartCardUsed} onOpen={openListFromStart} />
                    ) : (
                      <>
                        <InputCards />
                        <InspectorBurnFigure />
                      </>
                    )
                  }
                  results={<ResultsArea />}
                  range={<RangeView drafted={tabs.drafted} />}
                  bar={(show) => (
                    <PhoneBar
                      outcome={outcome}
                      ok={ok}
                      changed={changed}
                      system={system}
                      pending={pending}
                      run={run}
                      show={show}
                    />
                  )}
                />
                <SavedLoads
                  opened={listOpen}
                  onClose={() => {
                    setListOpen(false)
                    // the menu item that opened it is gone: the load switcher it came from, else Open, or Page actions
                    const opener = listOpener.current
                    listOpener.current = undefined
                    focusBack(opener, '.file-menu button', '.page-bar .page-bar-toggle')
                  }}
                  tick={storedTick}
                  openIds={tabs.openIds}
                  onOpen={tabs.openRecord}
                  onDeleted={tabs.deleted}
                  onRenamed={tabs.renamed}
                  onStored={stored}
                  reminder={reminder.text}
                  system={system}
                  onScan={() => {
                    setListOpen(false)
                    openScan()
                  }}
                />
                {TargetDialog && <TargetDialog opened={targetOpen} onClose={() => setTargetOpen(false)} />}
                {ScanDialog && (
                  <ScanDialog opened={scanOpen} onClose={() => setScanOpen(false)} onOpen={tabs.openRecord} />
                )}
                <WorkbenchSearch
                  onRun={() => run()}
                  // the page bar's actions with the shortcuts that exist
                  commands={searchCommands({
                    t,
                    i18n,
                    run,
                    fileMenu,
                    ok: ok !== undefined,
                    printReport,
                    phone: Boolean(phone),
                    workspace,
                    openTarget,
                    openList,
                    openScan,
                    link,
                    asNewLoad,
                    reset,
                  })}
                  onCartridge={(c) =>
                    pickCartridge({
                      id: c.id,
                      name: c.name,
                      ...summaryFitSource(c),
                    })
                  }
                  onBullet={(b) => chooseSearchedBullet(b.id, pickDesign, pickBullet)}
                  onPowder={(p) => pickPowder(p.id)}
                  describeBullet={describeBullet}
                  designs={designRows}
                  bulletFit={bulletFit}
                  bulletsLabel={bulletsLabelOf(bulletFit, system, cartridge?.name, t)}
                />
              </div>
              {side.pane}
            </InputEcho>
          </ResultContext>
        </ChargeTargetOpen>
      </OpenRangeTarget>
    </LoadContext>
  )
}
