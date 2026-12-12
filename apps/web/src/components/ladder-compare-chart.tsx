import { useTranslation } from '../i18n/language.ts'
import { formatNumber } from '../i18n/number.ts'
import { hasShots, measuredOf } from '../lib/ladder-records.ts'
import { niceTicks } from '../lib/ticks.ts'
import { formatQuantity } from '../lib/units.ts'
import { stepRecords } from './step-record.tsx'
import { useResult } from './workbench-context.ts'

/** Simulated vs. measured muzzle velocity per ladder step (with +-1 SD bars), shown once at least one step has shots. */
export function LadderCompareChart() {
  const { ok, steps, system, stepValue, ladderRecords } = useResult()
  const { t } = useTranslation()
  if (!ok || steps.length <= 1) return null
  const records = stepRecords(ok, ladderRecords)
  if (!records.some(hasShots)) return null

  const rows = steps.flatMap((s, i) => {
    if (!s.body) return []
    const sim = system.velocity.fromSi(s.body.result.muzzleVelocity)
    const rec = records[i]
    const v = rec ? measuredOf(rec)?.velocity : undefined
    const mean = v ? system.velocity.fromSi(v.mean) : undefined
    const sd = v?.standardDeviation !== undefined ? system.velocity.fromSi(v.standardDeviation) : undefined
    return [{ n: s.n, label: stepValue(s), sim, simSi: s.body.result.muzzleVelocity, mean, sd }]
  })
  if (rows.length < 2 || !rows.some((r) => r.mean !== undefined)) return null

  const allV = rows.flatMap((r) => [
    r.sim,
    ...(r.mean !== undefined ? [r.mean - (r.sd ?? 0), r.mean + (r.sd ?? 0)] : []),
  ])
  const lo = Math.min(...allV)
  const hi = Math.max(...allV)
  const pad = Math.max((hi - lo) * 0.12, 5)
  const ticks = niceTicks(Math.max(0, lo - pad), hi + pad)
  const yMin = ticks[0] ?? 0
  const yMax = ticks.at(-1) ?? hi + pad
  const span = Math.max(yMax - yMin, 1)

  const [w, h] = [640, 210]
  const [left, right, top, bottom] = [56, 36, 16, 36]
  const plotW = w - left - right
  const plotH = h - top - bottom
  const xAt = (i: number) => left + (rows.length > 1 ? (i / (rows.length - 1)) * plotW : plotW / 2)
  const yAt = (v: number) => top + plotH - ((v - yMin) / span) * plotH
  const simPath = rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(r.sim).toFixed(1)}`).join(' ')
  const unit = system.velocity.symbol
  const title = t('Simulated vs. measured velocity ({unit})', { unit })

  return (
    <figure className="ladder-compare">
      <div className="ladder-compare-head">
        <h3>{title}</h3>
        <div className="ladder-compare-key" aria-hidden="true">
          <span className="ladder-key-sim">{t('Simulated')}</span>
          <span className="ladder-key-meas">{t('Measured mean (±1 SD)')}</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="ladder-compare-svg" role="img" aria-label={title}>
        <title>{title}</title>
        {ticks.map((tick) => {
          const y = yAt(tick)
          return (
            <g key={tick}>
              <line x1={left} x2={w - right} y1={y} y2={y} className="compare-grid" />
              <text x={left - 8} y={y + 4} textAnchor="end" className="compare-tick">
                {formatNumber(tick, 0)}
              </text>
            </g>
          )
        })}
        <path d={simPath} fill="none" className="compare-sim-line" />
        {rows.map((r, i) => {
          const x = xAt(i)
          const simY = yAt(r.sim)
          const measY = r.mean !== undefined ? yAt(r.mean) : undefined
          const stepTitle = `${r.label}: ${t('Simulated')} ${formatQuantity('velocity', system, r.simSi)} ${unit}`
          return (
            <g key={r.n}>
              <circle cx={x} cy={simY} r={3.5} className="compare-sim-dot">
                <title>{stepTitle}</title>
              </circle>
              {measY !== undefined && r.mean !== undefined && (
                <>
                  {r.sd !== undefined && r.sd > 0 && (
                    <line x1={x} x2={x} y1={yAt(r.mean + r.sd)} y2={yAt(r.mean - r.sd)} className="compare-sd-bar" />
                  )}
                  <circle cx={x} cy={measY} r={4.5} className="compare-meas-dot">
                    <title>
                      {r.label}: {formatNumber(r.mean, 1)} {unit}
                    </title>
                  </circle>
                </>
              )}
              {(rows.length <= 8 || i === 0 || i === rows.length - 1 || i % Math.ceil(rows.length / 6) === 0) && (
                <text x={x} y={h - 10} textAnchor="middle" className="compare-tick">
                  {r.label}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </figure>
  )
}
