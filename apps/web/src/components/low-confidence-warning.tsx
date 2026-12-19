import { useLingui } from '@lingui/react'
import { Badge } from '@mantine/core'
import type { ConfidenceClass } from '@rangefoundry/schema'
import { TriangleExclamationPoint } from 'lucide-react'
import { loadEnglish } from '../i18n/lingui.ts'
import { classOnly, classWords } from '../lib/confidence.ts'
import englishMessages from '../locales/en/components/low-confidence-warning.json' with { type: 'json' }
import { ConfidenceMark } from './field-table.tsx'

loadEnglish(englishMessages)

/** The warning of a value, record or result of low confidence: an icon and words, never color alone; one mark for every place that shows low-confidence data. */
export function LowConfidenceWarning({ short = false }: { short?: boolean }) {
  const { i18n } = useLingui()
  return (
    <Badge
      component="span"
      variant="light"
      color="orange"
      size="sm"
      tt="none"
      className="low-confidence-warning"
      title={i18n._({ id: 'lowConfidenceWarning.text', message: 'Low confidence: uncertain values' })}
      leftSection={<TriangleExclamationPoint size={12} aria-hidden="true" />}
    >
      {short
        ? i18n._({ id: 'lowConfidenceWarning.short', message: 'Low' })
        : i18n._({ id: 'lowConfidenceWarning.text', message: 'Low confidence: uncertain values' })}
    </Badge>
  )
}

/** The class of a whole record beside its source: the warning for a low one, else the class word; `plain` for a narrow place or one a button cannot be (a list row, a picker's option): short words, no explanation on hover. */
export function RecordClassMark({
  confidence,
  plain = false,
}: {
  confidence: ConfidenceClass | undefined
  plain?: boolean
}) {
  const { i18n } = useLingui()
  if (confidence === 'low') return <LowConfidenceWarning short={plain} />
  if (!confidence || !plain) return <ConfidenceMark confidence={classOnly(confidence)} />
  return (
    <span className="confidence-mark" data-class={confidence}>
      {i18n._(classWords[confidence])}
    </span>
  )
}
