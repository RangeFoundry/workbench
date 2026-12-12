import { useSyncExternalStore } from 'react'
import { storedChoice } from '../lib/stored-choice.ts'
import type { InputPanel } from '../lib/workbench.ts'

const none: readonly string[] = []
/** The input cards whose More stands open, kept per browser. */
const openCards = storedChoice<readonly string[]>(
  'workbenchMore',
  (text) => (text ? text.split(',') : none),
  (cards) => (cards.length > 0 ? cards.join(',') : null),
)
/** Expert mode (`showAllFields` storage key kept for existing browsers): shows every advanced load field and extra simulation readout without opening More. */
const expertMode = storedChoice(
  'showAllFields',
  (text) => text === 'true',
  (on) => (on ? 'true' : null),
)

/** Whether the card's More stands open. */
export const useMoreOpen = (card: InputPanel) =>
  useSyncExternalStore(openCards.subscribe, openCards.read, () => none).includes(card)

export function setMoreOpen(card: InputPanel, open: boolean) {
  const rest = openCards.read().filter((c) => c !== card)
  openCards.set(open ? [...rest, card] : rest)
}

/** Opens the More that hides `node`, so focus can reach it. */
export function revealInMore(node: Element | null | undefined) {
  const card = node?.closest<HTMLElement>('.more-fields[hidden]')?.dataset.panel
  if (card) setMoreOpen(card as InputPanel, true)
}

/** Expert mode state, kept per browser, and its setter. */
export function useExpertMode() {
  const on = useSyncExternalStore(expertMode.subscribe, expertMode.read, () => false)
  return [on, expertMode.set] as const
}

/** Sets expert mode directly from commands outside a React hook. */
export const setExpertMode = expertMode.set
