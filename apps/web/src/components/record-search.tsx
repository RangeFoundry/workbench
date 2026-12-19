import { Button } from '@astryxdesign/core/Button'
import { InputGroup } from '@astryxdesign/core/InputGroup'
import { Spinner } from '@astryxdesign/core/Spinner'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Search, TextSearch, X } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import type { Translator } from '../i18n/translate.ts'
import { apiFetch } from '../lib/api-fetch.ts'
import type { ListOf } from '../lib/api-types.ts'
import { useTypedBeforeHydration } from '../lib/use-typed-before-hydration.ts'

type ApiKind = 'bullets' | 'cartridges' | 'powders'

/** The matches of a list in the browser, 20 at most with the total. */
type Find<T> = (text: string, limit: number) => Promise<ListOf<T>>

type State<T> =
  { status: 'idle' } | { status: 'loading' } | { status: 'ok'; items: T[]; total: number } | { status: 'error' }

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
  const body = await (find?.(text, limit) ?? searchRecords<T>(kind as ApiKind, text, limit, params, signal))
  if (text.length < 2 && body.items.length === 0) return { status: 'idle' }
  return { status: 'ok', items: body.items, total: body.total }
}

const shownMatches = 20
const arrangedPage = 100

function arranged<T>(state: State<T>, arrange: ((items: T[]) => T[]) | undefined): State<T> {
  if (state.status !== 'ok' || !arrange) return state
  const kept = arrange(state.items)
  const total = state.total - (state.items.length - kept.length)
  return { ...state, items: kept.slice(0, shownMatches), total }
}

function statusLine<T>(state: State<T>, typed: boolean, noneText: string, unreachableText: string, t: Translator['t']) {
  if (state.status === 'loading') return t('Searching')
  if (state.status === 'error') return unreachableText
  if (state.status !== 'ok' || !typed) return ''
  if (state.items.length === 0) return noneText
  return state.total > state.items.length
    ? t('{total} found, first {shown} shown', { total: state.total, shown: state.items.length })
    : t('{total} found', { total: state.total })
}

function useTypedQuery(name: string | undefined, setQ: (q: string) => void) {
  useTypedBeforeHydration(name === undefined ? {} : { [name]: setQ })
}

/** Builds the trailing clear or browse Astryx button for RecordSearch. */
function SearchEndButton({
  picked,
  clear,
  browse,
  onBrowse,
}: {
  picked: boolean | undefined
  clear: { label: string; onClear: () => void } | undefined
  browse: { label: string; onOpen: (typed: string) => void } | undefined
  onBrowse: () => void
}) {
  if (picked && clear)
    return (
      <Button
        variant="ghost"
        size="sm"
        isIconOnly
        label={clear.label}
        tooltip={clear.label}
        icon={<X size={14} aria-hidden="true" />}
        onClick={clear.onClear}
      />
    )
  if (!browse) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      isIconOnly
      label={browse.label}
      tooltip={browse.label}
      icon={<TextSearch size={15} aria-hidden="true" />}
      onClick={onBrowse}
    />
  )
}

/** Handles listbox navigation and selection keys for RecordSearch. */
function handleSearchKey(
  e: React.KeyboardEvent<HTMLInputElement>,
  state: {
    q: string
    open: boolean
    activeIndex: number
    options: { id: string; disabled: boolean }[]
    setQ: (q: string) => void
    setOpen: (open: boolean) => void
    setActiveIndex: React.Dispatch<React.SetStateAction<number>>
    submit: (id: string) => void
  },
) {
  const { q, open, activeIndex, options, setQ, setOpen, setActiveIndex, submit } = state
  if (e.key === 'ArrowDown' && options.length > 0) {
    e.preventDefault()
    setOpen(true)
    setActiveIndex((idx) => (idx + 1) % options.length)
    return
  }
  if (e.key === 'ArrowUp' && options.length > 0) {
    e.preventDefault()
    setOpen(true)
    setActiveIndex((idx) => (idx <= 0 ? options.length - 1 : idx - 1))
    return
  }
  if (e.key === 'Escape' && (q !== '' || open)) {
    e.stopPropagation()
    setQ('')
    setOpen(false)
    setActiveIndex(-1)
    return
  }
  if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  const target = activeIndex >= 0 ? options[activeIndex] : options.length === 1 ? options[0] : undefined
  if (target && !target.disabled) submit(target.id)
}

/** Accessible listbox of matched search records styled with Astryx tokens. */
function SearchListbox({
  listId,
  label,
  options,
  activeIndex,
  onSelect,
}: {
  listId: string
  label: string
  options: { id: string; label: string; detail: string | undefined; disabled: boolean }[]
  activeIndex: number
  onSelect: (id: string) => void
}) {
  return (
    <div id={listId} role="listbox" aria-label={label} className="record-search-list astryx-search-listbox">
      {options.map((opt, idx) => (
        <button
          key={opt.id}
          type="button"
          role="option"
          aria-selected={idx === activeIndex}
          aria-disabled={opt.disabled || undefined}
          data-active={idx === activeIndex || undefined}
          className="astryx-search-option"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => !opt.disabled && onSelect(opt.id)}
        >
          <span>{opt.label}</span>
          {opt.detail && (
            <span className="match-detail astryx-search-option-detail">
              <span className="visually-hidden">, </span>
              {opt.detail}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

/** Leading spinner or search glyph for RecordSearch input. */
function searchStartIcon(loading: boolean, chosen: string | undefined, chevron: boolean, label: string) {
  if (loading) return <Spinner size="sm" label={label} />
  if (chosen !== undefined && !chevron) return <Search size={14} aria-hidden="true" />
  return
}

/** Searches records via Astryx TextInput, InputGroup, Button and Spinner with accessible keyboard listbox. */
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
  detail?: ((item: T) => string | undefined) | undefined
  onSelect: (item: T) => void
  noneText: string
  none?: ReactNode
  unreachableText: string
  params?: string
  chosen?: string | undefined
  picked?: boolean
  extra?: { id: string; label: string }[]
  onExtra?: (id: string) => void
  size?: string | undefined
  chevron?: boolean
  browse?: { label: string; onOpen: (typed: string) => void }
  clear?: { label: string; onClear: () => void } | undefined
  arrange?: ((items: T[]) => T[]) | undefined
  unavailable?: ((item: T) => boolean) | undefined
  name?: string | undefined
} & ({ kind: ApiKind; find?: Find<T> } | { kind?: undefined; find: Find<T> })) {
  const { t } = useTranslation()
  const listId = useId()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const typedEarly = useRef(false)
  useTypedQuery(name, (text) => {
    typedEarly.current = text.trim().length >= 2
    setQ(text)
  })
  const [state, setState] = useState<State<T>>({ status: 'idle' })
  const shownParams = useRef(params)
  const arranging = arrange !== undefined

  useEffect(() => {
    if (shownParams.current !== params) {
      shownParams.current = params
      setState({ status: 'idle' })
    }
    const text = q.trim()
    if (text.length < 2 && !find) {
      setState({ status: 'idle' })
      return
    }
    const limit = arranging ? arrangedPage : shownMatches
    const controller = new AbortController()
    const timer = setTimeout(
      async () => {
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
    setOpen(true)
  }, [state])

  const found = arranged(state, arrange)
  const items = found.status === 'ok' ? found.items : []
  const typed = q.trim().toLowerCase()
  const local = extra.filter((e) => e.label.toLowerCase().includes(typed))
  const message = statusLine(found, q.trim() !== '', noneText, unreachableText, t)
  const options = [
    ...local.map((e) => ({ id: `extra:${e.id}`, label: e.label, detail: undefined, disabled: false })),
    ...items.map((item) => ({
      id: item.id,
      label: describe(item),
      detail: detail?.(item),
      disabled: unavailable?.(item) ?? false,
    })),
  ]

  const submit = (id: string) => {
    if (id.startsWith('extra:')) onExtra?.(id.slice('extra:'.length))
    const item = items.find((i) => i.id === id)
    if (item && !unavailable?.(item)) onSelect(item)
    setQ('')
    setOpen(false)
    setActiveIndex(-1)
  }

  const showList = open && options.length > 0
  const loading = state.status === 'loading'

  const startIcon = searchStartIcon(loading, chosen, chevron, t('Searching'))

  const input = (
    <TextInput
      size="sm"
      label={label}
      isLabelHidden={chosen !== undefined}
      {...(chosen !== undefined && { placeholder: chosen })}
      {...(startIcon !== undefined && { startIcon })}
      {...(name !== undefined && { htmlName: name })}
      autoComplete="off"
      value={q}
      role="combobox"
      aria-expanded={showList}
      aria-controls={showList ? listId : undefined}
      aria-autocomplete="list"
      onChange={(next) => {
        setQ(next)
        setOpen(true)
        setActiveIndex(-1)
      }}
      onClick={() => setOpen(true)}
      onKeyDown={(e) => handleSearchKey(e, { q, open, activeIndex, options, setQ, setOpen, setActiveIndex, submit })}
    />
  )

  const endButton = (
    <SearchEndButton
      picked={picked}
      clear={clear}
      browse={browse}
      onBrowse={() => {
        browse?.onOpen(q)
        setQ('')
        setOpen(false)
      }}
    />
  )
  const hasEnd = Boolean((picked && clear) || browse)

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the field's own buttons and links keep its focus on a click
    <div
      className="search astryx-search-wrap"
      data-picked={picked || undefined}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setQ('')
          setOpen(false)
          setActiveIndex(-1)
        }
      }}
      onMouseDown={(e) => {
        if (e.target instanceof Element && e.target.closest('button, a')) e.preventDefault()
      }}
    >
      {hasEnd ? (
        <InputGroup label={label} isLabelHidden size="sm">
          {input}
          {endButton}
        </InputGroup>
      ) : (
        input
      )}
      {showList && (
        <SearchListbox
          listId={listId}
          label={t('Matches')}
          options={options}
          activeIndex={activeIndex}
          onSelect={submit}
        />
      )}
      <p role="status" className="search-status" data-covered={(state.status === 'ok' && showList) || undefined}>
        {message}
      </p>
      {message === noneText && none}
    </div>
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
