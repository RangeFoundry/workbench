import { useSyncExternalStore } from 'react'
import { storedChoice } from '../lib/stored-choice.ts'
import type { InputPanel } from '../lib/workbench.ts'

type MoreState = Partial<Record<InputPanel, boolean>>
const empty: MoreState = {}

/** Parses stored panel preferences: `cartridge:1,firearm:0` plus legacy `cartridge,firearm` entries. */
function parseMore(text: string | null): MoreState {
  if (!text) return empty
  const state: MoreState = {}
  for (const part of text.split(',')) {
    const [panel, flag] = part.split(':')
    if (!panel) continue
    state[panel as InputPanel] = flag !== '0'
  }
  return state
}

function formatMore(state: MoreState): string | null {
  const entries = Object.entries(state).filter(([, v]) => v !== undefined)
  return entries.length > 0 ? entries.map(([k, v]) => `${k}:${v ? '1' : '0'}`).join(',') : null
}

/** Per-card More open/closed preferences, kept per browser so explicit closes persist on tall desktops too. */
const morePrefs = storedChoice<MoreState>('workbenchMore', parseMore, formatMore)

/** Expert mode (`showAllFields` storage key kept for existing browsers): shows every advanced load field and extra simulation readout without opening More. */
const expertMode = storedChoice(
  'showAllFields',
  (text) => text === 'true',
  (on) => (on ? 'true' : null),
)

/** Whether the card's More stands open; falls back to `defaultOpen` only when the user has not stored a choice. */
export const useMoreOpen = (card: InputPanel, defaultOpen = false) => {
  const stored = useSyncExternalStore(morePrefs.subscribe, morePrefs.read, () => empty)[card]
  return stored ?? defaultOpen
}

export function setMoreOpen(card: InputPanel, open: boolean) {
  morePrefs.set({ ...morePrefs.read(), [card]: open })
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
