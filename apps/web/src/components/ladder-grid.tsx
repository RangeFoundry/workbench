import { type KeyboardEvent, useRef } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { formatNumber } from '../i18n/number.ts'
import { formatQuantity } from '../lib/units.ts'
import { useResult } from './workbench-context.ts'
import { loadRatioText, type ShownStep } from './workbench-outcome.ts'
import { flagView, ladderLead, ladderName } from './workbench-readouts.tsx'

const moves: Record<string, (i: number, last: number) => number> = {
  ArrowDown: (i, last) => Math.min(i + 1, last),
  ArrowUp: (i) => Math.max(i - 1, 0),
  Home: () => 0,
  End: (_, last) => last,
}

/** The ladder's steps as a grid, one row each: the arrow keys, Home and End select a row, and the readouts and the chart follow it. */
export function LadderGrid() {
  const { ok, steps, system, stale, stepValue, select } = useResult()
  const { t } = useTranslation()
  const rows = useRef<HTMLTableSectionElement>(null)
  if (!ok) return null
  const valid = steps.filter((s) => s.body)
  const ratioShown = steps.some((s) => s.d?.ratio !== undefined)
  const onKeyDown = (e: KeyboardEvent) => {
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    const at = valid.findIndex((s) => s.n - 1 === ok.selected)
    const to = valid[move(Math.max(at, 0), valid.length - 1)]
    if (!to) return
    select(to.n - 1)
    rows.current?.querySelector<HTMLElement>(`tr[data-step="${to.n}"]`)?.focus()
  }
  const pressure = (si: number) => formatQuantity('pressure', system, si)
  const range = (s: ShownStep) =>
    s.body &&
    t('{low} to {high}', {
      low: pressure(s.body.pressureRange.lowPressure),
      high: pressure(s.body.pressureRange.highPressure),
    })
  const units = { unit: system.pressure.symbol }
  return (
    <div className="ladder-grid-scroll">
      <table
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role -- the data grid pattern of the ARIA Authoring Practices: its rows take the focus and the arrow keys
        role="grid"
        className="ladder-grid"
        aria-label={t('{ladder} steps', { ladder: ladderName(ok, t) })}
        aria-readonly="true"
        data-stale={stale || undefined}
      >
        <thead>
          <tr>
            <th scope="col">{t('Step')}</th>
            <th scope="col">{ladderLead(ok, t)[0]}</th>
            <th scope="col">{t('Peak ({unit})', units)}</th>
            <th scope="col">{t('% of Pmax')}</th>
            <th scope="col">{t('Pressure range ({unit})', units)}</th>
            <th scope="col">{t('Velocity ({unit})', { unit: system.velocity.symbol })}</th>
            {ratioShown && <th scope="col">{t('Case fill')}</th>}
            <th scope="col">{t('Flags')}</th>
          </tr>
        </thead>
        <tbody ref={rows} onKeyDown={onKeyDown}>
          {steps.map((s) => {
            const selected = s.n - 1 === ok.selected
            return (
              <tr
                key={s.n}
                data-step={s.n}
                aria-selected={selected}
                aria-disabled={!s.body || undefined}
                tabIndex={selected ? 0 : -1}
                onClick={() => s.body && select(s.n - 1)}
              >
                <td>{s.main ? t('{label}, as entered', { label: s.label }) : s.label}</td>
                <td className="num">{stepValue(s)}</td>
                <td className="num">{s.body && pressure(s.body.pressureRange.nominalPressure)}</td>
                <td className="num">
                  {s.d?.ofMax ? `${formatNumber(s.d.ofMax.percent, 0)} %` : ''}
                </td>
                <td className="num">{range(s)}</td>
                <td className="num">
                  {s.body && formatQuantity('velocity', system, s.body.result.muzzleVelocity)}
                </td>
                {ratioShown && <td>{s.at && s.d && loadRatioText(s.at, s.d.ratio, t)}</td>}
                <td>{s.flag || s.error ? flagView(s.flag ?? t('model error')) : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
