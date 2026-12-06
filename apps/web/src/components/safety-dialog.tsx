import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { ActionIcon, Button, Group, Tooltip } from '@mantine/core'
import { useEffect, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import { safety } from '../lib/safety.ts'
import englishMessages from '../locales/en/components/safety-dialog.json' with { type: 'json' }
import { AppModal } from './app-modal.tsx'
import { NavIcon } from './nav-icons.tsx'

loadEnglish(englishMessages)

/** Browser storage key of the acceptance; a new value asks again after the text changes. */
const ackKey = 'safety-ack'
const ackValue = '4'
/** Where Decline leads: away from the site to the browser's empty page, naming no other site. */
const declineUrl = 'about:blank'
const openEvent = 'safety-open'
const title = /*i18n*/ { id: 'safetyDialog.title', message: 'Safety notice' }
const short = /*i18n*/ { id: 'safetyDialog.button', message: 'Safety' }

/** Whether this browser has accepted the current text of the notice. */
function isSafetyAccepted() {
  try {
    return localStorage.getItem(ackKey) === ackValue
  } catch {
    return false
  }
}

/** Opens the Safety dialog from anywhere on the page. */
export const openSafety = () => window.dispatchEvent(new Event(openEvent))

/** The notice in the language of `say` (English from its catalog for English), with the line that English binds when `bound`. */
function SafetyText({
  say,
  lang,
  bound,
}: {
  say: (text: MessageDescriptor) => string
  lang: string
  bound: boolean
}) {
  return (
    <div lang={lang}>
      {bound && <p className="safety-binding">{say(safety.binding)}</p>}
      <p>{say(safety.intro)}</p>
      <ul>
        {safety.items.map((item) => (
          <li key={item.id}>{say(item)}</li>
        ))}
      </ul>
      <p>{say(safety.outro)}</p>
      <p>{say(safety.confirm)}</p>
    </div>
  )
}

/** The footer: Decline and I accept while the notice is required, else one Close. */
export function SafetyActions({
  required,
  onAccept,
  onDecline,
  onClose,
}: {
  required: boolean
  onAccept: () => void
  onDecline: () => void
  onClose: () => void
}) {
  const { i18n } = useLingui()
  return (
    <Group justify="flex-end" p="md">
      {required ? (
        <>
          <Button variant="default" onClick={onDecline}>
            {i18n._({ id: 'safetyDialog.decline', message: 'Decline' })}
          </Button>
          <Button color="yellow.5" c="dark.9" onClick={onAccept}>
            {i18n._({ id: 'safetyDialog.accept', message: 'I accept' })}
          </Button>
        </>
      ) : (
        <Button variant="default" onClick={onClose}>
          {i18n._({ id: 'safetyDialog.close', message: 'Close' })}
        </Button>
      )}
    </Group>
  )
}

/** On the first visit it must be accepted (no close button, Escape or outside click), Decline leaves the site; a translation stands beside the English text, each with the line that the English text is binding. */
export function SafetyDialog() {
  const { language } = useTranslation()
  const { i18n } = useLingui()
  const translated = language !== 'en'
  const [opened, setOpened] = useState(false)
  const [required, setRequired] = useState(false)
  // accepted on the first visit: no button opened the dialog, so the focus goes to the page's heading
  const [landing, setLanding] = useState(false)
  useEffect(() => {
    if (!isSafetyAccepted()) {
      setRequired(true)
      setOpened(true)
    }
    const open = () => setOpened(true)
    window.addEventListener(openEvent, open)
    return () => window.removeEventListener(openEvent, open)
  }, [])
  const accept = () => {
    try {
      localStorage.setItem(ackKey, ackValue)
    } catch {}
    setLanding(required)
    setRequired(false)
    setOpened(false)
  }
  const decline = () => {
    try {
      localStorage.removeItem(ackKey)
    } catch {}
    window.location.replace(declineUrl)
  }
  return (
    <AppModal
      opened={opened}
      onClose={() => !required && setOpened(false)}
      size={translated ? '60rem' : 'lg'}
      centered
      closeOnEscape={!required}
      closeOnClickOutside={!required}
      returnFocus={!landing}
      onExitTransitionEnd={() => {
        if (!landing) return
        setLanding(false)
        const heading = document.querySelector<HTMLElement>('h1')
        if (!heading) return
        heading.tabIndex = -1
        heading.focus()
      }}
      className="safety-dialog"
      closeButton={false}
      // only the text scrolls: the answers stay in view below it on a short phone screen
      styles={{
        content: { display: 'flex', flexDirection: 'column' },
        body: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto' },
      }}
      title={
        <>
          <NavIcon name="safety" /> {i18n._(title)}
        </>
      }
      // the first focus is on the text, not on a button that Enter would press, and focusable so the keys scroll it
      bodyProps={{ tabIndex: 0, 'data-autofocus': true, className: 'safety-text' }}
      footer={
        <SafetyActions
          required={required}
          onAccept={accept}
          onDecline={decline}
          onClose={() => setOpened(false)}
        />
      }
    >
      <div className="safety-columns">
        <SafetyText say={(text) => linguiOf('en')._(text)} lang="en" bound={translated} />
        {translated && <SafetyText say={(text) => i18n._(text)} lang={language} bound />}
      </div>
    </AppModal>
  )
}

/** An amber outline and icon with ink text (`.safety-light` in globals.css); labeled from 75em, icon only in the phone top bar, screen only. */
export function SafetyBarButton({
  iconOnly = false,
  className,
}: {
  iconOnly?: boolean
  className?: string
}) {
  const icon = <NavIcon name="safety" />
  const { i18n } = useLingui()
  return iconOnly ? (
    <Tooltip label={i18n._(short)}>
      <ActionIcon
        color="yellow"
        variant="light"
        className={`safety-light screen-only ${className ?? ''}`}
        aria-label={i18n._(title)}
        onClick={openSafety}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  ) : (
    <Button
      color="yellow"
      variant="light"
      leftSection={icon}
      className="page-bar-safety safety-light screen-only"
      onClick={openSafety}
    >
      {i18n._(short)}
    </Button>
  )
}
