import { useLingui } from '@lingui/react'
import { useEffect, useRef } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import { whenAllowed } from '../lib/navigation-guard.ts'
import englishMessages from '../locales/en/components/chunk-reload.json' with { type: 'json' }
import { reloadIntoNewest } from '../platform/service-worker.ts'
import { confirmDialog } from './confirm.tsx'

loadEnglish(englishMessages)

/** Offers a reload when a script of this build no longer loads: the site serves only the newest build, and the worker keeps a page on the build it started with (https://vite.dev/guide/build#load-error-handling). */
export function ChunkReload() {
  const { i18n } = useLingui()
  const asking = useRef(false)
  useEffect(() => {
    const offer = () => {
      // offline a script the worker never stored fails too: the error page says so, a reload would not help
      if (asking.current || navigator.onLine === false) return
      asking.current = true
      void confirmDialog({
        title: i18n._({ id: 'chunkReload.title', message: 'New version' }),
        message: i18n._({
          id: 'chunkReload.message',
          message: 'A new version of this app is online. Reload to keep working.',
        }),
        confirmLabel: i18n._({ id: 'chunkReload.reload', message: 'Reload' }),
      }).then((ok) => {
        asking.current = false
        if (ok) whenAllowed(() => void reloadIntoNewest(() => location.reload()))
      })
    }
    window.addEventListener('vite:preloadError', offer)
    return () => window.removeEventListener('vite:preloadError', offer)
  }, [i18n])
  return null
}
