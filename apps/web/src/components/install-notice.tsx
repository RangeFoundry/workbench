import { Button } from '@mantine/core'
import { useEffect, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { dismissInstallNotice, installNoticeDue } from '../lib/install-notice.ts'
import { controlSize } from '../lib/theme.ts'
import { Message } from './states.tsx'

/** Whether the notice is due here, read after mounting: the prerendered page has no `navigator`. */
export function useInstallNotice() {
  const [due, setDue] = useState(false)
  useEffect(() => {
    try {
      setDue(installNoticeDue(navigator, localStorage))
    } catch {}
  }, [])
  const dismiss = () => {
    setDue(false)
    try {
      dismissInstallNotice(localStorage)
    } catch {}
  }
  return { due, dismiss }
}

/** Safari keeps a tab's records only 7 days without a visit: add the app first, export for a copy. */
export function InstallNotice({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useTranslation()
  return (
    <Message severity="warning" announce={false}>
      {t(
        'Add the app to the Home Screen (Share, Add to Home Screen) or on a Mac to the Dock (File, Add to Dock) and save there: Safari deletes the records of a site in a tab after 7 days without a visit. Export all (Save options) keeps a copy.',
      )}
      <Button
        display="block"
        variant="default"
        mt="xs"
        size={controlSize.row.button}
        onClick={onDismiss}
      >
        {t('Dismiss')}
      </Button>
    </Message>
  )
}
