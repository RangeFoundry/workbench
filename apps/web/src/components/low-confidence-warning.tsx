import { useLingui } from '@lingui/react'
import { Badge } from '@mantine/core'
import type { ConfidenceClass } from '@rangefoundry/schema'
import { TriangleExclamationPoint } from 'lucide-react'
import { loadEnglish } from '../i18n/lingui.ts'
import { classOnly } from '../lib/confidence.ts'
import englishMessages from '../locales/en/components/low-confidence-warning.json' with { type: 'json' }
import { ConfidenceMark } from './field-table.tsx'

loadEnglish(englishMessages)

/** The warning of a value, record or result of low confidence: an icon and words, never color alone; one mark for every place that shows low-confidence data. */
export function LowConfidenceWarning() {
  const { i18n } = useLingui()
  return (
    <Badge
      component="span"
      variant="light"
      color="orange"
      size="sm"
      tt="none"
      className="low-confidence-warning"
      leftSection={<TriangleExclamationPoint size={12} aria-hidden="true" />}
    >
      {i18n._({ id: 'lowConfidenceWarning.text', message: 'Low confidence: uncertain values' })}
    </Badge>
  )
}

/** The class of a whole record beside its source: the warning for a low one, else the class word. */
export function RecordClassMark({ confidence }: { confidence: ConfidenceClass | undefined }) {
  return confidence === 'low' ? <LowConfidenceWarning /> : <ConfidenceMark confidence={classOnly(confidence)} />
}
