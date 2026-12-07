import type { ECharts } from 'echarts/core'
import { createContext, type ReactNode, useContext, useMemo, useState } from 'react'
import { formatNumber } from '../i18n/number.ts'
import { niceTicks, tickDecimals } from '../lib/ticks.ts'
import { axisText, chartColors, chartTooltip, EChart, hovered, tickStep } from './echart.tsx'

const tokens = chartColors({
  muted: '--muted',
  border: '--line',
  link: '--link',
  bg: '--page',
  fg: '--ink',
})

/** Smallest and largest value; a loop, as a spread of a long array can overflow the call stack. */
function extent(values: number[]): [number, number] {
  let [lo, hi] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
  for (const v of values) {
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  return [lo, hi]
}

/** A count axis ticks every whole number up to this span. */
const everyCount = 12

/** Nice ticks from `min` up to `max`; `integer` keeps the whole numbers, every one over a short span, for counts such as shot numbers. */
export function axisTicks(min: number, max: number, integer = false) {
  if (integer && max - min <= everyCount)
    return Array.from(
      { length: Math.floor(max) - Math.ceil(min) + 1 },
      (_, i) => Math.ceil(min) + i,
    )
  return niceTicks(min, max).filter((t) => t <= max && (!integer || Number.isInteger(t)))
}

/** The chart's scales and plot area in the overlay's pixels, for marks drawn by `children`. */
interface ChartScale {
  x: (v: number) => number
  y: (v: number) => number
  area: { x: number; y: number; width: number; height: number }
}

const Scale = createContext<ChartScale | undefined>(undefined)

/** The scales of the enclosing `LineChart`, once it has drawn. */
export const useChartScale = () => useContext(Scale)

/** The error bars of `LineChart`'s `bars`, on its scales. */
function ErrorBars({ x, y, bars }: { x: number[]; y: number[]; bars: number[] }) {
  const sc = useChartScale()
  if (!sc) return null
  return (
    <g className="error-bar">
      {x.map((v, i) => {
        const [px, low, high] = [
          sc.x(v),
          sc.y((y[i] ?? 0) - (bars[i] ?? 0)),
          sc.y((y[i] ?? 0) + (bars[i] ?? 0)),
        ]
        return (
          // oxlint-disable-next-line react/no-array-index-key -- one bar per point, in order
          <g key={i}>
            <line x1={px} x2={px} y1={low} y2={high} />
            <line x1={px - 4} x2={px + 4} y1={low} y2={low} />
            <line x1={px - 4} x2={px + 4} y1={high} y2={high} />
          </g>
        )
      })}
    </g>
  )
}

/** The table or readouts beside it carry the data; `children` read its scales with `useChartScale`, `include` widens the y axis for their marks. */
export function LineChart({
  x,
  y,
  xLabel,
  yLabel,
  title,
  description,
  zeroLine = false,
  height = 320,
  fill = false,
  limits = [],
  include = [],
  points = false,
  integerX = false,
  bars,
  children,
}: {
  x: number[]
  y: number[]
  xLabel: string
  yLabel: string
  title: string
  description: string
  zeroLine?: boolean
  /** Rendered height, px. */
  height?: number | undefined
  /** The height its box has by CSS, not `height`. */
  fill?: boolean
  limits?: { y: number; label: string }[]
  include?: number[]
  /** A marker on each point of `x` and `y`. */
  points?: boolean
  integerX?: boolean
  /** A bar of this half length, in the units of `y`, above and below each point (an error bar). */
  bars?: number[]
  children?: ReactNode
}) {
  const [scale, setScale] = useState<ChartScale>()
  const [xMin, xMax] = extent(x)
  // the x axis ends at the data, ticks at nice values up to it
  const xt = axisTicks(xMin, xMax, integerX)
  const spread = bars ? y.flatMap((v, i) => [v - (bars[i] ?? 0), v + (bars[i] ?? 0)]) : []
  const yt = niceTicks(...extent([y, limits.map((l) => l.y), include, spread].flat()))
  const ok = x.length >= 2 && xt.length >= 2 && yt.length >= 2
  const [dx, dy] = [tickDecimals(xt), tickDecimals(yt)]
  // callers pass new arrays on each render: the option follows their values, so a render that changes nothing drawn does not redraw the chart
  const data = JSON.stringify([x, y, limits, xt, yt])
  const option = useMemo(() => {
    if (!ok) return {}
    const text = axisText(tokens.muted)
    const axis = (ticks: number[], name: string, d: number, max: number | undefined) => ({
      type: 'value',
      min: ticks[0],
      max,
      interval: tickStep(ticks),
      name,
      nameLocation: 'middle',
      nameTextStyle: text,
      axisLabel: { ...text, formatter: (v: number) => formatNumber(v, d) },
      axisLine: { show: true, onZero: false, lineStyle: { color: tokens.muted } },
      axisTick: { show: true },
      splitLine: { lineStyle: { color: tokens.border } },
    })
    return {
      animation: false,
      // the axis names inside the chart too, not only the tick labels (containLabel)
      grid: {
        left: 8,
        right: 16,
        top: 12,
        bottom: 8,
        outerBoundsMode: 'same',
        outerBoundsContain: 'all',
      },
      tooltip: {
        ...chartTooltip(tokens),
        valueFormatter: (v: number) => formatNumber(v, dy),
        axisPointer: {
          label: { formatter: ({ value }: { value: number }) => formatNumber(value, dx) },
        },
      },
      xAxis: { ...axis(xt, xLabel, dx, xMax), nameGap: 26 },
      yAxis: { ...axis(yt, yLabel, dy, yt[yt.length - 1]), nameGap: 48 },
      series: [
        {
          type: 'line',
          name: yLabel,
          symbol: points ? 'circle' : 'none',
          lineStyle: { color: tokens.link, width: 2 },
          itemStyle: { color: tokens.link },
          emphasis: hovered(tokens.link),
          data: x.map((v, i) => [v, y[i]]),
          markLine: {
            silent: true,
            symbol: 'none',
            animation: false,
            data: [
              ...(zeroLine && (yt[0] ?? 0) < 0
                ? [
                    {
                      yAxis: 0,
                      lineStyle: { color: tokens.muted, type: [6, 4] },
                      label: { show: false },
                    },
                  ]
                : []),
              ...limits.map((l) => ({
                yAxis: l.y,
                lineStyle: { color: tokens.muted, type: [2, 3] },
                label: {
                  formatter: l.label,
                  position: 'insideEndTop',
                  ...axisText(tokens.muted),
                },
              })),
            ],
          },
        },
      ],
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the option follows the drawn values through `data` (see above)
  }, [ok, data, zeroLine, points, xLabel, yLabel, xMax])
  if (!ok) return null
  /** The scales after a draw; a new state only when the plot area moved, so no draw loop. */
  const measure = (c: ECharts) => {
    // undefined before the grid is laid out and after the chart is disposed
    const at = (point: number[], k: number) => {
      const p = c.isDisposed() ? undefined : c.convertToPixel({ gridIndex: 0 }, point)
      return (Array.isArray(p) ? p[k] : undefined) ?? Number.NaN
    }
    const [xLow, yLow, yHigh] = [xt[0], yt[0], yt[yt.length - 1]]
    if (xLow === undefined || yLow === undefined || yHigh === undefined) return
    const X = (v: number) => at([v, yLow], 0)
    const Y = (v: number) => at([xLow, v], 1)
    const [x0, x1, y0, y1] = [X(xLow), X(xMax), Y(yHigh), Y(yLow)]
    if (![x0, x1, y0, y1].every(Number.isFinite)) return
    const area = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
    setScale((s) =>
      s && JSON.stringify(s.area) === JSON.stringify(area) ? s : { x: X, y: Y, area },
    )
  }
  return (
    <div className="chart line-chart">
      <EChart
        option={option}
        height={fill ? undefined : height}
        title={title}
        description={description}
        readout={(i) =>
          `${xLabel} ${formatNumber(x[i] ?? Number.NaN, dx)}, ${yLabel} ${formatNumber(y[i] ?? Number.NaN, dy)}`
        }
        onRender={children || bars ? measure : undefined}
      />
      {(children || bars) && (
        <svg className="chart-overlay" aria-hidden="true" style={{ height }}>
          <Scale.Provider value={scale}>
            {bars && <ErrorBars x={x} y={y} bars={bars} />}
            {children}
          </Scale.Provider>
        </svg>
      )}
    </div>
  )
}
