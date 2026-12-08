import { Button } from '@mantine/core'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { formatNumber } from '../i18n/number.ts'
import { hasShots, measuredOf } from '../lib/ladder-records.ts'
import { controlSize } from '../lib/theme.ts'
import { formatQuantity } from '../lib/units.ts'
import { measuredCells, StepCompareDrawer, StepRecordDrawer, stepRecords } from './step-record.tsx'
import { useResult } from './workbench-context.ts'
import { loadRatioText, type ShownStep } from './workbench-outcome.ts'
import { flagView, ladderLead, ladderName } from './workbench-readouts.tsx'

const measuredKeys = ['shots', 'mean', 'sd', 'es', 'group', 'signs']

const moves: Record<string, (i: number, last: number) => number> = {
  ArrowDown: (i, last) => Math.min(i + 1, last),
  ArrowUp: (i) => Math.max(i - 1, 0),
  Home: () => 0,
  End: (_, last) => last,
}

/** The ladder's steps as a grid, one row each: the arrow keys, Home and End select a row, and the readouts and the chart follow it; Enter opens the step's range record. Measured columns join once a step has shots. */
export function LadderGrid() {
  const { ok, steps, system, stale, stepValue, select, ladderRecords } = useResult()
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [panel, setPanel] = useState<'record' | 'compare'>()
  const [selectedStep, runId] = [ok?.selected, ok?.id]
  useEffect(() => {
    // the grid's own scroll only, the row clear of the sticky head: scrollIntoView would move the page as well
    const b = box.current
    if (!b || selectedStep === undefined) return
    const fit = () => {
      const row = b.querySelector('tbody > tr[aria-selected="true"]')
      if (!row) return
      const [r, br] = [row.getBoundingClientRect(), b.getBoundingClientRect()]
      const top = br.top + (b.querySelector('thead')?.getBoundingClientRect().height ?? 0)
      const bottom = br.top + b.clientTop + b.clientHeight
      if (r.top < top) b.scrollTop -= top - r.top
      else if (r.bottom > bottom) b.scrollTop += r.bottom - bottom
    }
    fit()
    // a grid hidden in a low window measures nothing: it fits again once shown
    const observer = new ResizeObserver(fit)
    observer.observe(b)
    return () => observer.disconnect()
  }, [selectedStep, runId])
  if (!ok) return null
  const valid = steps.filter((s) => s.body)
  const ratioShown = steps.some((s) => s.d?.ratio !== undefined)
  const records = stepRecords(ok, ladderRecords)
  const measuredShown = records.some(hasShots)
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      return setPanel('record')
    }
    const move = moves[e.key]
    if (!move || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const at = valid.findIndex((s) => s.n - 1 === ok.selected)
    const to = valid[move(Math.max(at, 0), valid.length - 1)]
    if (!to) return
    select(to.n - 1)
    box.current?.querySelector<HTMLElement>(`tr[data-step="${to.n}"]`)?.focus()
  }
  const pressure = (si: number) => formatQuantity('pressure', system, si)
  const range = (s: ShownStep) =>
    s.body &&
    t('{low} to {high}', {
      low: pressure(s.body.pressureRange.lowPressure),
      high: pressure(s.body.pressureRange.highPressure),
    })
  const units = { unit: system.pressure.symbol }
  const v = { unit: system.velocity.symbol }
  const close = () => setPanel(undefined)
  const selected = steps[ok.selected]
  return (
    <>
      <div className="ladder-grid-bar">
        <Button
          variant="default"
          size={controlSize.row.button}
          onClick={() => setPanel('record')}
          disabled={!selected?.body}
        >
          {steps.length > 1
            ? t('Range record, step {label}', { label: selected?.label ?? '' })
            : t('Range record')}
        </Button>
        <Button variant="default" size={controlSize.row.button} onClick={() => setPanel('compare')}>
          {t('Compare A and B')}
        </Button>
      </div>
      {steps.length > 1 && (
        <div ref={box} className="ladder-grid-scroll">
          <table
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role -- the data grid pattern of the ARIA Authoring Practices: its rows take the focus and the arrow keys
            role="grid"
            className="ladder-grid"
            aria-label={t('{ladder} steps', { ladder: ladderName(ok, t) })}
            aria-readonly="true"
            data-stale={stale || undefined}
          >
            <thead>
              {measuredShown && (
                <tr className="ladder-grid-groups">
                  <th scope="colgroup" colSpan={ratioShown ? 8 : 7}>
                    {t('Simulation, not load data')}
                  </th>
                  <th scope="colgroup" colSpan={6}>
                    {t('Measured: your range records')}
                  </th>
                </tr>
              )}
              <tr>
                <th scope="col">{t('Step')}</th>
                <th scope="col" className="num">
                  {ladderLead(ok, t)[0]}
                </th>
                <th scope="col" className="num">
                  {t('Peak ({unit})', units)}
                </th>
                <th scope="col" className="num">
                  {t('% of Pmax')}
                </th>
                <th scope="col" className="num">
                  {t('Pressure range ({unit})', units)}
                </th>
                <th scope="col" className="num">
                  {t('Velocity ({unit})', { unit: system.velocity.symbol })}
                </th>
                {ratioShown && <th scope="col">{t('Case fill')}</th>}
                <th scope="col">{t('Flags')}</th>
                {measuredShown && (
                  <>
                    <th scope="col" className="num measured-start">
                      {t('Shots')}
                    </th>
                    <th scope="col" className="num">
                      {t('Mean ({unit})', v)}
                    </th>
                    <th scope="col" className="num">
                      {t('SD ({unit})', v)}
                    </th>
                    <th scope="col" className="num">
                      {t('ES ({unit})', v)}
                    </th>
                    <th scope="col" className="num">
                      {t('Group ({unit})', { unit: system.length.symbol })}
                    </th>
                    <th scope="col">{t('Pressure signs')}</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody onKeyDown={onKeyDown}>
              {steps.map((s) => {
                const selected = s.n - 1 === ok.selected
                return (
                  <tr
                    key={s.n}
                    data-step={s.n}
                    aria-selected={selected}
                    aria-disabled={!s.body || undefined}
                    tabIndex={s.body ? (selected ? 0 : -1) : undefined}
                    onClick={() => s.body && select(s.n - 1)}
                  >
                    <td>{s.main ? t('{label}, as entered', { label: s.label }) : s.label}</td>
                    <td className="num">{stepValue(s)}</td>
                    <td className="num">
                      {s.body && pressure(s.body.pressureRange.nominalPressure)}
                    </td>
                    <td className="num">
                      {s.d?.ofMax
                        ? `${formatNumber(s.d.ofMax.percent, 0)} %`
                        : s.body && t('no limit')}
                    </td>
                    <td className="num">{range(s)}</td>
                    <td className="num">
                      {s.body && formatQuantity('velocity', system, s.body.result.muzzleVelocity)}
                    </td>
                    {ratioShown && <td>{s.at && s.d && loadRatioText(s.at, s.d.ratio, t)}</td>}
                    <td>{s.flag || s.error ? flagView(s.flag ?? t('model error')) : t('none')}</td>
                    {measuredShown &&
                      measuredCells(measuredOf(records[s.n - 1]), system, t).map((c, i) => (
                        <td
                          key={measuredKeys[i]}
                          className={i === 0 ? 'num measured-start' : i < 5 ? 'num' : undefined}
                        >
                          {c}
                        </td>
                      ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <StepRecordDrawer opened={panel === 'record'} onClose={close} />
      <StepCompareDrawer opened={panel === 'compare'} onClose={close} />
    </>
  )
}
