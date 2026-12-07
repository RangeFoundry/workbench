import { useLingui } from '@lingui/react'
import { Button, Popover, Text } from '@mantine/core'
import { useSyncExternalStore } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/install-button.json' with { type: 'json' }
import { NavIcon } from './nav-icons.tsx'

loadEnglish(englishMessages)

/** Chromium's install offer (https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent). */
type InstallOffer = Event & { prompt(): Promise<void> }

let offer: InstallOffer | undefined
const listeners = new Set<() => void>()
const setOffer = (e: InstallOffer | undefined) => {
  offer = e
  for (const l of listeners) l()
}
// at module load, so an offer made before the header renders is kept
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    setOffer(e as InstallOffer)
  })
  window.addEventListener('appinstalled', () => setOffer(undefined))
}
const noSubscription = () => () => {}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The browser's install prompt while it offers one (the offer is used once), else undefined. */
export function useInstall() {
  const current = useSyncExternalStore(
    subscribe,
    () => offer,
    () => undefined,
  )
  return (
    current &&
    (() => {
      setOffer(undefined)
      current.prompt().catch(() => {})
    })
  )
}

/** Safari on an iPhone or iPad in a tab, not opened from the Home Screen: `navigator.standalone` is false there (WebKit only), touch points tell it from a Mac. */
const safariTab = () =>
  'standalone' in navigator && navigator.standalone === false && navigator.maxTouchPoints > 0

/** Install, labelled: while the browser offers its install prompt (Chromium) it opens that, in Safari on an iPhone or iPad a short Add to Home Screen hint; else nothing. In the rail its icon over its label, as Settings. */
export function InstallButton({ rail = false }: { rail?: boolean }) {
  const install = useInstall()
  const { i18n } = useLingui()
  const hint = useSyncExternalStore(noSubscription, safariTab, () => false)
  const label = i18n._({ id: 'install.label', message: 'Install' })
  const title = i18n._({ id: 'install.tooltip', message: 'Install as an app' })
  const button = (onClick?: () => void) =>
    rail ? (
      <button type="button" className="ui-nav-item" title={title} {...(onClick && { onClick })}>
        <NavIcon name="install" />
        <span>{label}</span>
      </button>
    ) : (
      <Button
        variant="default"
        className="install-entry"
        leftSection={<NavIcon name="install" size={16} />}
        title={title}
        {...(onClick && { onClick })}
      >
        {label}
      </Button>
    )
  if (install) return button(install)
  if (!hint) return null
  return (
    <Popover position={rail ? 'right-end' : 'bottom-end'} withArrow shadow="sm" width={260}>
      <Popover.Target>{button()}</Popover.Target>
      <Popover.Dropdown>
        <Text size="sm">
          {i18n._({
            id: 'install.safariHint',
            message: 'Tap Share, then Add to Home Screen.',
          })}
        </Text>
      </Popover.Dropdown>
    </Popover>
  )
}
