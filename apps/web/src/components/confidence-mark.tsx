import { useLingui } from '@lingui/react'
import { Tooltip } from '@mantine/core'
import { TriangleExclamationPoint } from 'lucide-react'
import { useId } from 'react'
import {
  type ConfidenceClass,
  confidenceLabel,
  confidenceTooltipLines,
  type SimulationConfidence,
  simulationConfidenceTooltip,
  type ValueConfidence,
} from '../lib/confidence.ts'
import { tipEvents } from '../lib/theme.ts'

/** Renders a pill showing confidence class and optional tooltip lines on hover, focus and tap. */
function Mark({
  level,
  label,
  lines,
  compact = false,
  printed = false,
}: {
  level: ConfidenceClass
  label: string
  lines: readonly string[]
  compact?: boolean
  printed?: boolean
}) {
  const id = useId()
  const pillClasses = [
    'confidence-pill',
    `confidence-pill-${level}`,
    compact ? 'confidence-pill-compact' : '',
    printed ? 'confidence-pill-printed' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const body = (
    <span className={pillClasses}>
      {level === 'low' && <TriangleExclamationPoint size={12} aria-hidden="true" />}
      <span>{label}</span>
    </span>
  )
  if (printed) {
    return (
      <span className="confidence-mark confidence-mark-printed" data-confidence={level}>
        {body}
      </span>
    )
  }
  return (
    <span className="confidence-wrap">
      <Tooltip
        label={[...new Set(lines)].map((line) => <div key={line}>{line}</div>)}
        events={tipEvents}
        multiline
        maw={320}
      >
        <button
          type="button"
          className="confidence-mark"
          aria-describedby={id}
          data-confidence={level}
        >
          {body}
        </button>
      </Tooltip>
      <span id={id} className="visually-hidden confidence-tip">
        {lines.join(' ')}
      </span>
    </span>
  )
}

/** Compact derived-confidence indicator next to a displayed value; hover, focus or tap names its source and any lowering reason. */
export function ConfidenceMark({
  info,
  compact = false,
  printed = false,
}: {
  info: ValueConfidence
  compact?: boolean
  printed?: boolean
}) {
  const { i18n } = useLingui()
  return (
    <Mark
      level={info.confidence}
      label={confidenceLabel(info.confidence, i18n)}
      lines={confidenceTooltipLines(info, i18n)}
      compact={compact}
      printed={printed}
    />
  )
}

/** Derived peak-pressure confidence indicator shown inline beside Peak pressure, listing all three drivers in its tooltip. */
export function PeakPressureConfidence({
  sim,
  printed = false,
}: {
  sim: SimulationConfidence
  printed?: boolean
}) {
  const { i18n } = useLingui()
  return (
    <Mark
      level={sim.confidence}
      label={confidenceLabel(sim.confidence, i18n)}
      lines={simulationConfidenceTooltip(sim, i18n)}
      compact
      printed={printed}
    />
  )
}
