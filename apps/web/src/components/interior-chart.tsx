import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { TableCell, TableRow } from '@astryxdesign/core/Table'
import { useMediaQuery, useReducedMotion } from '@mantine/hooks'
import { traceTimeShift } from '@rangefoundry/ballistics'
import { kineticEnergy } from '@rangefoundry/statistics'
import type { ECharts } from 'echarts/core'
import { Play } from 'lucide-react'
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { formatNumber } from '../i18n/number.ts'
import { msg, type Translator } from '../i18n/translate.ts'
import { type StripFigure, stripModel } from '../lib/barrel-strip.ts'
import {
  type ChartShow,
  type ChartTheme,
  type ChartX,
  chartEvents,
  chartRows,
  chartX,
  chartY,
  interiorOption,
  limitLines,
  numberedEvents,
  sampleAtX,
} from '../lib/interior-chart.ts'
import { nth } from '../lib/nth.ts'
import { energySplit, type PlaybackResult, playbackEvents, powderSplit, sampler } from '../lib/playback.ts'
import { type MeasuredTrace, sensorNames } from '../lib/trace-sensors.ts'
import {
  formatQuantity,
  lengthText,
  msText,
  percentText,
  shownLength,
  type UnitSystem,
  withUnit,
} from '../lib/units.ts'
import { AppModal } from './app-modal.tsx'
import { ChartPlayback } from './chart-playback.tsx'
import { chartColors, chartTooltip, EChart } from './echart.tsx'
import { WorkbenchTable } from './workbench-table.tsx'

type Limits = Parameters<typeof limitLines>[0]

/** What the chart shows; the workbench holds it, so it survives a tab switch and a new run. */
export type ChartView = { x: ChartX; quantity: ChartShow }

/** The right axis's choices; pressure is always drawn on the left. */
const quantities = [
  { value: 'velocity', label: msg('Velocity'), name: msg('breech pressure and velocity') },
  { value: 'energy', label: msg('Energy'), name: msg('breech pressure and bullet energy') },
] as const

/** What the chart draws, named for a sentence. */
const quantityName = (quantity: ChartShow, t: Translator['t']) =>
  t((quantities.find((d) => d.value === quantity) ?? nth(quantities, 0)).name)

/** The chart's accessible name, also its locator in the e2e tests. */
function chartTitle(v: Pick<ChartView, 'x' | 'quantity'>, t: Translator['t']) {
  return t('Simulated {quantity} against {axis}', {
    quantity: quantityName(v.quantity, t),
    axis: v.x === 'time' ? t('time') : t('bullet travel'),
  })
}

/** The chart colors from the page's tokens (`tokens.css` of `@rangefoundry/brand` and `tokens-app.css`). */
const theme: ChartTheme = chartColors({
  pressure: '--series-2',
  pressureText: '--series-2-text',
  velocityText: '--series-1-text',
  energyText: '--series-3-text',
  grid: '--grid',
  velocity: '--series-1',
  energy: '--series-3',
  foreground: '--ink',
  muted: '--muted',
  border: '--line',
  warning: '--danger',
  background: '--surface',
})

/** The trace on the selected step's clock, moved by the curve fit's start shift. */
function useTraceOnClock(trace: MeasuredTrace | undefined, points: PlaybackResult['points']) {
  return useMemo(() => {
    if (!trace) return
    const shift = traceTimeShift(trace, points)
    return { ...trace, shift, time: trace.time.map((v) => v - shift) }
  }, [trace, points])
}

const traceSignature = (trace?: MeasuredTrace) => (trace ? `${trace.key}:${trace.sensor}` : '')

/** What the dotted trace is: one rifle and one sensor, and its shift; or why it is not drawn. */
function TraceNote({
  trace,
  drawn,
  step,
}: {
  trace: (MeasuredTrace & { shift: number }) | undefined
  drawn: boolean
  step: string
}) {
  const { t } = useTranslation()
  if (!trace) return null
  return (
    <p className="note">
      {drawn
        ? t(
            'Measured: {file}, {sensor} pressure, shifted {shift} to the rise of {step}. A measurement of one rifle and one sensor, not load data.',
            {
              file: trace.name,
              sensor: t(sensorNames[trace.sensor]),
              shift: msText(trace.shift),
              step,
            },
          )
        : t('The measured trace is not drawn: it shows against time with pressure, within the simulated shot.')}
    </p>
  )
}

/** Pressure, velocity and energy on their own axes; `selected` solid with its event lines, the tooltip also by keyboard, a collapsed data table. */
export function InteriorChart({
  steps,
  selected,
  mass,
  limits,
  system,
  view,
  onView,
  onRender,
  strip,
  playKey,
  z1,
  dataControls,
  axisKey,
  lot,
  measured,
  controls,
}: {
  /** Valid steps in ladder order, one without a ladder. `label`: the step as the page names it, relative to the main charge; `value`: its charge or seating as shown. */
  steps: {
    n: number
    label?: string | undefined
    value?: string | undefined
    result: PlaybackResult
  }[]
  /** Index into `steps`. */
  selected: number
  /** Bullet mass, kg. */
  mass: number
  limits: Limits
  system: UnitSystem
  view: ChartView
  onView: (v: ChartView) => void
  /** After each draw, also in a hidden tab: the workbench copies the chart for its report. */
  onRender?: ((chart: ECharts) => void) | undefined
  /** What the barrel strip above the chart draws, from the run's seating. */
  strip?: StripFigure | undefined
  /** A new key starts the playback afresh at ignition: a new run or step. */
  playKey?: string
  /** The run's burn form z1 (the two-stage form), for its event line. */
  z1?: number | undefined
  /** What the data dialog offers above its tables: the downloads and the measured trace. */
  dataControls?: ReactNode
  /** One load: while it stands and no run is higher than the pressure axis, the axis keeps its scale. */
  axisKey: string
  /** The selected step at the lot's burn rates, drawn dotted. */
  lot?: PlaybackResult[] | undefined
  /** A measured pressure trace, drawn dotted on the selected step's clock. */
  measured?: MeasuredTrace | undefined
  /** More controls on the chart's row. */
  controls?: ReactNode
}) {
  const { x, quantity } = view
  const { t, language } = useTranslation()
  const reduce = useReducedMotion(false, { getInitialValueInEffect: false })
  // the phone layout's breakpoint (workbench.css): a chart as narrow as the screen
  const compact = useMediaQuery('(width < 48em)', false, { getInitialValueInEffect: false })
  const [dataOpen, setDataOpen] = useState(false)
  const [animateOpen, setAnimateOpen] = useState(false)
  const step = nth(steps, selected)
  const r = step.result
  const ladder = steps.length > 1
  const lines = limitLines(limits, system, t)
  const events = chartEvents(r, z1, t)
  const numbered = numberedEvents(events)
  const at = sampler(r.points)
  const values = (s: ReturnType<typeof at>): [string, string][] => [
    [t('Time'), msText(s.time)],
    [t('Travel'), shownLength('travel', system, s.travel)],
    [t('Breech pressure'), withUnit('pressure', system, s.breechPressure)],
    [t('Velocity'), withUnit('velocity', system, s.velocity)],
    [t('Energy'), withUnit('energy', system, kineticEnergy(mass, s.velocity))],
    [t('Burnt'), percentText(s.burntFraction)],
  ]
  // the data tables: each unit in its column head, the cells numbers only
  const cells = (s: ReturnType<typeof at>): [string, string][] => [
    [t('Time ({unit})', { unit: 'ms' }), msText(s.time).replace(' ms', '')],
    [t('Travel ({unit})', { unit: system.length.symbol }), lengthText('travel', system, s.travel)],
    [
      t('Breech pressure ({unit})', { unit: system.pressure.symbol }),
      formatQuantity('pressure', system, s.breechPressure),
    ],
    [t('Velocity ({unit})', { unit: system.velocity.symbol }), formatQuantity('velocity', system, s.velocity)],
    [
      t('Energy ({unit})', { unit: system.energy.symbol }),
      formatQuantity('energy', system, 0.5 * mass * s.velocity ** 2),
    ],
    [t('Burnt ({unit})', { unit: '%' }), formatNumber(s.burntFraction * 100, 1)],
  ]
  // z1 joins the shot's events, so its chart line has a name
  const z1Event = events.find((e) => e.key === 'z1')
  const tableEvents = [
    ...playbackEvents(r, t),
    ...(z1Event ? [{ ...z1Event, label: t('z1: the second burn stage starts') }] : []),
  ].sort((a, b) => a.time - b.time)
  const onClock = useTraceOnClock(measured, r.points)
  const stepName = ladder ? (step.value ?? t('Step {step}', { step: step.label ?? step.n })) : t('Nominal load')
  const readout = (s: ReturnType<typeof at>) =>
    t('{step}: {values}', {
      step: stepName,
      values: values(s)
        .map(([k, v]) => `${k} ${v}`)
        .join(', '),
    })
  // keep the chart key open on normal screens; fold only on very short desktop windows (< 44em) so 1280 x 650 stays scroll-free
  const fold = useMediaQuery('(width >= 62em) and (height < 44em)', false, {
    getInitialValueInEffect: false,
  })
  const [keyOpen, setKeyOpen] = useState(false)
  const keyId = useId()
  const muzzleTravel = nth(r.points, r.points.length - 1).travel
  const stripDrawn = useMemo(() => strip && stripModel(strip, muzzleTravel), [strip, muzzleTravel])
  // what the chart draws; a new option only when this changes, so typing elsewhere never redraws it
  const signature = [
    steps.map((s) => `${s.n}:${s.result.muzzleTime}`).join(),
    selected,
    x,
    quantity,
    system.pressure.symbol,
    system.velocity.symbol,
    system.energy.symbol,
    system.length.symbol,
    language,
    reduce,
    compact,
    z1,
    stepName,
    mass,
    JSON.stringify(lines),
    axisKey,
    lot?.map((l) => l.muzzleTime).join(),
    traceSignature(measured),
  ].join('|')
  // the pressure axis drawn for this load in this unit, which a lower run keeps
  const drawnAxis = useRef<{ key: string; axis?: { max: number; interval: number } }>({ key: '' })
  // a removed trace must not leave its peak's scale behind
  const axisFor = `${axisKey}|${system.pressure.symbol}|${traceSignature(measured)}`
  const option = useMemo(() => {
    const base = interiorOption({
      pressureAxis: drawnAxis.current.key === axisFor ? drawnAxis.current.axis : undefined,
      steps,
      selected,
      mass,
      x,
      show: quantity,
      lines,
      system,
      theme,
      animate: !reduce,
      z1,
      t,
      compact,
      lot,
      measured: onClock,
    })
    const cell = (k: string, v: string) => `<dt>${k}</dt><dd>${v}</dd>`
    return {
      ...base,
      tooltip: {
        ...chartTooltip({ bg: theme.background, border: theme.border, fg: theme.foreground }),
        className: 'chart-tooltip',
        axisPointer: { type: 'line', lineStyle: { color: theme.muted } },
        formatter: (params: { axisValue: number }[]) => {
          const s = sampleAtX(r.points, x, params[0]?.axisValue ?? 0, system)
          return `${ladder ? `<strong>${stepName}</strong>` : ''}<dl>${values(s)
            .map(([k, v]) => cell(k, v))
            .join('')}</dl>`
        },
      },
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the signature names every input drawn
  }, [signature])
  // the selected step's pressure curve, which the keyboard walks
  const focus = selected
  const named = quantityName(quantity, t)
  const chart = useRef<ECharts | null>(null)
  // a new run or step drawing the same option draws nothing, so no draw reports it: the drawing stands for it (the workbench drops its report copy on every new run)
  const drawnFor = useRef(option)
  useEffect(() => {
    if (chart.current && drawnFor.current === option) onRender?.(chart.current)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per new run or step, with that render's option
  }, [playKey])
  useEffect(() => {
    drawnFor.current = option
    // kept only once drawn: a render React drops must not set the scale
    if (drawnAxis.current.key !== axisFor) drawnAxis.current = { key: axisFor }
    const { max, interval } = nth(option.yAxis, 0)
    drawnAxis.current.axis = { max, interval }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the option carries the key and quantity it was drawn with
  }, [option])
  const split = powderSplit(r, at)
  const energy = energySplit(r.energy)
  const energyUnit = system.energy.symbol
  const key = t('peak {pressure}, muzzle {velocity}', {
    pressure: withUnit('pressure', system, r.peakBreechPressure),
    velocity: withUnit('velocity', system, r.muzzleVelocity),
  })
  // where an event lies on the x axis, for the key under the chart
  const eventAt = (time: number) => (x === 'time' ? msText(time) : shownLength('travel', system, at(time).travel))
  const keyed = numbered.map((e, i) =>
    t('{n} {event} at {where}', { n: i + 1, event: e.label, where: eventAt(e.time) }),
  )
  const marked = keyed.join(', ')
  // before the shot start the powder burns in the case; else it burns on past the muzzle
  const outside = (event: string, fraction: number) =>
    at(r.shotStartTime).burntFraction >= fraction
      ? t('{event}: before the bullet moves', { event })
      : t('{event}: past the muzzle', { event })
  const absent = [
    { key: 'burnt', text: outside(t('95 % burnt'), 0.95) },
    { key: 'burnout', text: outside(t('Burnout'), 1) },
  ].filter(({ key }) => !numbered.some((e) => e.key === key))
  const keyItems = [
    ...(lines ?? []).slice(0, 1).map((line) => (
      <li key="limit">
        <span className="limit-key" aria-hidden="true" />
        {line.label}
      </li>
    )),
    ...numbered.map((e, i) => (
      <li key={e.key}>
        <span className="event-number" aria-hidden="true">
          {i + 1}
        </span>
        {t('{event} at {where}', { event: e.label, where: eventAt(e.time) })}
      </li>
    )),
    // a burn event outside the barrel keeps its place, so a step without it moves nothing
    ...absent.map(({ key, text }) => <li key={key}>{text}</li>),
  ]
  const description = [
    ladder
      ? t('{count} ladder steps of {quantity}; {step} solid, the others dashed. {step} {key}.', {
          count: steps.length,
          quantity: named,
          step: stepName,
          key,
        })
      : t('Nominal load, {quantity}; {key}.', { quantity: named, key }),
    lines
      ? t('Lines mark {events}, and {limits}.', {
          events: marked,
          limits: lines.map((l) => l.label).join(', '),
        })
      : t('Lines mark {events}.', { events: marked }),
    lot?.length ? t("Dotted: the selected step at the lot's slower and faster burn rate.") : '',
    ladder ? t('The Ladder table gives the values.') : t('The Data button opens the values as a table.'),
  ]
    .filter(Boolean)
    .join(' ')
  const animateButton = (
    <Button
      size="sm"
      variant="secondary"
      icon={<Play size={14} aria-hidden="true" />}
      label={t('Animate shot')}
      tooltip={t('Animate the bullet traveling through the barrel')}
      onClick={() => setAnimateOpen(true)}
    />
  )
  const dataButton = (
    <Button
      size="sm"
      variant="secondary"
      label={t('Chart data')}
      tooltip={t("The chart's values as a table")}
      onClick={() => setDataOpen(true)}
    >
      {t('Data')}
    </Button>
  )
  return (
    <div className="interior-chart">
      <div className="chart-controls">
        <HStack gap={2} wrap="wrap" align="center">
          <div className="chart-switch">
            <span aria-hidden="true">{t('Right axis')}</span>
            <SegmentedControl
              size="sm"
              label={t('Right axis')}
              value={quantity}
              onChange={(v) => onView({ ...view, quantity: v as ChartShow })}
            >
              {quantities.map((q) => (
                <SegmentedControlItem
                  key={q.value}
                  value={q.value}
                  label={t(q.label)}
                  icon={<span className="series-key" data-q={q.value} aria-hidden="true" />}
                />
              ))}
            </SegmentedControl>
          </div>
          <div className="chart-switch">
            <span aria-hidden="true">{t('Along')}</span>
            <SegmentedControl
              size="sm"
              label={t('Along')}
              value={x}
              onChange={(v) => onView({ ...view, x: v as ChartX })}
            >
              <SegmentedControlItem value="travel" label={t('Travel')} />
              <SegmentedControlItem value="time" label={t('Time')} />
            </SegmentedControl>
          </div>
          {controls}
          {fold && (
            <>
              <span className="screen-only">
                <Button
                  size="sm"
                  variant="ghost"
                  label={t('Key ({n})', { n: keyItems.length })}
                  aria-expanded={keyOpen}
                  aria-controls={keyId}
                  onClick={() => setKeyOpen((open) => !open)}
                />
              </span>
              <span className="screen-only">{animateButton}</span>
              <span className="screen-only">{dataButton}</span>
            </>
          )}
        </HStack>
      </div>
      <ChartPlayback
        key={playKey}
        opened={animateOpen}
        onClose={() => setAnimateOpen(false)}
        r={r}
        strip={stripDrawn}
        system={system}
        byTravel={x === 'travel'}
        x={(s) => chartX(s, x, system)}
        y={(s) => chartY(s, 'pressure', mass, system)}
      />
      <div className="chart-stage">
        <EChart
          option={option}
          title={chartTitle(view, t)}
          description={description}
          focus={focus}
          readout={(i) => readout(at(nth(r.points, Math.min(i, r.points.length - 1)).time))}
          onRender={(c) => {
            chart.current = c
            onRender?.(c)
          }}
        />
      </div>
      <ul className="chart-key" id={fold ? keyId : undefined} hidden={fold && !keyOpen}>
        {keyItems}
        {!fold && (
          <li className="chart-data screen-only">
            <HStack gap={2}>
              {animateButton}
              {dataButton}
            </HStack>
          </li>
        )}
      </ul>
      <TraceNote trace={onClock} drawn={option.series.some((s) => s.name === 'Measured pressure')} step={stepName} />
      {!lines && <p className="note">{t('No compared pressure limit for this result: no limit lines.')}</p>}
      <AppModal opened={dataOpen} onClose={() => setDataOpen(false)} title={t('Chart data')} size="auto">
        {dataControls}
        <WorkbenchTable
          label={t('Events')}
          className="limits"
          caption={t('Events of the shot (simulation)')}
          columns={[t('Event'), ...cells(at(0)).map(([k]) => k)]}
        >
          {tableEvents.map((e) => (
            <TableRow key={e.key}>
              <TableCell data-label={t('Event')}>{e.label}</TableCell>
              {cells(at(e.time)).map(([k, text]) => (
                <TableCell key={k} data-label={k} className="num">
                  {text}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </WorkbenchTable>
        <WorkbenchTable
          label={t('Chart data')}
          className="limits"
          caption={t('{step} at 20 evenly spaced times from ignition to muzzle exit (simulation)', {
            step: stepName,
          })}
          columns={cells(at(0)).map(([k]) => k)}
        >
          {chartRows(r.points).map((s) => (
            <TableRow key={s.time}>
              {cells(s).map(([k, text]) => (
                <TableCell key={k} data-label={k} className="num">
                  {text}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </WorkbenchTable>
        <h3>{t('Powder at the muzzle')}</h3>
        <ul>
          <li>{t('Burnt before the bullet moves: {share}', { share: percentText(split.before) })}</li>
          <li>{t('Burnt while the bullet travels: {share}', { share: percentText(split.travel) })}</li>
          <li>{t('Unburnt at the muzzle: {share}', { share: percentText(split.unburnt) })}</li>
        </ul>
        <WorkbenchTable
          label={t('Energy at the muzzle')}
          className="limits"
          caption={t(
            'Energy at the muzzle: where the {energy} {unit} released by the burnt powder went, shares rounded to 0.1 %',
            { energy: formatQuantity('energy', system, energy.total), unit: energyUnit },
          )}
          columns={[t('Term'), t('Energy ({unit})', { unit: energyUnit }), t('Share')]}
        >
          {energy.shown.map((term) => (
            <TableRow key={term.key}>
              <TableCell data-label={t('Term')}>{t(term.label)}</TableCell>
              <TableCell data-label={t('Energy ({unit})', { unit: energyUnit })} className="num">
                {formatQuantity('energy', system, term.value)}
              </TableCell>
              <TableCell data-label={t('Share')} className="num">
                {percentText(term.share)}
              </TableCell>
            </TableRow>
          ))}
        </WorkbenchTable>
        {energy.zero.length > 0 && (
          <p className="note">
            {t('Not modeled with these inputs: {terms}.', {
              terms: energy.zero.map((term) => t(term.lower)).join(', '),
            })}
          </p>
        )}
      </AppModal>
    </div>
  )
}
