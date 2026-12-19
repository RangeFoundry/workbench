import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Download } from 'lucide-react'
import { useTranslation } from '../i18n/language.ts'
import type { InteriorResponse } from '../lib/api-types.ts'
import { download } from '../lib/download.ts'
import type { UnitSystem } from '../lib/units.ts'

const saveCsv = (text: string, name: string) => download(new Blob([text], { type: 'text/csv;charset=utf-8' }), name)

/** One row per time step, the units in the header; numbers only, no notice. */
export function RunDownloads({
  body,
  charge,
  mass,
  system,
}: {
  body: InteriorResponse
  charge: number
  mass: number
  system: UnitSystem
}) {
  const { t } = useTranslation()
  const icon = <Download size={16} aria-hidden="true" />
  return (
    <div className="run-downloads">
      <HStack gap={2} wrap="wrap">
        <Button
          size="sm"
          variant="secondary"
          icon={icon}
          label={t('Curves (CSV)')}
          onClick={async () => {
            const { curvesCsv } = await import('../lib/run-csv.ts')
            saveCsv(curvesCsv(body.result.points, mass, system, t), 'run-curves.csv')
          }}
        />
        <Button
          size="sm"
          variant="secondary"
          icon={icon}
          label={t('Results (CSV)')}
          onClick={async () => {
            const { resultsCsv } = await import('../lib/run-csv.ts')
            saveCsv(resultsCsv(body, charge, system, t), 'run-results.csv')
          }}
        />
      </HStack>
    </div>
  )
}
