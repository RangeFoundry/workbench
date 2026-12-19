import { Button } from '@astryxdesign/core/Button'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { TextArea } from '@astryxdesign/core/TextArea'
import { useClipboard, useMediaQuery } from '@mantine/hooks'
import { memo, useMemo, useState } from 'react'
import dynamic from '@/platform/dynamic.tsx'
import { useTranslation } from '../i18n/language.ts'
import { canonicalNumberText } from '../i18n/number.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { vivacityUnit } from '../lib/burn-rate.ts'
import { toCsv } from '../lib/csv.ts'
import { defaultLotFraction } from '../lib/lot-rows.ts'
import type { MeasuredTrace } from '../lib/trace-sensors.ts'
import { percentText, type UnitSystem } from '../lib/units.ts'
import { BarrelLength } from './barrel-length.tsx'
import { LadderCompareChart } from './ladder-compare-chart.tsx'
import { LadderGrid } from './ladder-grid.tsx'
import { LadderTarget } from './ladder-target.tsx'
import { LazyInteriorChart } from './lazy-chart.tsx'
import { LoadLots, SessionNotes } from './load-notes.tsx'
import { LotPanel } from './lot-rows.tsx'
import { MeasuredTraceControl } from './measured-trace-control.tsx'
import { chartCopy } from './print-report.tsx'
import { ResultNotes } from './result-notes.tsx'
import { RunDownloads } from './run-downloads.tsx'
import { SimulationNotice } from './simulation-notice.tsx'
import { ErrorNote, Loading } from './states.tsx'
import { StepRecordControls } from './step-record.tsx'
import { useInputEcho, useResult } from './workbench-context.ts'
import { FigureTab } from './workbench-figure.tsx'
import { Checklist, inspectorFrame, shortFrame } from './workbench-inputs.tsx'
import { type Outcome, resultLine, type ShownStep, singleCharge, stripFigureOf } from './workbench-outcome.ts'
import { BurnRate, ErrorView, LadderStrip, LadderTable, Readouts } from './workbench-readouts.tsx'

export const Measurements = dynamic(() => import('./measurements.tsx').then((m) => m.Measurements), {
  loading: () => <Loading what="the measurements" tab />,
})

const TrajectoryForm = dynamic(() => import('./trajectory-form.tsx').then((m) => m.TrajectoryForm), {
  loading: () => <Loading what="the trajectory" tab />,
})

const GroupsTab = dynamic(() => import('./groups-tab.tsx').then((m) => m.GroupsTab), {
  loading: () => <Loading what="the shot groups" tab />,
})

/** The result tabs, short so that a phone row holds them in one line, then the printed heading. */
const resultTabs = [
  ['results', msg('Chart')],
  ['ladder', msg('Ladder & Chrono'), msg('Ladder table')],
  ['trajectory', msg('Trajectory')],
  ['groups', msg('Groups')],
  ['notes', msg('Notes')],
] as const
export type ResultTab = (typeof resultTabs)[number][0]

const formerTabs: Readonly<Record<string, ResultTab>> = {
  cartridge: 'results',
  barrel: 'results',
  powders: 'results',
  measurements: 'ladder',
}

export const linkedTab = (value: string | null): ResultTab | undefined =>
  value === null
    ? undefined
    : (resultTabs.find(([v]) => v === value)?.[0] ?? (Object.hasOwn(formerTabs, value) ? formerTabs[value] : undefined))

const notRun = (text: Message, t: Translator['t']) => <p className="prompt empty-state">{t(text)}</p>
const heading = (v: ResultTab, t: Translator['t']) => {
  const tab = resultTabs.find(([k]) => k === v)
  const label = tab && (tab[2] ?? tab[1])
  return <h2 className="print-only">{label && t(label)}</h2>
}

/** Beside the readouts. */
function BurnFigure() {
  const { t } = useTranslation()
  const { burn, powder, powderLabel, runMarks } = useResult()
  return (
    burn && (
      <section aria-labelledby="burn-rate-title" className="burn-figure">
        <h3
          id="burn-rate-title"
          title={
            powderLabel
              ? t('Dynamic vivacity of {label}', { label: powderLabel })
              : t('Dynamic vivacity of the typed model parameters')
          }
        >
          {t('Burn rate, {unit}', { unit: vivacityUnit })}
          <span className="visually-hidden">
            {' '}
            {powderLabel ? t('of {label}', { label: powderLabel }) : t('of the typed model parameters')}
          </span>
        </h3>
        <BurnRate p={burn} powderId={powder?.id} marks={runMarks} height={104} />
      </section>
    )
  )
}

export const measuredSteps = (steps: ShownStep[], ok: Extract<Outcome, { kind: 'ok' }> | undefined) =>
  ok
    ? (singleCharge(ok) ? steps.filter((s) => s.n - 1 === ok.selected) : steps).map((s) => ({
        n: s.n,
        label: s.label,
        charge: s.charge,
        muzzleVelocity: s.body?.result.muzzleVelocity,
      }))
    : undefined

function ShownStrip() {
  const { ok, steps, stale, system, stepValue, select } = useResult()
  const { chargeText } = useInputEcho()
  return useMemo(
    () => (
      <LadderStrip
        ok={ok}
        steps={steps}
        stale={stale}
        system={system}
        chargeText={chargeText}
        value={stepValue}
        select={select}
      />
    ),
    [ok, steps, stale, system, chargeText, stepValue, select],
  )
}

export function InspectorBurnFigure() {
  const short = useMediaQuery(shortFrame, false) ?? false
  return short ? <BurnFigure /> : null
}

const ResultChart = memo(function ResultChart({
  trace,
  setTrace,
}: {
  trace: MeasuredTrace | undefined
  setTrace: (trace: MeasuredTrace | undefined) => void
}) {
  const { ok, steps, system, stepValue, chartView, setChartView, showChart, lot, lotShown, setLotShown } = useResult()
  const { t } = useTranslation()
  const valid = useMemo(
    () =>
      steps.flatMap((s) => (s.body ? [{ n: s.n, label: s.label, value: stepValue(s), result: s.body.result }] : [])),
    [steps, stepValue],
  )
  const strip = useMemo(() => ok && stripFigureOf(ok), [ok])
  const lotRuns = useMemo(
    () =>
      lotShown && ok && lot.rows
        ? Object.values(lot.rows.steps).flatMap((l) => l.find((s) => s.n - 1 === ok.selected)?.body?.result ?? [])
        : undefined,
    [lotShown, ok, lot.rows],
  )
  if (!ok) return null
  const { burn } = ok.load.propellant
  const z1 = burn.kind === 'vivacity' && burn.form.kind === 'twoStage' ? burn.form.z1 : undefined
  return (
    <LazyInteriorChart
      steps={valid}
      selected={Math.max(
        0,
        valid.findIndex((s) => s.n - 1 === ok.selected),
      )}
      mass={ok.load.bullet.mass}
      limits={ok.body.limits}
      system={system}
      view={chartView}
      onView={setChartView}
      onRender={(c) => {
        const dom = c.getDom()
        const svg = dom.querySelector('svg')
        if (svg) showChart(chartCopy(svg, dom.closest('.interior-chart')?.querySelector('.chart-key')))
      }}
      strip={strip}
      playKey={`${ok.id} ${ok.selected}`}
      axisKey={Object.values(ok.identity).join()}
      z1={z1}
      lot={lotRuns}
      measured={trace}
      controls={
        <>
          {lot.applies && (
            <Switch
              size="sm"
              label={t('Lot ±{percent}', {
                percent: percentText(lot.rows?.fraction ?? lot.percent.si ?? defaultLotFraction),
              })}
              value={lotShown}
              onChange={(checked) => setLotShown(checked)}
            />
          )}
          <StepRecordControls />
        </>
      }
      dataControls={
        <>
          <RunDownloads body={ok.body} charge={ok.load.charge} mass={ok.load.bullet.mass} system={system} />
          <MeasuredTraceControl trace={trace} onTrace={setTrace} />
        </>
      }
    />
  )
})

function GroupsPanel() {
  const { ok, identity, steps, velocity, groupLoadId, storedTick, bulletDiameter, optic, chronoSessions } = useResult()
  const { groupsLadder, trajectoryLoad } = useInputEcho()
  const single = singleCharge(ok)
  const step = single ? undefined : ok?.selected
  const velocitySteps = single ? steps.filter((s) => s.n - 1 === ok?.selected) : steps
  return useMemo(
    () => (
      <GroupsTab
        load={groupLoadId}
        stored={storedTick}
        ladder={groupsLadder}
        trajectoryLoad={trajectoryLoad}
        sessions={chronoSessions}
        step={step}
        bulletDiameter={bulletDiameter}
        optic={optic}
        summary={
          identity && {
            load: identity.join(', '),
            velocities: velocitySteps.map((s) => s.at && velocity(s.at.body.result)),
          }
        }
      />
    ),
    [
      groupLoadId,
      storedTick,
      groupsLadder,
      trajectoryLoad,
      chronoSessions,
      step,
      bulletDiameter,
      optic,
      identity,
      velocitySteps,
      velocity,
    ],
  )
}

function TrajectoryPanel() {
  const { trajectory } = useResult()
  const { trajectoryLoad } = useInputEcho()
  return useMemo(() => <TrajectoryForm ref={trajectory} load={trajectoryLoad} />, [trajectory, trajectoryLoad])
}

type ChecklistItems = ReturnType<typeof useResult>['todo']

/** Astryx TabList for switching result tabs without layout shift. */
function ResultTabBar({ tab, onChange }: { tab: ResultTab; onChange: (next: ResultTab) => void }) {
  const { t } = useTranslation()
  const wide = useMediaQuery('(width >= 62em)', false) ?? false
  return (
    <div className="result-tabbar">
      <div className="result-tablist">
        <TabList value={tab} onChange={(v) => onChange((v || 'results') as ResultTab)} size="sm" hasDivider>
          {resultTabs.map(([v, label]) => (
            <Tab
              key={v}
              value={v}
              panelId={`result-panel-${v}`}
              label={t(wide && v === 'results' ? msg('Results') : label)}
            />
          ))}
        </TabList>
      </div>
    </div>
  )
}

/** Copies the ladder table as shown, for a spreadsheet. */
function CopyCsvButton() {
  const { t } = useTranslation()
  const clipboard = useClipboard({ timeout: 2000 })
  return (
    <span className="copy-csv">
      <Button
        size="sm"
        variant="secondary"
        label={clipboard.error ? t('Copy failed') : clipboard.copied ? t('Copied') : t('Copy as CSV')}
        onClick={(e) => {
          const scope = e.currentTarget.closest('[role="tabpanel"]') ?? e.currentTarget.parentElement
          const table =
            scope?.querySelector<HTMLTableElement>('.ladder-table table') ??
            scope?.querySelector<HTMLTableElement>('table.ladder-table') ??
            scope?.querySelector<HTMLTableElement>('table')
          if (!table) return
          clipboard.copy(
            toCsv(
              [...table.querySelectorAll('tr')].map((r) =>
                [...r.cells].map((c) => canonicalNumberText(c.textContent?.trim() ?? '')),
              ),
            ),
          )
        }}
      />
    </span>
  )
}

function RunLine({
  ok,
  identity,
  status,
  echoed,
}: {
  ok: Extract<Outcome, { kind: 'ok' }> | undefined
  identity: string[] | undefined
  status: string
  echoed: boolean
}) {
  return (
    <div className="run-line">
      {ok && identity && (
        <p className="load-identity" title={identity.join(' · ')}>
          <strong>{identity[1]}</strong>
          {identity
            .slice(2)
            .map((part) => ` · ${part}`)
            .join('')}
        </p>
      )}
      <p role="status" className={echoed ? 'status visually-hidden' : 'status'} title={status || undefined}>
        {status}
      </p>
      <SimulationNotice screenOnly />
    </div>
  )
}

function ResultsHead({
  outcome,
  ok,
  system,
  stale,
  todo,
  next,
}: {
  outcome: Outcome | undefined
  ok: Extract<Outcome, { kind: 'ok' }> | undefined
  system: UnitSystem
  stale: boolean
  todo: ChecklistItems
  next: number
}) {
  const { t } = useTranslation()
  const short = useMediaQuery(shortFrame, false) ?? false
  return (
    <div className="results-head">
      {outcome?.kind === 'error' ? (
        <div className="results-error">
          <ErrorNote title={t('The simulation did not run.')}>
            <ErrorView outcome={outcome} />
          </ErrorNote>
        </div>
      ) : ok ? (
        <Readouts ok={ok} system={system} stale={stale} />
      ) : (
        <Checklist todo={todo} next={next} />
      )}
      {!short && <BurnFigure />}
    </div>
  )
}

function LadderBody() {
  const { t } = useTranslation()
  const { ok, steps, stepValue, velocity, lot, system } = useResult()
  if (!ok) return notRun(msg('Run the simulation to see the ladder table.'), t)
  if (steps.length <= 1)
    return <p className="prompt empty-state">{t('Set Ladder steps in the Powder card for a table of steps.')}</p>
  return (
    <>
      <div className="ladder-tab-actions screen-only">
        <StepRecordControls />
        <CopyCsvButton />
      </div>
      <LadderGrid />
      <LadderCompareChart />
      <LadderTarget labels={steps.map(stepValue)} system={system} />
      {lot.applies && <LotPanel lot={lot} system={system} />}
      <LadderTable ok={ok} steps={steps} system={system} value={stepValue} velocity={velocity} lot={lot.rows} />
    </>
  )
}

function BarrelSection({ stale }: { stale: boolean }) {
  const { t } = useTranslation()
  const { barrel, barrelShown, setBarrelShown, system } = useResult()
  return (
    <details
      className="barrel-section"
      data-stale={stale || undefined}
      open={barrelShown}
      onToggle={(e) => setBarrelShown(e.currentTarget.open)}
    >
      <summary>{t('Barrel length study')}</summary>
      {barrelShown && <BarrelLength study={barrel} system={system} />}
    </details>
  )
}

function ResultPanels({ tab, figureTab }: { tab: ResultTab; figureTab: boolean }) {
  const { t } = useTranslation()
  const { ok, stale, steps, opened, notes, setNotes, chronoSessions, setChronoSessions, system } = useResult()
  const [trace, setTrace] = useState<MeasuredTrace>()
  return (
    <>
      <div
        id="result-panel-results"
        role="tabpanel"
        hidden={tab !== 'results'}
        className="results-panel result-panel-body"
      >
        {heading('results', t)}
        {ok ? (
          <div className="plain-chart" data-stale={stale || undefined}>
            <ResultChart trace={trace} setTrace={setTrace} />
          </div>
        ) : (
          figureTab && notRun(msg('Run the simulation to see the breech pressure curve.'), t)
        )}
        {figureTab && <FigureTab />}
        {ok && <BarrelSection stale={stale} />}
      </div>
      <div
        id="result-panel-ladder"
        role="tabpanel"
        hidden={tab !== 'ladder'}
        data-stale={stale || undefined}
        className="result-panel-body"
      >
        {heading('ladder', t)}
        <LadderBody />
        <h2 className="print-only">{t('Measurements')}</h2>
        {opened('ladder') && (
          <Measurements
            steps={measuredSteps(steps, ok)}
            system={system}
            sessions={chronoSessions}
            setSessions={setChronoSessions}
          />
        )}
      </div>
      <div id="result-panel-groups" role="tabpanel" hidden={tab !== 'groups'} className="result-panel-body">
        {heading('groups', t)}
        {opened('groups') && <GroupsPanel />}
      </div>
      <div id="result-panel-trajectory" role="tabpanel" hidden={tab !== 'trajectory'} className="result-panel-body">
        {heading('trajectory', t)}
        {opened('trajectory') && <TrajectoryPanel />}
      </div>
      <div id="result-panel-notes" role="tabpanel" hidden={tab !== 'notes'} className="result-panel-body">
        {heading('notes', t)}
        <LoadLots />
        <SessionNotes />
        <TextArea
          size="sm"
          label={t('Notes')}
          description={t('Saved with the load file (File, Save). Not in copied links.')}
          rows={4}
          value={notes}
          onChange={(next) => setNotes(next)}
        />
      </div>
    </>
  )
}

/** It reads the result context only, so a keystroke in the inputs does not render it again. */
export const ResultsArea = memo(function ResultsArea() {
  const { ok, outcome, identity, stale, system, todo, tab, setTab, setSeen, status, pending } = useResult()
  const { t } = useTranslation()
  const next = todo.findIndex((s) => !s.done)
  const echoed = ok !== undefined && (status.startsWith(t('Simulation done. ')) || status === resultLine(ok, system, t))
  const choose = (v: ResultTab) => {
    setTab(v)
    setSeen((s) => (s.has(v) ? s : new Set([...s, v])))
  }
  const figureTab = useMediaQuery(inspectorFrame, false) ?? false

  return (
    <section
      aria-labelledby={ok ? 'interior-result' : undefined}
      className="result"
      data-empty={!outcome || undefined}
      data-running={pending || undefined}
      data-tab={ok ? tab : undefined}
    >
      <div className="result-tabs workbench-results">
        <div className="workbench-centre">
          {ok && (
            <h2 id="interior-result" className="visually-hidden">
              {t('Result')}
            </h2>
          )}
          <ResultTabBar tab={tab} onChange={choose} />
          <RunLine ok={ok} identity={identity} status={status} echoed={echoed} />
          <ResultsHead outcome={outcome} ok={ok} system={system} stale={stale} todo={todo} next={next} />
          {ok && <ResultNotes ok={ok} />}
          <ShownStrip />
          <ResultPanels tab={tab} figureTab={figureTab} />
        </div>
      </div>
    </section>
  )
})
