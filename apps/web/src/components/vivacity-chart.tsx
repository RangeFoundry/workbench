import { useMemo } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { formatNumber } from '../i18n/number.ts'
import type { Translator } from '../i18n/translate.ts'
import { chartBurntFractions, curveAt, dashes, type FittedPowder, vivacityUnit } from '../lib/burn-rate.ts'
import { niceTicks, tickDecimals } from '../lib/ticks.ts'
import { axisText, chartColors, chartTooltip, EChart, hovered, tickStep } from './echart.tsx'

// the named colors and the series slots 1 to 6
type Tokens = Record<'muted' | 'border' | 'bg' | 'fg' | `${number}`, string>

const tokens: Tokens = chartColors({
  muted: '--muted',
  border: '--line',
  bg: '--surface',
  fg: '--ink',
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((k) => [k, `--series-${k}`])),
})

/** One powder of the chart and its color slot (0 to 5, `--series-<slot + 1>` in tokens-app.css). */
interface Series {
  powder: FittedPowder
  slot: number
}

/** One array for every chart without marks, so its option is not rebuilt on each render. */
const noMarks: Mark[] = []

type Mark = { z: number; label: string }

/** The interval as a band: an invisible lower line, the width stacked on it. */
function bandSeries(series: Series[], tokens: Tokens, t: Translator['t']) {
  return series.flatMap(({ powder: p, slot }) => [
    {
      type: 'line',
      name: t('Interval low'),
      stack: 'band',
      symbol: 'none',
      lineStyle: { opacity: 0 },
      tooltip: { show: false },
      data: chartBurntFractions.map((z) => [z, curveAt(p, z).low ?? curveAt(p, z).value]),
    },
    {
      type: 'line',
      name: t('Interval'),
      stack: 'band',
      symbol: 'none',
      lineStyle: { opacity: 0 },
      areaStyle: { color: tokens[`${slot + 1}`], opacity: 0.2 },
      emphasis: hovered(tokens[`${slot + 1}`] ?? tokens.fg),
      tooltip: { show: false },
      data: chartBurntFractions.map((z) => {
        const v = curveAt(p, z)
        return [z, (v.high ?? v.value) - (v.low ?? v.value)]
      }),
    },
  ])
}

/** Label rows of the marks: one closer than a quarter of the axis to the mark before it in the first row takes the second, so "peak" and "burnout" never overlap. */
const markRows = (marks: Mark[]) =>
  marks.reduce<number[]>((rows, m, i) => {
    const before = marks[i - 1]
    rows.push(before && rows[i - 1] === 0 && Math.abs(m.z - before.z) < 0.25 ? 1 : 0)
    return rows
  }, [])

/** The height of a second row of mark labels, px. */
const markRow = 14

/** The run's events as vertical lines on the burnt-fraction axis. */
function marksSeries(marks: Mark[], tokens: Tokens, small: boolean, t: Translator['t']) {
  if (marks.length === 0) return []
  const rows = markRows(marks)
  return [
    {
      type: 'line',
      name: t('This run'),
      data: [],
      markLine: {
        silent: true,
        symbol: 'none',
        lineStyle: { color: tokens.muted, type: 'dashed' },
        label: {
          color: tokens.muted,
          fontSize: small ? 12 : 11,
          formatter: (d: { name: string }) => d.name,
        },
        data: marks.map((m, i) => ({ xAxis: m.z, name: m.label, label: { distance: 5 + markRow * (rows[i] ?? 0) } })),
      },
    },
  ]
}

/** The ECharts option: one line per powder, with one powder its interval as a band. */
function vivacityOption(
  tokens: Tokens,
  series: Series[],
  height: number | undefined,
  marks: Mark[],
  t: Translator['t'],
) {
  const band = series.length === 1
  const top = Math.max(
    ...series.flatMap(({ powder: p }) => chartBurntFractions.map((z) => curveAt(p, z).high ?? curveAt(p, z).value)),
  )
  const yt = niceTicks(0, top)
  const dy = tickDecimals(yt)
  // the workbench's small figure: 12 px text, half the ticks, the unit in its card title
  const small = height !== undefined && height < 200
  const text = axisText(tokens.muted)
  const raised = markRows(marks).includes(1) ? markRow : 0
  return {
    animation: false,
    // the bottom keeps room for the x axis name below its labels (containLabel counts labels only)
    grid: {
      left: 4,
      // a label on the right edge is centered on its line: with the 1.4.12 letter spacing "burnout" reaches 14 px past it
      right: 20,
      top: (small ? 16 : 28) + raised,
      bottom: small ? 18 : 24,
      containLabel: true,
    },
    tooltip: { ...chartTooltip(tokens), valueFormatter: (v: number) => formatNumber(v, 2) },
    xAxis: {
      type: 'value',
      min: 0,
      max: 1,
      interval: small ? 0.5 : 0.2,
      name: t('Burnt fraction z'),
      nameLocation: 'middle',
      nameGap: small ? 20 : 26,
      nameTextStyle: text,
      axisLabel: { ...text, formatter: (v: number) => formatNumber(v, 1) },
      axisLine: { lineStyle: { color: tokens.muted } },
      splitLine: { lineStyle: { color: tokens.border } },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: yt[yt.length - 1],
      interval: yt.length > 1 ? tickStep(yt) * (small && yt.length > 4 ? 2 : 1) : undefined,
      name: small ? '' : t('Dynamic vivacity, {unit}', { unit: vivacityUnit }),
      nameLocation: 'end',
      nameTextStyle: { ...text, align: 'left' },
      axisLabel: { ...text, formatter: (v: number) => formatNumber(v, dy) },
      axisLine: { show: true, lineStyle: { color: tokens.muted } },
      splitLine: { lineStyle: { color: tokens.border } },
    },
    series: [
      ...(band ? bandSeries(series, tokens, t) : []),
      ...series.map(({ powder: p, slot }) => ({
        type: 'line',
        name: p.label,
        symbol: 'none',
        lineStyle: { color: tokens[`${slot + 1}`], width: 2, type: dashArray(dashes[slot] ?? '') },
        itemStyle: { color: tokens[`${slot + 1}`] },
        emphasis: hovered(tokens[`${slot + 1}`] ?? tokens.fg),
        data: chartBurntFractions.map((z) => [z, curveAt(p, z).value]),
      })),
      ...marksSeries(marks, tokens, small, t),
    ],
  }
}

/** One line per powder, a single powder's interval as a band; the axis texts kept inside the box, so a small chart beside the workbench readouts is not clipped (`apps/docs/docs/models/interior-burn-forms.md`). */
export function VivacityChart({
  series,
  title,
  description,
  height,
  marks = noMarks,
}: {
  series: Series[]
  title: string
  description: string
  /** Px; without it the box's CSS height. */
  height?: number | undefined
  /** Burnt fractions of a run to mark, as shot start, peak pressure and muzzle (workbench). */
  marks?: Mark[] | undefined
}) {
  const { t } = useTranslation()
  const option = useMemo(() => vivacityOption(tokens, series, height, marks, t), [series, height, marks, t])
  return (
    <div className="chart vivacity-chart">
      <EChart
        option={option}
        height={height}
        title={title}
        description={description}
        readout={(i) => {
          const z = chartBurntFractions[i]
          if (z === undefined) return ''
          return [
            `${t('Burnt fraction z')} ${formatNumber(z, 2)}`,
            ...series.map(({ powder: p }) => `${p.label} ${formatNumber(curveAt(p, z).value, 2)}`),
          ].join(', ')
        }}
      />
    </div>
  )
}

/** An SVG dash pattern as ECharts' line type. */
const dashArray = (d: string) => (d === '' ? 'solid' : d.split(' ').map(Number))
