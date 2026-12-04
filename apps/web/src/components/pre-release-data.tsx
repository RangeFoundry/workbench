import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { useEffect, useRef } from 'react'
import { reloadIntoNewest } from '@/platform/service-worker.ts'
import { deleteDatabase, recordCount, refusedEvent, updatedEvent } from '@/platform/user-db.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/pre-release-data.json' with { type: 'json' }
import { confirmDialog } from './confirm.tsx'

loadEnglish(englishMessages)

/** Asks about a refused database: after another tab's update (`updatedEvent`) to reload, never to delete; otherwise to delete the pre-release data. */
export async function askAboutRefusal(event: string, i18n: I18n) {
  if (event === updatedEvent) {
    const ok = await confirmDialog({
      title: i18n._({ id: 'preRelease.updatedTitle', message: 'App updated' }),
      message: i18n._({
        id: 'preRelease.updatedMessage',
        message: 'This app was updated in another tab. Reload this tab to keep saving.',
      }),
      confirmLabel: i18n._({ id: 'preRelease.reload', message: 'Reload' }),
    })
    // a plain reload would stay on the old build, which refuses the newer database as pre-release data
    if (ok) await reloadIntoNewest(() => location.reload())
    return
  }
  const ok = await confirmDialog({
    title: i18n._({ id: 'preRelease.title', message: 'Data of a pre-release version' }),
    message: i18n._({
      id: 'preRelease.message',
      message:
        'This browser holds data of a pre-release version of the app, which this version does not read. Delete it to save records in this browser again.',
    }),
    confirmLabel: i18n._({ id: 'preRelease.delete', message: 'Delete' }),
    danger: true,
  })
  // a failed delete asks again after the reload
  if (ok) await deleteDatabase().finally(() => location.reload())
}

/** A database this version refuses, asked once per page load; the page opens the database on mount, as a refusal in a worker never reaches these listeners. */
export function PreReleaseData() {
  const { i18n } = useLingui()
  const asked = useRef(false)
  useEffect(() => {
    const ask = (e: Event) => {
      if (asked.current) return
      asked.current = true
      void askAboutRefusal(e.type, i18n)
    }
    window.addEventListener(refusedEvent, ask)
    window.addEventListener(updatedEvent, ask)
    // the read's own error (refused, or no IndexedDB here) is shown where a page reads
    recordCount().catch(() => {})
    return () => {
      window.removeEventListener(refusedEvent, ask)
      window.removeEventListener(updatedEvent, ask)
    }
  }, [i18n])
  return null
}
