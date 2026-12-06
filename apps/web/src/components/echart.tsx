import { LineChart as Lines } from 'echarts/charts'
import {
  GridComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
} from 'echarts/components'
import { type ECharts, type EChartsCoreOption, init, use as register } from 'echarts/core'
import { LabelLayout } from 'echarts/features'
import { SVGRenderer } from 'echarts/renderers'
import { type KeyboardEvent, useEffect, useId, useRef } from 'react'
import { useTranslation } from '../i18n/language.ts'

// only the parts the charts use, so the chunk stays small (tree-shaken imports)
register([
  Lines,
  GridComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
  LabelLayout,
  SVGRenderer,
])

/** The distance between the first two ticks; NaN when there are fewer than two. */
export const tickStep = (ticks: number[]) => (ticks[1] ?? Number.NaN) - (ticks[0] ?? Number.NaN)

/** The custom properties `names` as colors the SVG and the tooltip resolve themselves, so a chart follows the scheme and prints light with no redraw; a series with such a color sets `emphasis` (`hovered`, or disabled). */
export const chartColors = <K extends string>(names: Record<K, string>) =>
  Object.fromEntries(Object.entries<string>(names).map(([k, n]) => [k, `var(${n})`])) as Record<
    K,
    string
  >

/** A hovered line, point or area a tenth lighter: ECharts lightens it itself, which it cannot do to a `var()` color (it would vanish). */
export const hovered = (color: string) => {
  const lighter = `color-mix(in srgb, ${color}, #fff 10%)`
  return {
    lineStyle: { color: lighter },
    itemStyle: { color: lighter },
    areaStyle: { color: lighter },
  }
}

/** The axis tooltip frame of the charts in the page's colors. */
export const chartTooltip = (c: { bg: string; border: string; fg: string }) => ({
  trigger: 'axis',
  // kept inside the chart: `.chart` clips overflow, so a tooltip past its edge was cut
  confine: true,
  borderRadius: 0,
  backgroundColor: c.bg,
  borderColor: c.border,
  textStyle: { color: c.fg },
})

/** The text of an axis name or tick label. */
export const axisText = (color: string) => ({ color, fontSize: 12 })

/** The chart's print width, px: the A4 column (210 mm less 15 mm margins) at 96 px per inch. */
const printWidth = 680

/** The content width of the nearest ancestor of `node` with a box, px; 0 when none has one. */
function columnWidth(node: HTMLElement) {
  for (let e = node.parentElement; e; e = e.parentElement) {
    if (e.clientWidth === 0) continue
    const s = getComputedStyle(e)
    return e.clientWidth - Number.parseFloat(s.paddingLeft) - Number.parseFloat(s.paddingRight)
  }
  return 0
}

/** SVG renderer, `option` set as a whole on each change; arrow keys, Home and End move the tooltip along series `focus`, `readout` the text a screen reader hears. */
export function EChart({
  option,
  height,
  title,
  description,
  focus = 0,
  readout,
  onRender,
}: {
  option: EChartsCoreOption
  /** Px; without it the box's CSS height, which the chart follows. */
  height?: number | undefined
  title: string
  description: string
  /** Index of the series the keyboard walks. */
  focus?: number
  readout?: (dataIndex: number) => string
  /** Called after each draw, for an overlay that reads the chart's scales. */
  onRender?: ((chart: ECharts) => void) | undefined
}) {
  const box = useRef<HTMLDivElement>(null)
  const chart = useRef<ECharts | null>(null)
  const index = useRef(-1)
  const keys = useRef<HTMLInputElement>(null)
  const id = useId()

  const latest = useRef(option)
  latest.current = option
  /** The option the chart last drew: the mount draws it once, not again in the option effect. */
  const drawn = useRef<typeof option | undefined>(undefined)
  const size = useRef(height)
  size.current = height
  const rendered = useRef(onRender)
  rendered.current = onRender

  // one chart per mount; a hidden tab measures 0 wide, so it draws at the width of the column it shows in (the report has its copy, the chart never overflows) and, with none laid out, waits for its box
  useEffect(() => {
    const node = box.current
    if (!node) return
    /** The height to draw at: the prop, else the box's; a hidden box draws at 320 px. */
    const tall = () => size.current ?? (node.clientHeight || 320)
    let c: ECharts | undefined
    // a view box lets print scale the drawing into a narrower column
    const view = (e: ECharts) =>
      node.querySelector('svg')?.setAttribute('viewBox', `0 0 ${e.getWidth()} ${e.getHeight()}`)
    const start = (width: number) => {
      const made = init(node, undefined, { renderer: 'svg', width, height: tall() })
      made.on('finished', () => {
        view(made)
        rendered.current?.(made)
      })
      made.setOption(latest.current, { notMerge: true })
      drawn.current = latest.current
      chart.current = made
      c = made
    }
    const width = node.clientWidth || columnWidth(node)
    if (width > 0) start(width)
    const seen = new ResizeObserver(() => {
      if (node.clientWidth === 0) return
      if (c) c.resize({ width: node.clientWidth, height: tall() })
      else start(node.clientWidth)
    })
    seen.observe(node)
    // print lays out again without a resize: draw at the print width before the snapshot; `afterprint` may come while the print layout holds, so measure a frame later and when print media stops matching
    const redraw = (width: number) => {
      if (!c) return
      c.resize({ width, height: tall() })
      // the snapshot follows at once: paint now, not on the chart's next frame
      c.getZr().refreshImmediately()
      view(c)
    }
    const before = () => {
      if (node.clientWidth > printWidth) redraw(printWidth)
    }
    let frame = 0
    const after = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (node.clientWidth > 0) redraw(node.clientWidth)
      })
    }
    const media = matchMedia('print')
    const changed = () => {
      if (!media.matches) after()
    }
    // Escape hides the tooltip (WCAG 1.4.13) wherever the pointer or the focus is
    const dismiss = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') c?.dispatchAction({ type: 'hideTip' })
    }
    addEventListener('beforeprint', before)
    addEventListener('afterprint', after)
    media.addEventListener('change', changed)
    addEventListener('keydown', dismiss)
    return () => {
      removeEventListener('beforeprint', before)
      removeEventListener('afterprint', after)
      media.removeEventListener('change', changed)
      cancelAnimationFrame(frame)
      removeEventListener('keydown', dismiss)
      seen.disconnect()
      c?.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    const node = box.current
    if (node && node.clientWidth > 0 && height !== undefined)
      chart.current?.resize({ width: node.clientWidth, height })
  }, [height])

  // the labels and tooltips are written by the option's formatters: a change of language draws them again
  const { language, t } = useTranslation()
  const drawnIn = useRef(language)
  useEffect(() => {
    if (!chart.current || (drawn.current === option && drawnIn.current === language)) return
    chart.current.setOption(option, { notMerge: true })
    drawn.current = option
    drawnIn.current = language
  }, [option, language])

  // the value text a focused slider holds is worded again in the new language
  const valueIn = useRef(language)
  useEffect(() => {
    if (valueIn.current === language) return
    valueIn.current = language
    if (index.current >= 0)
      keys.current?.setAttribute('aria-valuetext', readout?.(index.current) ?? '')
  }, [language, readout])

  /** Shows the tooltip and the slider's value text at data index `to`. */
  const moveTo = (to: number) => {
    index.current = to
    chart.current?.dispatchAction({ type: 'showTip', seriesIndex: focus, dataIndex: to })
    if (!keys.current) return
    keys.current.value = String(to)
    keys.current.setAttribute('aria-valuetext', readout?.(to) ?? '')
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const c = chart.current
    const series = (c?.getOption().series as { data?: unknown[] | undefined }[] | undefined)?.[
      focus
    ]
    const n = series?.data?.length ?? 0
    if (!c || n === 0) return
    const step = Math.max(1, Math.round(n / 50))
    const moves: Record<string, number> = {
      ArrowRight: Math.min(n - 1, index.current + step),
      ArrowLeft: Math.max(0, index.current - step),
      Home: 0,
      End: n - 1,
    }
    const target = moves[e.key]
    if (target === undefined) return
    e.preventDefault()
    moveTo(target)
  }

  const points =
    (option.series as { data?: unknown[] | undefined }[] | undefined)?.[focus]?.data?.length ?? 0
  return (
    <div className="echart">
      <div
        ref={box}
        role="img"
        aria-label={title}
        aria-describedby={`${id}-d`}
        style={{ height }}
      />
      {/* the keyboard's hold on the chart: a slider over the data points, hidden, its focus drawn on the chart */}
      <input
        ref={keys}
        type="range"
        className="visually-hidden echart-keys"
        aria-label={t('{title}, readout', { title })}
        aria-describedby={`${id}-d`}
        aria-keyshortcuts="ArrowLeft ArrowRight Home End"
        min={0}
        max={Math.max(0, points - 1)}
        defaultValue={0}
        onKeyDown={onKey}
        // the first point and its readout at once, not the slider's bare 0
        onFocus={() => moveTo(0)}
        // a change that is no handled key (assistive technology, other keys)
        onChange={(e) => moveTo(Number(e.currentTarget.value))}
        onBlur={() => {
          chart.current?.dispatchAction({ type: 'hideTip' })
          index.current = -1
          keys.current?.removeAttribute('aria-valuetext')
          if (keys.current) keys.current.value = '0'
        }}
      />
      <p id={`${id}-d`} className="visually-hidden">
        {description} {t('Arrow keys move the readout along the curve.')}
      </p>
    </div>
  )
}
