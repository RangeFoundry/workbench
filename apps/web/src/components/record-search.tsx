import {
  ActionIcon,
  CloseButton,
  Combobox,
  Group,
  Loader,
  TextInput,
  type TextInputProps,
  useCombobox,
} from '@mantine/core'
import { Search, TextSearch } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import type { Translator } from '../i18n/translate.ts'
import { apiFetch } from '../lib/api-fetch.ts'
import type { ListOf } from '../lib/api-types.ts'
import { useTypedBeforeHydration } from '../lib/use-typed-before-hydration.ts'

type ApiKind = 'bullets' | 'cartridges' | 'powders'

/** The matches of a list in the browser, 20 at most with the total. */
type Find<T> = (text: string, limit: number) => Promise<ListOf<T>>

type State<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; items: T[]; total: number }
  | { status: 'error' }

/** The API search of one record kind through `apiFetch`; `params` such as `&cartridge=308-win`. */
export async function searchRecords<T>(
  kind: string,
  text: string,
  limit: number,
  params: string,
  signal: AbortSignal,
): Promise<ListOf<T>> {
  const res = await apiFetch(`${kind}?q=${encodeURIComponent(text)}&limit=${limit}${params}`, {
    signal,
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as ListOf<T>
}

/** The matches of the typed text: from `find`, else the API; a first key that finds nothing stays quiet. */
async function matches<T>(
  kind: ApiKind | undefined,
  text: string,
  params: string,
  find: Find<T> | undefined,
  signal: AbortSignal,
  limit: number,
): Promise<State<T>> {
  // the props give `kind` whenever they give no `find`
  const body = await (find?.(text, limit) ?? searchRecords<T>(kind as ApiKind, text, limit, params, signal))
  if (text.length < 2 && body.items.length === 0) return { status: 'idle' }
  return { status: 'ok', items: body.items, total: body.total }
}

/** The matches the field lists. */
const shownMatches = 20
/** The matches read for an `arrange`, which may leave some out. */
const arrangedPage = 100

/** The total less the ones `arrange` left out. shortcut: a match left out beyond the page read still counts in the total; a list query parameter would make it exact. */
function arranged<T>(state: State<T>, arrange: ((items: T[]) => T[]) | undefined): State<T> {
  if (state.status !== 'ok' || !arrange) return state
  const kept = arrange(state.items)
  const total = state.total - (state.items.length - kept.length)
  return { ...state, items: kept.slice(0, shownMatches), total }
}

/** The status line under the field: what the search is doing or found. */
function statusLine<T>(state: State<T>, typed: boolean, noneText: string, unreachableText: string, t: Translator['t']) {
  if (state.status === 'loading') return t('Searching')
  if (state.status === 'error') return unreachableText
  if (state.status !== 'ok' || !typed) return ''
  if (state.items.length === 0) return noneText
  return state.total > state.items.length
    ? t('{total} found, first {shown} shown', { total: state.total, shown: state.items.length })
    : t('{total} found', { total: state.total })
}

/** Clear while a record is chosen, else browse, else the loader, else the chevron: one button at a time keeps the middle of a narrow field free for a click. */
function endSection({
  loading,
  browse,
  clear,
  chevron,
  size,
  onBrowse,
}: {
  loading: boolean
  browse: { label: string } | undefined
  clear: { label: string; onClear: () => void } | undefined
  chevron: boolean
  size: TextInputProps['size']
  onBrowse: () => void
}): ReactNode {
  if (browse)
    return (
      <Group gap={4} wrap="nowrap">
        {loading && <Loader size="xs" />}
        {clear ? (
          // a 24 px target (WCAG 2.5.8)
          <CloseButton size={24} aria-label={clear.label} onClick={clear.onClear} />
        ) : (
          <ActionIcon
            variant="subtle"
            size={size === 'xs' ? 'input-xs' : 'input-sm'}
            aria-label={browse.label}
            onClick={onBrowse}
          >
            <TextSearch size={16} aria-hidden="true" />
          </ActionIcon>
        )}
      </Group>
    )
  if (loading) return <Loader size="xs" />
  return chevron ? <Combobox.Chevron /> : undefined
}

/** Text typed into the prerendered search `name` before hydration becomes its query. */
function useTypedQuery(name: string | undefined, setQ: (q: string) => void) {
  useTypedBeforeHydration(name === undefined ? {} : { [name]: setQ })
}

/** Searches the API list of `kind` (`apiFetch`) 300 ms after the last keystroke, the previous request aborted; `find` gives the matches instead, without the pause; Enter with no match highlighted chooses the only one. */
export function RecordSearch<T extends { id: string }>({
  kind,
  label,
  describe,
  detail,
  onSelect,
  noneText,
  none,
  unreachableText,
  params = '',
  chosen,
  picked,
  extra = [],
  onExtra,
  size,
  chevron = false,
  browse,
  clear,
  find,
  arrange,
  unavailable,
  name,
}: {
  label: string
  describe: (item: T) => string
  /** A match's second line under its name, as a bullet's mass, diameter and source. */
  detail?: ((item: T) => string | undefined) | undefined
  onSelect: (item: T) => void
  noneText: string
  /** The next steps under `noneText` when nothing matches, as browsing all records. */
  none?: ReactNode
  unreachableText: string
  /** Extra query parameters, for example `&cartridge=308-win`. */
  params?: string
  /** The chosen record, or the picker's prompt in the empty field of a compact picker whose label is left to screen readers. */
  chosen?: string | undefined
  /** `chosen` names a record, not the prompt: drawn in the text color. */
  picked?: boolean
  /** Local options listed first, matched by the typed text, such as the browser's bullet designs. */
  extra?: { id: string; label: string }[]
  onExtra?: (id: string) => void
  /** The field's size of the scale (`controlSize` in `theme.ts`); the theme's default without it. */
  size?: TextInputProps['size']
  /** Drawn as a select: a chevron at the end, no search icon. */
  chevron?: boolean
  /** A button at the end of the field that opens a browsing dialog with the typed text. */
  browse?: { label: string; onOpen: (typed: string) => void }
  /** A button that clears the choice, shown while `picked` in place of `browse`. */
  clear?: { label: string; onClear: () => void } | undefined
  /** Orders and filters the matches, as "Complete records only" (`complete-records.ts`). */
  arrange?: ((items: T[]) => T[]) | undefined
  /** A match listed but not choosable, its reason in `describe`. */
  unavailable?: ((item: T) => boolean) | undefined
  /** The input's name, unique on the page: text typed into the prerendered field before hydration becomes the search. */
  name?: string | undefined
} & (
  | { kind: ApiKind; find?: Find<T> }
  /** The matches of the typed text in place of the API search. */
  | { kind?: undefined; find: Find<T> }
)) {
  const { t } = useTranslation()
  const [q, setQ] = useState('')
  // a query typed before hydration has no change event to open the list, so its matches open it
  const typedEarly = useRef(false)
  useTypedQuery(name, (text) => {
    typedEarly.current = text.trim().length >= 2
    setQ(text)
  })
  const [state, setState] = useState<State<T>>({ status: 'idle' })
  const combobox = useCombobox({ onDropdownClose: () => combobox.resetSelectedOption() })

  const shownParams = useRef(params)
  // the page read depends on whether matches are arranged, not on the function, new each render
  const arranging = arrange !== undefined

  useEffect(() => {
    // matches of other params (for example another diameter) must not stay choosable
    if (shownParams.current !== params) {
      shownParams.current = params
      setState({ status: 'idle' })
    }
    const text = q.trim()
    if (text.length < 2 && !find) {
      setState({ status: 'idle' })
      return
    }
    // an `arrange` that leaves matches out reads a longer page, of which 20 are shown
    const limit = arranging ? arrangedPage : shownMatches
    const controller = new AbortController()
    const timer = setTimeout(
      async () => {
        // a first key lists what `find` has for it; with nothing, the field stays quiet
        if (text.length >= 2) setState({ status: 'loading' })
        try {
          const next = await matches<T>(kind, text, params, find, controller.signal, limit)
          if (!controller.signal.aborted) setState(next)
        } catch {
          if (!controller.signal.aborted) setState({ status: 'error' })
        }
      },
      find ? 0 : 300,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q, kind, params, find, arranging])

  useEffect(() => {
    if (!typedEarly.current || state.status !== 'ok') return
    typedEarly.current = false
    combobox.openDropdown()
  }, [state, combobox])

  const found = arranged(state, arrange)
  const items = found.status === 'ok' ? found.items : []
  const typed = q.trim().toLowerCase()
  const local = extra.filter((e) => e.label.toLowerCase().includes(typed))
  const message = statusLine(found, q.trim() !== '', noneText, unreachableText, t)

  const submit = (id: string) => {
    if (id.startsWith('extra:')) onExtra?.(id.slice('extra:'.length))
    const item = items.find((i) => i.id === id)
    if (item && !unavailable?.(item)) onSelect(item)
    setQ('')
    combobox.closeDropdown()
  }
  const shown = [...local.map((e) => `extra:${e.id}`), ...items.map((i) => i.id)]

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the field's own buttons and links keep its focus on a click
    <div
      className="search"
      data-picked={picked || undefined}
      // leaving the search puts the chosen record's name back; its own buttons and links keep the typed text
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setQ('')
      }}
      // Safari and Firefox on macOS do not focus a pressed button: the field keeps the focus, so the text stays for the click
      onMouseDown={(e) => {
        if (e.target instanceof Element && e.target.closest('button, a')) e.preventDefault()
      }}
    >
      <Combobox store={combobox} onOptionSubmit={submit}>
        <Combobox.Target withExpandedAttribute>
          <TextInput
            {...(size !== undefined && { size })}
            label={label}
            {...(chosen !== undefined && {
              labelProps: { className: 'visually-hidden' },
              placeholder: chosen,
            })}
            {...(chosen !== undefined && !chevron && { leftSection: <Search size={16} aria-hidden="true" /> })}
            {...(name !== undefined && { name })}
            autoComplete="off"
            value={q}
            rightSection={endSection({
              loading: state.status === 'loading',
              browse,
              clear: picked ? clear : undefined,
              chevron,
              size,
              onBrowse: () => {
                // the typed text moves into the dialog
                browse?.onOpen(q)
                setQ('')
              },
            })}
            rightSectionPointerEvents={browse ? 'all' : 'none'}
            onChange={(e) => {
              setQ(e.currentTarget.value)
              combobox.openDropdown()
            }}
            onClick={() => combobox.openDropdown()}
            onBlur={() => combobox.closeDropdown()}
            // Enter chooses the highlighted match, else the only one, and must not submit the form; Ctrl+Enter (Cmd+Enter) stays free for the calculator's run shortcut; Escape drops the typed text, not an enclosing dialog
            onKeyDown={(e) => {
              if (e.key === 'Escape' && q !== '') {
                e.stopPropagation()
                setQ('')
                combobox.closeDropdown()
              }
              if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return
              e.preventDefault()
              const [only] = shown
              if (only !== undefined && shown.length === 1 && combobox.getSelectedOptionIndex() === -1) submit(only)
            }}
          />
        </Combobox.Target>
        {/* a border and a shadow: the list stands apart from the page under it (designers.css) */}
        <Combobox.Dropdown className="record-search-list" hidden={items.length === 0 && local.length === 0}>
          <Combobox.Options aria-label={t('Matches')} mah={280} style={{ overflowY: 'auto' }}>
            {local.map((e) => (
              <Combobox.Option value={`extra:${e.id}`} key={`extra:${e.id}`}>
                {e.label}
              </Combobox.Option>
            ))}
            {items.map((item) => (
              <Combobox.Option value={item.id} key={item.id} disabled={unavailable?.(item) ?? false}>
                {describe(item)}
                <MatchDetail text={detail?.(item)} />
              </Combobox.Option>
            ))}
          </Combobox.Options>
        </Combobox.Dropdown>
      </Combobox>
      {/* the list covers the line: its text stays in the live region */}
      <p
        role="status"
        className="search-status"
        data-covered={
          (state.status === 'ok' && combobox.dropdownOpened && items.length + local.length > 0) || undefined
        }
      >
        {message}
      </p>
      {message === noneText && none}
    </div>
  )
}

/** A match's second line; the comma keeps the two lines apart for screen readers. */
function MatchDetail({ text }: { text: string | undefined }) {
  if (!text) return null
  return (
    <span className="match-detail">
      <span className="visually-hidden">, </span>
      {text}
    </span>
  )
}

/** The focus goes back to its opener on close, as a dialog opened before its code has loaded mounts open and cannot return it itself. */
export function useChooser() {
  const [dialog, setDialog] = useState({ text: '', opened: false })
  const opener = useRef<HTMLElement | null>(null)
  return {
    ...dialog,
    open: (text: string, returnTo = document.activeElement as HTMLElement | null) => {
      opener.current = returnTo
      setDialog({ text, opened: true })
    },
    close: () => {
      setDialog((d) => ({ ...d, opened: false }))
      setTimeout(() => opener.current?.focus())
    },
  }
}
