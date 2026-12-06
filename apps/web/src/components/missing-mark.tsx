import { Badge } from '@mantine/core'
import { useTranslation } from '../i18n/language.ts'

/** The plain mark of a record with values missing (`complete-records.ts`), after its name; `burn` names the gap of a powder without a burn model. */
export function MissingMark({ burn = false }: { burn?: boolean | undefined }) {
  const { t } = useTranslation()
  return (
    <Badge ml="xs" variant="light" color="gray">
      {burn ? t('No burn model') : t('Values missing')}
    </Badge>
  )
}
