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
/** The setting "Show all fields": every input card lists the rows of its More. */
const showAllFields = storedChoice(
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

/** The setting's state, kept per browser, and its setter. */
export function useShowAllFields() {
  const on = useSyncExternalStore(showAllFields.subscribe, showAllFields.read, () => false)
  return [on, showAllFields.set] as const
}
