import type { I18n, MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { Button, type ComboboxData, Loader, SegmentedControl, Select, Switch, TextInput } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import type { ConfidenceClass } from '@rangefoundry/schema'
import { Funnel, Search } from 'lucide-react'
import { type ReactNode, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from '@/platform/link.tsx'
import { useTranslation } from '../i18n/language.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { completeFirst } from '../lib/complete-records.ts'
import { classOnly } from '../lib/confidence.ts'
import { useOnSets } from '../lib/data-set-choice.ts'
import { type ListedSet, useDataSets } from '../lib/data-sets.ts'
import { originOf } from '../lib/sources.ts'
import type { UnitSystem } from '../lib/units.ts'
import { AppModal } from './app-modal.tsx'
import { ConfidenceMark } from './field-table.tsx'
import { MissingMark } from './missing-mark.tsx'
import { SourceMark } from './source-mark.tsx'
import { EmptyNote, ErrorNote } from './states.tsx'
import { useCompleteOnly } from './use-complete-only.ts'

/** Rows drawn at once: a narrower search shows the rest. */
const shownRows = 100
/** One empty catalogue for every render before the rows arrive, so the memos below keep their value. */
const noRows: never[] = []

/** A row of a chooser: a catalogue record, a design of the browser (`origin: 'user'`) or a data set's record (`origin`: the set id). */
export interface ChooserRow {
  id: string
  name: string
  manufacturerName?: string | undefined
  origin?: string | undefined
  confidence?: ConfidenceClass | undefined
}

/** A filter drawn as a select: its options and the rows each option keeps. */
export interface ChooserSelect<R> {
  label: Message
  nothingFound: Message
  /** The options of the loaded catalogue (`catalogue`) or of every row (`rows`). */
  options: (catalogue: readonly R[], rows: readonly R[], t: Translator['t'], i18n: I18n) => ComboboxData
  keep: (row: R, value: string) => boolean
}

/** The options of the values `of` the rows give, each labeled by `label` with its number of rows; a row with several values counts once for each. */
export function countedOptions<R>(
  rows: readonly R[],
  of: (row: R) => string | readonly string[] | undefined,
  label: (value: string) => string,
) {
  const counts = new Map<string, number>()
  for (const r of rows) {
    const values = of(r)
    for (const v of typeof values === 'string' ? [values] : (values ?? []))
      if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  return [...counts]
    .map(([value, n]) => ({ value, name: label(value), n }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ value, name, n }) => ({ value, label: `${name} (${n})` }))
}

/** The manufacturer filter of a kind whose catalogue rows name their manufacturer. */
export function manufacturerSelect<R extends ChooserRow & { manufacturer?: string | undefined }>(): ChooserSelect<R> {
  return {
    label: msg('Manufacturer'),
    nothingFound: msg('No manufacturer found'),
    options: (catalogue) => {
      const names = new Map(catalogue.map((r) => [r.manufacturer, r.manufacturerName]))
      return countedOptions(
        catalogue,
        (r) => r.manufacturer,
        (id) => names.get(id) || id,
      )
    },
    keep: (r, v) => r.manufacturer === v,
  }
}

/** A column after the name column: its head, width and the cell text of a row. */
interface ChooserColumn<R> {
  label: Message
  width: string
  cell: (row: R, system: UnitSystem, t: Translator['t'], i18n: I18n) => string
}

/** What a chooser's dialog says, each a message of one record kind. */
interface ChooserTexts {
  title: Message
  close: Message
  search: Message
  help: Message
  /** The head of the name column. */
  column: Message
  list: Message
  preview: Message
  loading: Message
  /** `{total}` */
  all: Message
  /** `{found}` of `{total}` */
  some: Message
  /** `{found}` of `{total}`, `{shown}` shown */
  cut: Message
  errorTitle: Message
  errorText: Message
  empty: Message
  /** What the dialog says when the kind has no record at all; absent: the note of an empty search. */
  none?: { title: Message; text: Message }
}

/** The note of an empty list: the kind has no record at all (`none`), or nothing matches. */
export function emptyListNote(texts: ChooserTexts, none: boolean): { title: Message; text: Message } {
  if (none && texts.none) return texts.none
  return { title: texts.empty, text: msg('Remove a filter or a word.') }
}

/** One record kind of the chooser dialog: texts, catalogue, filters, sorts, ranking, columns and the facts of its preview. */
export interface ChooserKind<R extends ChooserRow> {
  texts: ChooserTexts
  /** The whole catalogue, read once per page load; without it the page gives the rows (`catalogue`). */
  load?: () => Promise<R[]>
  selects: readonly ChooserSelect<R>[]
  /** The first is the default. */
  sorts: readonly { value: string; label: Message }[]
  /** The rows that match `query`, in the order of `sort`. */
  search: (rows: readonly R[], query: string, sort: string) => R[]
  columns: readonly ChooserColumn<R>[]
  facts: (row: R, system: UnitSystem, t: Translator['t'], i18n: I18n) => [Message, string | undefined][]
  /** The page of a catalogue record, if it has one. */
  href?: (row: R) => string | undefined
  /** Values missing (`complete-records.ts`): "Complete records only" hides it, else it follows the complete ones with a mark. */
  incomplete?: (row: R) => boolean
  /** An incomplete row lacks a burn model (a powder), which its mark names. */
  noBurnModel?: true
  /** A kind that data sets hold (bullets, powders): every row shows its source mark, else only a Mine row. */
  sourced?: true
  /** Why the row cannot be chosen: it stays listed, greyed out with the reason. */
  unavailable?: (row: R) => MessageDescriptor | undefined
}

type Catalogue<R> =
  { status: 'loading' } | { status: 'ok'; rows: readonly R[]; sets?: readonly string[] } | { status: 'error' }

/** The catalogue is read when the dialog first opens, again after Retry and when the data sets switched on change. */
function useCatalogue<R>(opened: boolean, load: (() => Promise<R[]>) | undefined) {
  const [state, setState] = useState<Catalogue<R>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const sets = useOnSets()
  useEffect(() => {
    if (!opened || !load || (state.status === 'ok' && state.sets === sets)) return
    let live = true
    setState({ status: 'loading' })
    load().then(
      (rows) => live && setState({ status: 'ok', rows, sets }),
      () => live && setState({ status: 'error' }),
    )
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- a new attempt reads it again
  }, [opened, attempt, sets])
  return { state, retry: () => setAttempt((n) => n + 1) }
}

const keySteps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }

/** Enter chooses the highlighted row, the arrow and page keys move the highlight. */
export function searchKey(e: React.KeyboardEvent<HTMLInputElement>, choose: () => void, move: (by: number) => void) {
  // the Enter that confirms an IME composition picks no row
  if (e.nativeEvent.isComposing) return
  // Ctrl+Enter (Cmd+Enter) stays free for the calculator's run shortcut
  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    choose()
    return
  }
  const step = keySteps[e.key]
  if (step === undefined) return
  e.preventDefault()
  move(step)
}

function statusMessage<R>(state: Catalogue<R>, texts: ChooserTexts, found: number, total: number, t: Translator['t']) {
  if (state.status === 'loading') return t(texts.loading)
  if (state.status === 'error') return ''
  if (found === total) return t(texts.all, { total })
  return found > shownRows ? t(texts.cut, { found, total, shown: shownRows }) : t(texts.some, { found, total })
}

interface RowsProps<R extends ChooserRow> {
  kind: ChooserKind<R>
  id: string
  active: number
  system: UnitSystem
  /** The data sets this build lists, for the marks of their rows. */
  sets: readonly ListedSet[]
  onActive: (i: number) => void
  onChoose: (row: R) => void
}

function ResultRow<R extends ChooserRow>({
  row,
  index,
  kind,
  id,
  active,
  system,
  sets,
  onActive,
  onChoose,
}: RowsProps<R> & { row: R; index: number }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const unavailable = kind.unavailable?.(row)
  return (
    // keyboard: the search box owns the focus and moves the highlight
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- see above
    <div
      id={`${id}-option-${index}`}
      role="option"
      tabIndex={-1}
      // the search box keeps the focus when a row is pressed
      onMouseDown={(e) => e.preventDefault()}
      aria-selected={index === active}
      aria-disabled={unavailable ? true : undefined}
      className="bd-row"
      data-active={index === active || undefined}
      onMouseMove={() => index !== active && onActive(index)}
      onClick={() => unavailable || onChoose(row)}
    >
      <span className="bd-name">
        {row.manufacturerName && <span className="bd-maker">{row.manufacturerName}</span>}
        <span>
          {row.name}
          {(kind.sourced || row.origin === 'user') && <SourceMark origin={originOf(row)} sets={sets} ml="xs" />}
          <ConfidenceMark confidence={classOnly(row.confidence)} />
          {kind.incomplete?.(row) && <MissingMark burn={kind.noBurnModel} />}
        </span>
        {unavailable && <span className="bd-reason">{i18n._(unavailable)}</span>}
      </span>
      {kind.columns.map((c) => (
        <span key={c.label}>{c.cell(row, system, t, i18n)}</span>
      ))}
    </div>
  )
}

function Results<R extends ChooserRow>({
  status,
  retry,
  shown,
  none,
  ...props
}: RowsProps<R> & {
  status: Catalogue<R>['status']
  retry: () => void
  shown: R[]
  /** The kind has no record at all, not even one of this browser. */
  none: boolean
}) {
  const { t } = useTranslation()
  const { texts, columns } = props.kind
  if (status === 'error')
    return (
      <ErrorNote title={t(texts.errorTitle)} onRetry={retry}>
        {t(texts.errorText)}
      </ErrorNote>
    )
  if (shown.length === 0) {
    if (status !== 'ok') return null
    const note = emptyListNote(texts, none)
    return <EmptyNote icon={<Search size={20} aria-hidden="true" />} title={t(note.title)} description={t(note.text)} />
  }
  return (
    <div className="bd-list-wrap">
      <div className="bd-head" aria-hidden="true">
        <span>{t(texts.column)}</span>
        {columns.map((c) => (
          <span key={c.label}>{t(c.label)}</span>
        ))}
      </div>
      <div id={`${props.id}-list`} role="listbox" aria-label={t(texts.list)} className="bd-list">
        {shown.map((row, i) => (
          <ResultRow key={row.id} row={row} index={i} {...props} />
        ))}
      </div>
    </div>
  )
}

/** The highlighted row and the list it was chosen in: another list highlights its first row. */
export interface Highlight {
  list: string
  index: number
}

/** A key of a result list, its row ids in order: the same list, found again, keeps its highlight; a re-sorted one is another list. */
export const listKey = (rows: readonly ChooserRow[]) => rows.map((r) => r.id).join('\n')

/** The row of the list `list` the highlight is on: its first row when the highlight was set in another list. */
export const highlighted = (h: Highlight, list: string) => (h.list === list ? h.index : 0)

/** The highlight moved `by` rows within a list of `length` shown rows. */
export function moveHighlight(h: Highlight, list: string, length: number, by: number): Highlight {
  if (length === 0) return h
  return { list, index: Math.max(0, Math.min(length - 1, highlighted(h, list) + by)) }
}

interface ChooserProps<R extends ChooserRow> {
  kind: ChooserKind<R>
  opened: boolean
  onClose: () => void
  /** What the card's field held when the dialog was opened. */
  text: string
  /** The browser's designs as rows, listed first among equal matches. */
  designs: readonly R[]
  system: UnitSystem
  onChoose: (row: R) => void
  filters?: ReactNode
  count?: number
  chips?: ReactNode
  catalogue?: readonly R[]
}

/** The search box keeps the focus (arrow keys highlight, Enter or a click chooses); `filters` and `chips` hold the kind's own filters for `kind.search`, `count` how many are set, `catalogue` the rows of a kind without `load`. */
export function RecordChooser<R extends ChooserRow>(props: ChooserProps<R>) {
  const { kind, opened, onClose, catalogue: given } = props
  const { t } = useTranslation()
  const read = useCatalogue(opened, kind.load)
  const state = useMemo<Catalogue<R>>(() => (given ? { status: 'ok', rows: given } : read.state), [given, read.state])
  const phone = useMediaQuery('(width < 48em)')
  // each opening mounts a new body, which starts from the card's text and no filter in its first render
  const [opening, setOpening] = useState({ opened, count: 0 })
  if (opening.opened !== opened) setOpening({ opened, count: opening.count + (opened ? 1 : 0) })
  return (
    <AppModal
      opened={opened}
      onClose={onClose}
      title={t(kind.texts.title)}
      size="64rem"
      fullScreen={phone}
      className="bd-modal"
      closeButton={{ 'aria-label': t(kind.texts.close) }}
    >
      <ChooserBody key={opening.count} {...props} state={state} retry={read.retry} phone={phone} />
    </AppModal>
  )
}

function ChooserBody<R extends ChooserRow>({
  kind,
  text,
  designs,
  system,
  onChoose,
  filters,
  count = 0,
  chips,
  state,
  retry,
  phone,
}: ChooserProps<R> & { state: Catalogue<R>; retry: () => void; phone: boolean | undefined }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { texts } = kind
  const [query, setQuery] = useState(text)
  const [picked, setPicked] = useState<readonly string[]>([])
  const [chosenOrigin, setOrigin] = useState('all')
  const [sort, setSort] = useState(kind.sorts[0]?.value ?? '')
  const [highlight, setHighlight] = useState<Highlight>({ list: '', index: 0 })
  const [filtersOpen, setFiltersOpen] = useState(false)
  const id = useId()
  const searchBox = useRef<HTMLInputElement>(null)

  const { listed: dataSets } = useDataSets()
  const catalogue = state.status === 'ok' ? state.rows : noRows
  const rows = useMemo<R[]>(() => [...designs, ...catalogue], [designs, catalogue])
  // the sets with rows here, each a source of its own beside the catalogue and the designs
  const setSources = useMemo(
    () => dataSets.filter((s) => catalogue.some((r) => r.origin === s.id)),
    [dataSets, catalogue],
  )
  // a set switched off since it was chosen shows every source again
  const origin = ['catalogue', 'designs', ...setSources.map((s) => s.id)].includes(chosenOrigin) ? chosenOrigin : 'all'
  const kept = useMemo(
    () =>
      rows.filter(
        (r) =>
          (origin === 'all' || origin === (r.origin === 'user' ? 'designs' : (r.origin ?? 'catalogue'))) &&
          kind.selects.every((s, i) => !picked[i] || s.keep(r, picked[i])),
      ),
    [rows, picked, origin, kind],
  )
  const typed = useDeferredValue(query)
  const [completeOnly, setCompleteOnly] = useCompleteOnly()
  const search = useCallback(
    (q: string) => {
      const found = kind.search(kept, q, sort)
      return kind.incomplete ? completeFirst(found, kind.incomplete, completeOnly) : found
    },
    [kept, kind, sort, completeOnly],
  )
  const results = useMemo(() => search(typed), [search, typed])
  // after a failed read only the error shows, so no listbox or highlight is left behind
  const shownOf = (found: R[]) => (state.status === 'error' ? [] : found.slice(0, shownRows))
  const shown = shownOf(results)
  // the highlight belongs to the list it was set in, so a new list never takes back a later key press
  const list = listKey(results)
  const active = highlighted(highlight, list)
  const current = shown[Math.min(active, shown.length - 1)]
  const optionId = (i: number) => `${id}-option-${i}`
  useEffect(() => {
    if (current) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, current, id])

  const options = useMemo(
    () => kind.selects.map((s) => s.options(catalogue, rows, t, i18n)),
    [kind, catalogue, rows, t, i18n],
  )
  const filterCount = picked.filter(Boolean).length + count + (origin === 'all' ? 0 : 1)
  const message = statusMessage(state, texts, results.length, rows.length, t)

  // the keys act on the list of the text in the box, also before that list has rendered
  function keyList() {
    const found = typed === query ? results : search(query)
    return { list: listKey(found), shown: shownOf(found) }
  }

  function move(by: number) {
    const keys = keyList()
    setHighlight((h) => moveHighlight(h, keys.list, keys.shown.length, by))
  }

  function chooseHighlighted() {
    const keys = keyList()
    choose(keys.shown[Math.min(highlighted(highlight, keys.list), keys.shown.length - 1)])
  }

  function choose(row: R | undefined) {
    if (row && !kind.unavailable?.(row)) onChoose(row)
  }

  const listed = shown.length > 0
  const listAria = { 'aria-controls': `${id}-list`, 'aria-activedescendant': optionId(active) }
  const columns = `minmax(0, 1fr) ${kind.columns.map((c) => c.width).join(' ')}`
  return (
    <div className="bd" style={{ '--bd-columns': columns } as React.CSSProperties}>
      <TextInput
        ref={searchBox}
        data-autofocus
        label={t(texts.search)}
        // a phone keeps the room for results: the help is the empty box's text
        description={phone ? undefined : t(texts.help)}
        placeholder={phone ? t(texts.help) : undefined}
        autoComplete="off"
        value={query}
        rightSection={state.status === 'loading' ? <Loader size="xs" /> : undefined}
        onChange={(e) => setQuery(e.currentTarget.value)}
        // oxlint-disable-next-line jsx-a11y/role-has-required-aria-props -- aria-controls comes with listAria while the list is shown
        role="combobox"
        aria-expanded={listed}
        {...(listed && listAria)}
        aria-autocomplete="list"
        onKeyDown={(e) => searchKey(e, chooseHighlighted, move)}
      />
      <div className="bd-filter-bar">
        <Button
          className="bd-filters-toggle"
          variant="default"
          leftSection={<Funnel size={16} aria-hidden="true" />}
          aria-expanded={filtersOpen}
          aria-controls={`${id}-filters`}
          onClick={() => setFiltersOpen((o) => !o)}
        >
          {filterCount > 0 ? t('Filters ({count})', { count: filterCount }) : t('Filters')}
        </Button>
      </div>
      <div className="bd-filters" id={`${id}-filters`} data-open={filtersOpen}>
        {kind.selects.map((s, i) => (
          <Select
            key={s.label}
            label={t(s.label)}
            placeholder={t('Any')}
            data={options[i] ?? []}
            value={picked[i] || null}
            searchable
            clearable
            nothingFoundMessage={t(s.nothingFound)}
            onChange={(v) => setPicked((p) => kind.selects.map((_, j) => (j === i ? (v ?? '') : (p[j] ?? ''))))}
          />
        ))}
        {filters}
        {kind.incomplete && (
          <Switch
            label={t('Complete records only')}
            checked={completeOnly}
            onChange={(e) => setCompleteOnly(e.currentTarget.checked)}
          />
        )}
        {(designs.length > 0 || setSources.length > 0) && (
          <SegmentedControl
            aria-label={t('Source')}
            data={[
              { value: 'all', label: t('All') },
              { value: 'catalogue', label: t('Catalogue') },
              ...(designs.length > 0 ? [{ value: 'designs', label: t('My designs') }] : []),
              ...setSources.map((s) => ({ value: s.id, label: s.label })),
            ]}
            value={origin}
            onChange={setOrigin}
          />
        )}
        <Select
          className="bd-sort"
          label={t('Sort by')}
          data={kind.sorts.map((o) => ({ value: o.value, label: t(o.label) }))}
          value={sort}
          allowDeselect={false}
          onChange={(v) => {
            if (!v) return
            setSort(v)
            // the choice reorders the list under the search box, which keeps the focus
            searchBox.current?.focus()
          }}
        />
      </div>
      <div className="bd-chip-line">
        {chips}
        <p role="status" className="search-status bd-status">
          {message}
        </p>
      </div>
      <div className="bd-body">
        <Results
          status={state.status}
          retry={retry}
          shown={shown}
          none={rows.length === 0}
          kind={kind}
          id={id}
          active={active}
          system={system}
          sets={dataSets}
          onActive={(index) => setHighlight({ list, index })}
          onChoose={choose}
        />
        {current && !phone && <Preview row={current} kind={kind} system={system} />}
      </div>
    </div>
  )
}

function Preview<R extends ChooserRow>({ row, kind, system }: { row: R; kind: ChooserKind<R>; system: UnitSystem }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const href = row.origin === 'user' ? undefined : kind.href?.(row)
  return (
    <aside className="bd-preview" aria-label={t(kind.texts.preview)}>
      <p className="bd-preview-title">{row.name}</p>
      <dl>
        {kind.facts(row, system, t, i18n).map(([k, v]) => (
          <div key={k}>
            <dt>{t(k)}</dt>
            <dd>{v ?? t('n/a')}</dd>
          </div>
        ))}
      </dl>
      {href && (
        <Link href={href} target="_blank" rel="noopener">
          {t('Open the record')}
          <span className="visually-hidden"> {t('in a new tab')}</span>
        </Link>
      )}
    </aside>
  )
}
