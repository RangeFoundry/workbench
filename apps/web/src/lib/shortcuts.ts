import type { MessageDescriptor } from '@lingui/core'
import { getHotkeyHandler } from '@mantine/hooks'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/shortcuts.json' with { type: 'json' }

loadEnglish(englishMessages)

type Shortcut = { action: MessageDescriptor; keys: readonly string[]; fields?: boolean }

/** One table for handlers, hints, command keys and help; a key is a `@mantine/hooks` hotkey (`mod` is Ctrl or Cmd on every platform) or one character, which fires outside text fields on any layout, so shift is not checked; `fields` also fires while typing. */
const table = {
  search: {
    action: /*i18n*/ { id: 'shortcuts.action.search', message: 'Search' },
    keys: ['mod+K'],
    fields: true,
  },
  help: {
    action: /*i18n*/ { id: 'shortcuts.action.help', message: 'Keyboard shortcuts' },
    keys: ['?'],
  },
  focusSearch: {
    action: /*i18n*/ { id: 'shortcuts.action.focusSearch', message: 'Search the list' },
    keys: ['/'],
  },
  run: {
    action: /*i18n*/ { id: 'shortcuts.action.run', message: 'Run simulation' },
    keys: ['mod+Enter'],
    fields: true,
  },
  save: {
    action: /*i18n*/ { id: 'shortcuts.action.save', message: 'Save' },
    keys: ['mod+S'],
    fields: true,
  },
  saveAs: {
    action: /*i18n*/ { id: 'shortcuts.action.saveAs', message: 'Save as' },
    keys: ['mod+shift+S'],
    fields: true,
  },
  open: {
    action: /*i18n*/ { id: 'shortcuts.action.open', message: 'Open file' },
    keys: ['mod+O'],
    fields: true,
  },
  // Cmd+Y opens the history on macOS: Ctrl only
  undo: {
    action: /*i18n*/ { id: 'shortcuts.action.undo', message: 'Undo' },
    keys: ['mod+Z'],
  },
  redo: {
    action: /*i18n*/ { id: 'shortcuts.action.redo', message: 'Redo' },
    keys: ['mod+shift+Z', 'ctrl+Y'],
  },
  print: {
    action: /*i18n*/ { id: 'shortcuts.action.print', message: 'Print' },
    keys: ['mod+P'],
    fields: true,
  },
  addShots: {
    action: /*i18n*/ { id: 'shortcuts.action.addShots', message: 'Add shots' },
    keys: ['a'],
  },
  moveShots: {
    action: /*i18n*/ { id: 'shortcuts.action.moveShots', message: 'Move shots' },
    keys: ['m'],
  },
  deleteShots: {
    action: /*i18n*/ { id: 'shortcuts.action.deleteShots', message: 'Delete shots' },
    keys: ['d'],
  },
  prevStep: {
    action: /*i18n*/ { id: 'shortcuts.action.prevStep', message: 'Previous ladder step' },
    keys: ['['],
  },
  nextStep: {
    action: /*i18n*/ { id: 'shortcuts.action.nextStep', message: 'Next ladder step' },
    keys: [']'],
  },
  keepBaseline: {
    action: /*i18n*/ { id: 'shortcuts.action.keepBaseline', message: 'Keep as baseline' },
    keys: ['b'],
  },
} satisfies Record<string, Shortcut>

export type ShortcutId = keyof typeof table
export const shortcuts: Record<ShortcutId, Shortcut> = table

const keysOf = (id: ShortcutId) => shortcuts[id].keys

/** `localStorage` key of the choice to turn the single-key shortcuts off (`off`); absent, they are on. */
export const singleKeysKey = 'single-key-shortcuts'

/** Whether a stored choice leaves the single-key shortcuts on: anything but `off`. */
export const parseSingleKeys = (text: string | null) => text !== 'off'

/** Whether `id` is bound to one character alone, which Settings can turn off. */
export const isSingleKey = (id: ShortcutId) => keysOf(id).every((k) => k.length === 1)
const parts = (k: string) => k.split('+')
const cap = (p: string) => p.charAt(0).toUpperCase() + p.slice(1)

/** The keys as shown in hints: `Ctrl+Shift+Z or Ctrl+Y` (shown as Ctrl on every platform, Cmd works too). */
export const shortcutLabel = (id: ShortcutId) =>
  keysOf(id)
    .map((k) =>
      parts(k)
        .map((p) => (p === 'mod' ? 'Ctrl' : cap(p)))
        .join('+'),
    )
    .join(' or ')

/** The `aria-keyshortcuts` value: each `mod` key as Control and as Meta. */
export const shortcutAriaKeys = (id: ShortcutId) =>
  keysOf(id)
    .flatMap((k) => {
      const named = parts(k)
        .map((p) => (p === 'ctrl' ? 'Control' : cap(p)))
        .join('+')
      return k.includes('mod+') ? [named.replace('Mod', 'Control'), named.replace('Mod', 'Meta')] : [named]
    })
    .join(' ')

/** Mantine's own matcher, which it does not export alone. */
const hits = (k: string, e: KeyboardEvent) => {
  let hit = false
  getHotkeyHandler([[k, () => (hit = true), { preventDefault: false }]])(e)
  return hit
}

/** A single-character key matches without Ctrl or Meta; punctuation keys also allow AltGr (Alt or Ctrl+Alt). */
export const shortcutMatches = (id: ShortcutId, e: KeyboardEvent) =>
  keysOf(id).some((k) => {
    if (k.length !== 1) return hits(k, e)
    if (e.key.toLowerCase() !== k || e.metaKey) return false
    const plain = !e.ctrlKey && !e.altKey
    const altGr = !/^[a-z]$/.test(k) && e.altKey
    return plain || altGr
  })
