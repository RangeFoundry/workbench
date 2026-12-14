/** The workbench interior chart: curves, events, limit lines and the ECharts option. */

import { kineticEnergy } from '@rangefoundry/statistics'
import { plainNumber } from '../i18n/number.ts'
import type { Translator } from '../i18n/translate.ts'
import type { InteriorResponse } from './api-types.ts'
import { limitShare, limitWithValue } from './limit-text.ts'
import { nth } from './nth.ts'
import { type PlaybackResult, type PlaybackSample, sampler } from './playback.ts'
import { type UnitSystem, withUnit } from './units.ts'
import { pressureLimit } from './workbench.ts'

/** x axis of the interior chart: bullet travel or time since ignition. */
export type ChartX = 'travel' | 'time'
export type ChartQuantity = 'pressure' | 'velocity' | 'energy'
type Point = PlaybackResult['points'][number]

/** Value of sample `s` on x axis `x` in the units of `system`: travel in the length unit, or time since ignition in ms. */
export function chartX(s: Pick<PlaybackSample, 'time' | 'travel'>, x: ChartX, system: UnitSystem) {
  return x === 'time' ? s.time * 1e3 : system.length.fromSi(s.travel)
}

/** Breech pressure, velocity or kinetic energy (bullet mass in kg) in display units. */
export function chartY(s: PlaybackSample, q: ChartQuantity, mass: number, system: UnitSystem) {
  if (q === 'pressure') return system.pressure.fromSi(s.breechPressure)
  if (q === 'velocity') return system.velocity.fromSi(s.velocity)
  return system.energy.fromSi(kineticEnergy(mass, s.velocity))
}

/** A curve of the points in display units; the last point is the muzzle. */
export function chartSeries(points: readonly Point[], x: ChartX, q: ChartQuantity, mass: number, system: UnitSystem) {
  return {
    x: points.map((p) => chartX(p, x, system)),
    y: points.map((p) => chartY(p, q, mass, system)),
  }
}

type ChartEvent = {
  key: 'tenPercent' | 'z1' | 'peak' | 'burnt' | 'burnout' | 'muzzle'
  label: string
  time: number
}

/** Fraction of the charge burnt that the "95 %" line marks. */
const burntFractionLine = 0.95

/** Time the burnt fraction first reaches `f`, linear between points; undefined when never. */
function burntTime(points: readonly Point[], f: number) {
  const i = points.findIndex((p) => p.burntFraction >= f)
  if (i < 0) return
  if (i === 0) return nth(points, 0).time
  const [a, b] = [nth(points, i - 1), nth(points, i)]
  return a.time + ((f - a.burntFraction) / (b.burntFraction - a.burntFraction)) * (b.time - a.time)
}

/** z1 and 95 % only while the bullet is in the barrel: a line at the muzzle would lie on the muzzle line. */
export function chartEvents(r: PlaybackResult, z1: number | undefined, t: Translator['t']): ChartEvent[] {
  const events: ChartEvent[] = []
  if (r.tenPercentPressureTime > 0) events.push({ key: 'tenPercent', label: '10 %', time: r.tenPercentPressureTime })
  const inBarrel = (key: 'z1' | 'burnt', label: string, f: number) => {
    const time = burntTime(r.points, f)
    if (time !== undefined && time >= r.shotStartTime && time < r.muzzleTime) events.push({ key, label, time })
  }
  if (z1 !== undefined && z1 < 1) inBarrel('z1', 'z1', z1)
  events.push({ key: 'peak', label: t('Peak'), time: r.maxPressureTime })
  inBarrel('burnt', t('95 % burnt'), burntFractionLine)
  if (r.burnout) events.push({ key: 'burnout', label: t('Burnout'), time: r.burnout.time })
  events.push({ key: 'muzzle', label: t('Muzzle'), time: r.muzzleTime })
  return events.sort((a, b) => a.time - b.time)
}

/** The events the chart numbers, in time order; z1 is a model symbol, so it stays in the data table, and the 10 % line keeps no number. */
export const numberedEvents = (events: readonly ChartEvent[]) =>
  events.filter((e) => e.key !== 'z1' && e.key !== 'tenPercent')

/** Rows of numbered circles above the plot; the plot's top margin (`plotTop`) holds them. */
const labelRowCount = 2
/** Kept first when circles collide: the dropped ones stay in the key, the tooltip and the data table. */
const labelPriority: readonly ChartEvent['key'][] = ['muzzle', 'peak', 'burnout', 'burnt', 'z1', 'tenPercent']
/** Width of a numbered circle and its gap as a fraction of the x axis: 20 px of a 400 px plot, of a 170 px one on a phone. */
const circleWidth = (compact: boolean) => (compact ? 0.12 : 0.05)

/** By priority, each in the lowest row it fits; a circle in no row keeps its line. */
export function eventLabelRows(
  events: readonly { key: ChartEvent['key']; x: number }[],
  range: number,
  compact = false,
): Map<ChartEvent['key'], number> {
  const rows = new Map<ChartEvent['key'], number>()
  const taken: [number, number][][] = Array.from({ length: labelRowCount }, () => [])
  const byPriority = [...events].sort((a, b) => labelPriority.indexOf(a.key) - labelPriority.indexOf(b.key))
  for (const e of byPriority) {
    const w = circleWidth(compact) * range
    const from = e.x - w / 2
    const row = taken.findIndex((spans) => spans.every(([a, b]) => b <= from || from + w <= a))
    if (row < 0) continue
    nth(taken, row).push([from, from + w])
    rows.set(e.key, row)
  }
  return rows
}

/** On the travel axis, at the time the bullet reaches that travel. */
export function sampleAtX(points: readonly Point[], x: ChartX, value: number, system: UnitSystem) {
  const at = sampler(points)
  if (x === 'time') return at(value / 1e3)
  const travel = system.length.toSi(value)
  const lo = firstIndexBeyondTravel(points, travel)
  if (lo === 0) return at(nth(points, 0).time)
  if (lo === points.length) return at(nth(points, lo - 1).time)
  const [a, b] = [nth(points, lo - 1), nth(points, lo)]
  return at(a.time + ((travel - a.travel) / (b.travel - a.travel)) * (b.time - a.time))
}

/** Index of the first point beyond `travel` (m); travel does not decrease. */
export function firstIndexBeyondTravel(points: readonly { travel: number }[], travel: number) {
  let [lo, hi] = [0, points.length]
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (nth(points, mid).travel > travel) hi = mid
    else lo = mid + 1
  }
  return lo
}

/** `n` samples evenly spaced in time from the first point to the muzzle, for the data table. */
export function chartRows(points: readonly Point[], n = 20): PlaybackSample[] {
  const at = sampler(points)
  const [t0, t1] = [nth(points, 0).time, nth(points, points.length - 1).time]
  return Array.from({ length: n }, (_, k) => at(t0 + ((t1 - t0) * k) / (n - 1)))
}

type Limit = NonNullable<InteriorResponse['limits']>[number]

/** Percentages of the limit that the reference lines mark. */
const referenceLines = [85, 75] as const

/** At the compared limit and its `referenceLines` percentages ("85 % of CIP Pmax"), in display units, undefined without such a limit; never "safe". */
export function limitLines(limits: Limit[] | undefined, system: UnitSystem, t: Translator['t']) {
  const l = pressureLimit(limits)
  if (l?.pressure === undefined) return
  const value = withUnit('pressure', system, l.pressure)
  const max = system.pressure.fromSi(l.pressure)
  return [
    { y: max, label: limitWithValue(l, value, t) },
    ...referenceLines.map((m) => ({
      y: (max * m) / 100,
      label: limitShare(l, m, t),
    })),
  ]
}

/** What the chart draws on its right axis; pressure is always on the left. */
export type ChartShow = 'velocity' | 'energy'

/** The quantities drawn, in axis order: pressure on the left, `show` on the right. */
function shownQuantities(show: ChartShow): ChartQuantity[] {
  return ['pressure', show]
}

/** One row of 16 px numbered circles above the plot's top edge, a second 18 px higher when two collide. */
const plotTop = (rows: number) => 24 + 18 * (rows - 1)
/** The tick labels, then the x axis name under them. */
const plotBottom = 44

/** One source for the grid and the playback strip: 64 px of pressure labels and the axis name beside them; right, the velocity axis and its name, past the 76 px of Play and the speed (`workbench-cards.css` `.play-controls`), so the muzzle lies left of the controls; `compact` leaves room for the slider's thumb at the muzzle. */
export const plotEdges = (compact = false): readonly [number, number] => [64, compact ? 84 : 100]

/** Colors of the chart, the page's tokens so light and dark match the app. */
export type ChartTheme = Record<
  ChartQuantity | `${ChartQuantity}Text` | 'foreground' | 'muted' | 'border' | 'grid' | 'warning' | 'background',
  string
>

type Step = { n: number; label?: string | undefined; result: PlaybackResult }

const axisNames: Record<ChartQuantity, string> = {
  pressure: 'Breech pressure',
  velocity: 'Velocity',
  energy: 'Energy',
}
/** The marker at each selected curve's end, as in the readouts' and the toolbar's keys, so color is never the only key. */
const curveMarkers: Record<ChartQuantity, 'circle' | 'rect' | 'diamond'> = {
  pressure: 'circle',
  velocity: 'rect',
  energy: 'diamond',
}

type LimitLine = { y: number; label: string }
/** Plain numbers as elsewhere in the app: no grouping, no float noise. */
const plain = (v: number) => plainNumber(Number(v.toPrecision(10)))
const axisLine = (color: string) => ({ show: true, lineStyle: { color } })

/** Mark line data of the events of the selected step: dashed, a numbered circle in its row, the number of the key under the chart. */
function eventMarkLines(
  events: ChartEvent[],
  eventX: (e: ChartEvent) => number,
  rowOf: Map<ChartEvent['key'], number>,
  theme: ChartTheme,
) {
  const numbers = numberedEvents(events).map((e) => e.key)
  return events.map((e) => {
    const row = rowOf.get(e.key)
    return {
      name: e.key,
      xAxis: eventX(e),
      lineStyle: { color: theme.muted, type: 'dashed' as const, width: 1 },
      label: {
        formatter: row === undefined ? '' : String(numbers.indexOf(e.key) + 1),
        position: 'end' as const,
        distance: 2 + (row ?? 0) * 18,
        align: 'center' as const,
        width: 14,
        height: 14,
        lineHeight: 14,
        borderRadius: 8,
        borderWidth: row === undefined ? 0 : 1,
        borderColor: theme.foreground,
        backgroundColor: row === undefined ? 'transparent' : theme.background,
        color: theme.foreground,
        fontSize: 11,
      },
    }
  })
}

/** Mark line data of the limit (first, dashed, named in the key under the chart, so its label never crosses a curve) and reference lines (dotted, labels at the right end on the page color, the lower of two below its line). */
function limitMarkLines(pressureLines: LimitLine[], theme: ChartTheme) {
  // of two reference lines the lower one's label goes below it: in a short plot the lines lie close
  const low = pressureLines.length > 2 ? Math.min(...pressureLines.slice(1).map((l) => l.y)) : Number.NaN
  const margin = (l: LimitLine) => (l.y === low ? 'insideEndBottom' : 'insideEndTop')
  return pressureLines.map((l, k) => ({
    name: `limit ${k}`,
    yAxis: l.y,
    lineStyle: {
      color: k === 0 ? theme.warning : theme.muted,
      type: k === 0 ? ('dashed' as const) : ('dotted' as const),
      width: k === 0 ? 1.5 : 1,
    },
    label: {
      formatter: k === 0 ? '' : l.label,
      position: margin(l),
      color: theme.muted,
      // the curves run through the labels: the page color behind them keeps them legible
      backgroundColor: theme.background,
      padding: [1, 2],
    },
  }))
}

/** The dot on the peak (index `peak`, none below 0) of the selected pressure curve `c`, and the curve's end marker. */
const curveMarks = (
  name: string,
  q: ChartQuantity,
  c: { x: number[]; y: number[] },
  peak: number,
  theme: ChartTheme,
) => ({
  silent: true,
  symbol: 'circle',
  symbolSize: 5,
  itemStyle: { color: theme[q], borderColor: theme.background, borderWidth: 1 },
  animation: false,
  data: [
    ...(peak >= 0 ? [{ name: `${name} peak`, coord: [c.x[peak], c.y[peak]] }] : []),
    {
      name: `${name} end`,
      coord: [c.x.at(-1), c.y.at(-1)],
      symbol: curveMarkers[q],
      symbolSize: 8,
    },
  ].map((d) => ({ ...d, label: { show: false } })),
})

/** The selected step's curves: solid, on top, with the hover dot. */
const selectedLook = { symbol: 'circle', z: 3, width: 2.5, type: 'solid' as const, opacity: 1 }
/** The other steps' curves: thin and dashed, without a hover dot; opaque for 3:1 against the plot. */
const otherLook = { symbol: 'none', z: 2, width: 1, type: 'dashed' as const, opacity: 1 }

type CurveSeriesInput = {
  steps: Step[]
  selected: number
  mass: number
  xAxis: ChartX
  quantities: ChartQuantity[]
  system: UnitSystem
  theme: ChartTheme
  eventMarks: ReturnType<typeof eventMarkLines>
  limitMarks: ReturnType<typeof limitMarkLines>
}

/** The selected step solid and on top with its key, the others dashed. */
function curveSeries(o: CurveSeriesInput) {
  return o.quantities.flatMap((q, axis) => o.steps.map((s, i) => stepCurve(o, { q, axis, s, own: i === o.selected })))
}

/** The line of step `s` for quantity `q` on y axis `axis`; `own`: the selected step. */
function stepCurve(
  o: CurveSeriesInput,
  { q, axis, s, own }: { q: ChartQuantity; axis: number; s: Step; own: boolean },
) {
  const { steps, mass, xAxis, system, theme } = o
  const c = chartSeries(s.result.points, xAxis, q, mass, system)
  // With a ladder, the highlight and the strip name the step, so the peak dot has no label.
  const peak = own && steps.length > 1 && q === 'pressure' ? c.y.indexOf(Math.max(...c.y)) : -1
  const look = own ? selectedLook : otherLook
  return {
    type: 'line' as const,
    name: `Step ${s.label ?? s.n} ${axisNames[q].toLowerCase()}`,
    yAxisIndex: axis,
    data: c.x.map((v, k) => [v, c.y[k]]),
    markPoint: own ? curveMarks(`Step ${s.label ?? s.n}`, q, c, peak, theme) : undefined,
    showSymbol: false,
    symbol: look.symbol,
    silent: !own,
    z: look.z,
    lineStyle: {
      color: theme[q],
      width: own && q !== 'pressure' ? 2 : look.width,
      type: look.type,
      opacity: look.opacity,
    },
    itemStyle: { color: theme[q] },
    emphasis: { disabled: true },
    // event and limit lines once, on the selected step's first shown curve
    markLine:
      own && axis === 0
        ? {
            silent: true,
            symbol: 'none',
            animation: false,
            data: [...o.eventMarks, ...(q === 'pressure' ? o.limitMarks : [])],
          }
        : undefined,
  }
}

/** The x axis from `xMin` to `axisEnd`, named by `xAxis`. */
function xAxisOption(
  xAxis: ChartX,
  [xMin, axisEnd]: [number, number],
  system: UnitSystem,
  theme: ChartTheme,
  t: Translator['t'],
) {
  return {
    type: 'value' as const,
    min: xMin,
    // the axis ends at the data: the last muzzle of the steps, plus the room above
    max: axisEnd,
    // the quantity and its unit under the tick row
    name:
      xAxis === 'time'
        ? t('Time ({unit})', { unit: 'ms' })
        : t('Bullet travel ({unit})', { unit: system.length.symbol }),
    nameLocation: 'middle' as const,
    nameGap: 26,
    axisLine: axisLine(theme.border),
    // the muted ink: a label takes the axis line's color (the border) unless one is given
    axisLabel: { formatter: plain, showMaxLabel: false, color: theme.muted },
    splitLine: { lineStyle: { color: theme.grid } },
  }
}

/** Steps an axis interval may take, times a power of ten. */
const stepMantissas = [1, 1.5, 2, 2.5, 5, 10]

/** The smallest step of `stepMantissas` at or above `raw`. */
function niceStep(raw: number) {
  const e = 10 ** Math.floor(Math.log10(raw))
  return (stepMantissas.find((m) => m * e >= raw * (1 - 1e-9)) ?? 10) * e
}

/** One interval count (4 to 6, or `count`) for all, so each grid line is a tick of every axis. */
export function alignedAxes(maxima: readonly number[], count?: number) {
  let best: { waste: number; axes: { max: number; interval: number }[] } | undefined
  for (let n = count ?? 4; n <= (count ?? 6); n++) {
    const axes = maxima.map((m) => {
      const interval = niceStep(Math.max(m, Number.MIN_VALUE) / n)
      return { max: Number((n * interval).toPrecision(12)), interval }
    })
    const waste = Math.max(...axes.map((a, i) => 1 - nth(maxima, i) / a.max))
    if (!best || waste < best.waste - 1e-9) best = { waste, axes }
  }
  return best?.axes ?? []
}

/** One y axis per shown quantity on `axes`, pressure left and velocity right, each named by its quantity and unit along it. */
function yAxisOptions(
  quantities: ChartQuantity[],
  axes: { max: number; interval: number }[],
  system: UnitSystem,
  theme: ChartTheme,
  t: Translator['t'],
  top: number,
) {
  const unit = { pressure: system.pressure, velocity: system.velocity, energy: system.energy }
  const names = {
    pressure: t('Pressure ({unit})', { unit: unit.pressure.symbol }),
    velocity: t('Velocity ({unit})', { unit: unit.velocity.symbol }),
    energy: t('Energy ({unit})', { unit: unit.energy.symbol }),
  }
  return quantities.map((q, i) => ({
    type: 'value' as const,
    // a long name (German "Geschwindigkeit") puts its unit on a second line, so it stays inside a low chart
    name: names[q].length > 18 ? names[q].replace(' (', '\n(') : names[q],
    // centered on the chart's height rather than the plot's, so a long name fits a low chart; the rotated text's right is up
    nameTextStyle: { color: theme[`${q}Text`], padding: [0, Math.max(0, plotBottom - top), 0, 0] },
    nameLocation: 'middle' as const,
    nameRotate: 90,
    nameGap: 44,
    position: i === 0 ? ('left' as const) : ('right' as const),
    min: 0,
    max: nth(axes, i).max,
    interval: nth(axes, i).interval,
    axisLine: axisLine(theme.border),
    axisLabel: { color: theme[`${q}Text`], formatter: plain },
    splitLine: { show: i === 0, lineStyle: { color: theme.grid } },
  }))
}

/** Only data: tooltips and sizes are the component's. */
export function interiorOption({
  steps,
  selected,
  mass,
  x,
  show,
  lines,
  system,
  theme,
  animate,
  z1,
  t,
  compact = false,
  pressureAxis,
  lot = [],
  measured,
}: {
  steps: Step[]
  selected: number
  mass: number
  x: ChartX
  show: ChartShow
  lines: LimitLine[] | undefined
  system: UnitSystem
  theme: ChartTheme
  animate: boolean
  /** The run's burn form z1, for its event line. */
  z1?: number | undefined
  t: Translator['t']
  /** A phone's chart: wider circles for its narrow plot, room for the playback slider's thumb. */
  compact?: boolean
  /** The pressure axis already drawn for this load: kept while no run is higher than it, so a lower run moves the curve and not the axis. */
  pressureAxis?: { max: number; interval: number } | undefined
  /** The selected step at the lot's burn rates, drawn dotted. */
  lot?: PlaybackResult[] | undefined
  /** A measured pressure trace on the model's clock (s, Pa), drawn dotted against time. */
  measured?: { time: readonly number[]; pressure: readonly number[] } | undefined
}) {
  const shown = shownQuantities(show)
  const r = nth(steps, selected).result
  const at = sampler(r.points)
  const drawn = [...steps.map((s) => s.result), ...lot]
  const xs = drawn.flatMap((d) => d.points.map((p) => chartX(p, x, system)))
  const events = chartEvents(r, z1, t)
  // reduce, not a spread: a ladder of long runs passes the engine's argument limit
  const xMax = xs.reduce((a, v) => Math.max(a, v), -Infinity)
  const xMin = xs.reduce((a, v) => Math.min(a, v), Infinity)
  // ECharts drops a mark line on the plot's very edge, so the axis runs 0.5 % past the last muzzle.
  const axisEnd = xMax + (xMax - xMin) * 5e-3
  const eventX = (e: ChartEvent) => {
    const v = chartX(at(e.time), x, system)
    return Number.isFinite(v) ? Math.min(xMax, v) : xMax
  }
  const drawnEvents = events.filter((e) => e.key !== 'z1')
  const rowOf = eventLabelRows(
    numberedEvents(events).map((e) => ({ key: e.key, x: eventX(e) })),
    xMax - xMin,
    compact,
  )
  const pressureIndex = shown.indexOf('pressure')
  // the trace within the selected step's shot: before ignition and after the muzzle the model says nothing
  const trace =
    measured && x === 'time' && pressureIndex >= 0
      ? measured.time.flatMap((time, i) =>
          time >= 0 && time <= r.muzzleTime
            ? [[chartX({ time, travel: 0 }, x, system), system.pressure.fromSi(nth(measured.pressure, i))] as const]
            : [],
        )
      : []
  // the pressure axis reaches 10 % past the limit line, so a run close above it does not rescale the axis
  const limitTop = lines?.length ? Math.max(...lines.map((l) => l.y)) : 0
  const maxima = shown.map((q) =>
    drawn.reduce(
      (a, d) => d.points.reduce((b, p) => Math.max(b, chartY(p, q, mass, system)), a),
      q === 'pressure' ? trace.reduce((a, [, y]) => Math.max(a, y), limitTop * 1.1) : 0,
    ),
  )
  const kept = pressureAxis && shown[0] === 'pressure' && nth(maxima, 0) <= pressureAxis.max ? pressureAxis : undefined
  // the kept axis and its interval count, which the other axes take
  const axes = kept ? alignedAxes(maxima.with(0, kept.max), Math.round(kept.max / kept.interval)) : alignedAxes(maxima)
  const curves = curveSeries({
    steps,
    selected,
    mass,
    xAxis: x,
    quantities: shown,
    system,
    theme,
    eventMarks: eventMarkLines(drawnEvents, eventX, rowOf, theme),
    limitMarks: limitMarkLines(lines ?? [], theme),
  })
  const [left, right] = plotEdges(compact)
  const top = plotTop(Math.max(1, ...[...rowOf.values()].map((r) => r + 1)))
  return {
    aria: { enabled: false },
    animation: animate,
    animationDuration: 500,
    animationDurationUpdate: 300,
    textStyle: { color: theme.muted, fontFamily: 'inherit' },
    // room above the plot for the rows of numbered circles
    grid: { left, right, top, bottom: plotBottom },
    xAxis: xAxisOption(x, [xMin, axisEnd], system, theme, t),
    yAxis: yAxisOptions(shown, axes, system, theme, t, top),
    series: [
      ...curves,
      ...lotCurves(lot, { xAxis: x, quantities: shown, mass, system, theme }),
      ...(trace.length
        ? [
            {
              type: 'line' as const,
              name: 'Measured pressure',
              yAxisIndex: pressureIndex,
              data: trace,
              // a lone sample in the shot draws no line, so it gets a marker
              showSymbol: trace.length === 1,
              symbol: trace.length === 1 ? 'circle' : 'none',
              silent: true,
              z: 1,
              lineStyle: { color: theme.foreground, width: 1.5, type: 'dotted' as const },
              itemStyle: { color: theme.foreground },
              emphasis: { disabled: true },
              markPoint: undefined,
              markLine: undefined,
            },
          ]
        : []),
    ],
  }
}

/** The lot's curves: thin, dotted, under the steps' and silent. */
function lotCurves(
  lot: PlaybackResult[],
  o: Pick<CurveSeriesInput, 'xAxis' | 'quantities' | 'mass' | 'system' | 'theme'>,
) {
  return lot.flatMap((r, k) =>
    o.quantities.map((q, axis) => {
      const c = chartSeries(r.points, o.xAxis, q, o.mass, o.system)
      return {
        type: 'line' as const,
        name: `Lot ${k + 1} ${axisNames[q].toLowerCase()}`,
        yAxisIndex: axis,
        data: c.x.map((v, i) => [v, c.y[i]]),
        showSymbol: false,
        symbol: 'none',
        silent: true,
        z: 1,
        lineStyle: { color: o.theme[q], width: 1, type: 'dotted' as const, opacity: 1 },
        itemStyle: { color: o.theme[q] },
        emphasis: { disabled: true },
        markPoint: undefined,
        markLine: undefined,
      }
    }),
  )
}
