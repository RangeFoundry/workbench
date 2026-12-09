import { useLingui } from '@lingui/react'
import { Affix, Button, Group, Notification, Text } from '@mantine/core'
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import type { LinguiSay } from '../i18n/translate.ts'
import { controlSize } from '../lib/theme.ts'
import englishMessages from '../locales/en/components/confirm.json' with { type: 'json' }
import { AppModal } from './app-modal.tsx'
import { useRoute } from './use-route.ts'

loadEnglish(englishMessages)

type Ask = {
  title: string
  message?: ReactNode
  /** The label of the button that goes ahead, a verb: Delete, Replace, Leave. */
  confirmLabel: string
  cancelLabel?: string
  /** A second way ahead, between Cancel and the confirm button. */
  alternativeLabel?: string
  danger?: boolean
}
/** The button pressed; undefined for Cancel, Escape or a click outside. */
type Answer = 'confirm' | 'alternative' | undefined
type Pending = Ask & { resolve: (answer: Answer) => void }
type Offer = { text: LinguiSay; undo: () => unknown; n: number; scope?: string | undefined }

let queue: Pending[] = []
let offer: Offer | undefined
let n = 0
const listeners = new Set<() => void>()
const emit = () => {
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The button pressed; questions asked together are shown one after another. */
export function choiceDialog(ask: Ask): Promise<Answer> {
  return new Promise((resolve) => {
    queue = [...queue, { ...ask, resolve }]
    emit()
  })
}

/** True on confirm, false on Cancel, Escape or a click outside. */
export const confirmDialog = (ask: Ask) => choiceDialog(ask).then((a) => a === 'confirm')

/** A notice with Undo after a delete that can be taken back; a later one replaces it, and `withdrawUndo(scope)` ends one of `scope`. Its number. */
export function offerUndo(text: LinguiSay, undo: () => unknown, scope?: string) {
  offer = { text, undo, n: ++n, scope }
  emit()
  return n
}

/** The undo scope of the workbench's shown load, withdrawn when another load takes its place. */
export const loadUndo = 'load'

/** Ends the notice of `scope`, whose Undo no longer applies. */
export function withdrawUndo(scope: string) {
  if (offer?.scope === scope) close(offer)
}

/** Whether the notice numbered `k` still shows. */
export const offered = (k: number) => offer?.n === k

const shownMs = 10_000

/** Answers `q`; a question answered already (a second click while it fades) is left alone. */
const answer = (q: Pending | undefined, a: Answer) => {
  if (!q || !queue.includes(q)) return
  queue = queue.filter((x) => x !== q)
  emit()
  q.resolve(a)
}

const close = (o: Offer) => {
  if (offer !== o) return
  offer = undefined
  emit()
}

/** Renders the confirm dialog and the undo notice; mounted once in the providers. */
export function ConfirmHost() {
  const { i18n } = useLingui()
  const { t } = useTranslation()
  const current = useSyncExternalStore(
    subscribe,
    () => queue[0],
    () => undefined,
  )
  const notice = useSyncExternalStore(
    subscribe,
    () => offer,
    () => undefined,
  )
  // kept while it fades after its answer, so a double click or a held Enter answers one question only
  const [shown, setShown] = useState<Pending>()
  if (!shown && current) setShown(current)
  const open = shown !== undefined && shown === current
  const showing = useRef(shown)
  showing.current = shown

  // a Mantine modal closes on any Escape of the window: this listener comes first (the host renders before the page), so Escape answers the question only
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || !queue.length) return
      e.stopImmediatePropagation()
      e.preventDefault()
      answer(showing.current, undefined)
    }
    window.addEventListener('keydown', onEscape, { capture: true })
    return () => window.removeEventListener('keydown', onEscape, { capture: true })
  }, [])

  /** The notice under the pointer or the focus waits; a later notice starts its own time. */
  const [held, setHeld] = useState<number>()
  useEffect(() => {
    if (!notice || held === notice.n) return
    const t = setTimeout(() => close(notice), shownMs)
    return () => clearTimeout(t)
  }, [notice, held])
  // an Undo for a page that is gone would do nothing, and a question of that page is answered no
  const route = useRoute()
  useEffect(() => {
    if (!offer && !queue.length) return
    const asked = queue
    queue = []
    offer = undefined
    emit()
    for (const q of asked) q.resolve(undefined)
  }, [route])

  return (
    <>
      <AppModal
        opened={open}
        onClose={() => answer(shown, undefined)}
        onExitTransitionEnd={() => setShown(undefined)}
        closeOnEscape={false}
        zIndex={400}
        centered
        closeButton={false}
        title={shown?.title}
      >
        {shown?.message && (
          <Text size="sm" mb="md">
            {shown.message}
          </Text>
        )}
        <Group justify="flex-end" gap="xs">
          {/* the safe answer has the focus: Enter keeps what is there */}
          <Button variant="default" data-autofocus onClick={() => answer(shown, undefined)}>
            {shown?.cancelLabel ?? i18n._({ id: 'confirm.cancel', message: 'Cancel' })}
          </Button>
          {shown?.alternativeLabel && (
            <Button variant="default" onClick={() => answer(shown, 'alternative')}>
              {shown.alternativeLabel}
            </Button>
          )}
          <Button {...(shown?.danger && { color: 'red' })} onClick={() => answer(shown, 'confirm')}>
            {shown?.confirmLabel}
          </Button>
        </Group>
      </AppModal>
      {/* mounted before any notice, so screen readers announce the text when it comes */}
      <Affix position={{ bottom: 16, right: 16 }} zIndex={300}>
        <div role="status">
          {notice && (
            <Notification
              key={notice.n}
              // the live region is the box around it; Mantine's default role is alert
              role="presentation"
              withCloseButton
              closeButtonProps={{
                'aria-label': i18n._({ id: 'confirm.closeNotice', message: 'Close notice' }),
              }}
              onClose={() => close(notice)}
              onMouseEnter={() => setHeld(notice.n)}
              onMouseLeave={() => setHeld(undefined)}
              onFocus={() => setHeld(notice.n)}
              onBlur={() => setHeld(undefined)}
              maw="calc(100vw - 32px)"
            >
              <Group gap="sm" wrap="nowrap">
                <Text size="sm">{notice.text(t, i18n)}</Text>
                <Button
                  size={controlSize.row.button}
                  variant="default"
                  onClick={() => {
                    close(notice)
                    notice.undo()
                  }}
                >
                  {i18n._({ id: 'confirm.undo', message: 'Undo' })}
                </Button>
              </Group>
            </Notification>
          )}
        </div>
      </Affix>
    </>
  )
}
