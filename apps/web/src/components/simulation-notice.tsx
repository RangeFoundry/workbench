import { Badge } from '@astryxdesign/core/Badge'
import { useTranslation } from '../i18n/language.ts'
import { NavIcon } from './nav-icons.tsx'

/** "Simulation, not load data" as an Astryx warning badge beside fitted model views and results. */
export function SimulationNotice({ screenOnly = false }: { screenOnly?: boolean }) {
  const { t } = useTranslation()
  return (
    <span className={screenOnly ? 'notice-text screen-only' : 'notice-text'}>
      <Badge variant="warning" icon={<NavIcon name="safety" size={14} />} label={t('Simulation, not load data')} />
    </span>
  )
}
