import { type ReactNode, type Ref, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { usePortalBody } from './print.ts'

/** Sized from the SVG's own width and height, which a chart in a hidden tab keeps (its box measures 0); `key`, the chart's key that names its numbered events, follows it. */
export function chartCopy(svg: SVGSVGElement, key?: Element | null): Element[] {
  const clone = svg.cloneNode(true) as SVGSVGElement
  const w = Number(svg.getAttribute('width')) || svg.clientWidth
  const h = Number(svg.getAttribute('height')) || svg.clientHeight
  if (!clone.getAttribute('viewBox') && w && h) clone.setAttribute('viewBox', `0 0 ${w} ${h}`)
  clone.removeAttribute('width')
  clone.removeAttribute('height')
  // ECharts places its SVG absolutely over the chart box; the copy keeps the chart's shape
  clone.removeAttribute('style')
  if (w && h) clone.style.aspectRatio = `${w} / ${h}`
  if (!key) return [clone]
  const keyCopy = key.cloneNode(true) as Element
  keyCopy.removeAttribute('id')
  // drop interactive screen-only buttons (Animate shot, Data) from the printed chart key
  for (const el of keyCopy.querySelectorAll('.chart-data, .screen-only')) el.remove()
  return [clone, keyCopy]
}

/** Never on screen, printed alone while mounted and shown (`<html data-report>`) with no other print mode (`<html data-print>`); the page fills `chartSlot` with a `chartCopy` after each draw. */
export function PrintReport({
  children,
  after,
  chartSlot,
}: {
  children: ReactNode
  /** What follows the chart. */
  after?: ReactNode
  chartSlot?: Ref<HTMLDivElement>
}) {
  const body = usePortalBody()
  // the report prints only while its page is shown: a page kept hidden (Activity) runs this cleanup
  useEffect(() => {
    const html = document.documentElement
    html.dataset.report = ''
    return () => {
      delete html.dataset.report
    }
  }, [])
  if (!body) return null
  return createPortal(
    <div className="print-report">
      {children}
      {chartSlot && <div ref={chartSlot} className="report-chart" />}
      {after}
    </div>,
    body,
  )
}
