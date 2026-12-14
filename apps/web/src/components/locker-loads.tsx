import { useLingui } from '@lingui/react'
import { useEffect, useState } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import { listTitles } from '../lib/list-titles.ts'
import { openLoadsKey, openOnWorkbench, parseOpenLoads } from '../lib/open-loads.ts'
import englishMessages from '../locales/en/components/locker-loads.json' with { type: 'json' }
import { LibraryTabs } from './library-tabs.tsx'
import { PageBar } from './page-bar.tsx'
import { LinkButton } from './record-actions.tsx'
import { SavedLoadsList, useExportReminder } from './saved-loads.tsx'
import { UnitsIconButton, useUnits } from './units-settings.tsx'

loadEnglish(englishMessages)

/** My Locker's saved loads: a load opens in a tab of the workbench, whose Save options also export them all. */
export function LockerLoads() {
  const { i18n } = useLingui()
  const { system } = useUnits()
  const reminder = useExportReminder()
  /** Counts this page's writes to the store, so the list reads it again. */
  const [tick, setTick] = useState(0)
  const [openIds, setOpenIds] = useState<string[]>([])
  // storage is read after mounting: the prerendered page knows no open loads
  useEffect(() => {
    try {
      setOpenIds(parseOpenLoads(localStorage.getItem(openLoadsKey)).ids)
    } catch {}
  }, [])
  return (
    <>
      <PageBar
        title={listTitles.loads}
        translated
        actions={
          <>
            <LinkButton href="/workbench">
              {i18n._({ id: 'lockerLoads.workbench', message: 'Open the workbench' })}
            </LinkButton>
            <UnitsIconButton />
          </>
        }
      />
      <LibraryTabs />
      <SavedLoadsList
        active
        tick={tick}
        openIds={openIds}
        href="/workbench"
        onOpen={(r, click) => openOnWorkbench(r.id, click)}
        onDeleted={(id) => setOpenIds((ids) => ids.filter((x) => x !== id))}
        onRenamed={() => {}}
        onStored={() => {
          reminder.changed()
          setTick((n) => n + 1)
        }}
        system={system}
      />
    </>
  )
}
