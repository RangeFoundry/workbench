import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import type { ReactNode } from 'react'
import type { ListedSet } from '../lib/data-sets.ts'
import type { DirectoryState } from '../lib/directory.ts'
import { countText, type ListNoun, widestCount } from '../lib/lists.ts'
import type { Origin } from '../lib/sources.ts'
import { DirectoryFilters, type Scope, type SortColumn } from './directory-table.tsx'
import { LibraryTabs } from './library-tabs.tsx'
import { SetLinkAlert, SetsUnread, SourceFilter } from './list-sources.tsx'
import { BarCount, PageBar } from './page-bar.tsx'

/** The page bar counts `shown` of `total`; `filters` stand beside the search and the source filter. */
export function DirectoryPage({
  title,
  noun,
  shown,
  total,
  status,
  actions,
  state,
  set,
  placeholder,
  columns,
  counts,
  sources,
  dataSets,
  scope,
  filters,
  table,
}: {
  title: MessageDescriptor
  noun: ListNoun
  shown: number
  total: number
  /** After the count, such as the selection. */
  status?: ReactNode
  actions?: ReactNode
  state: DirectoryState
  set: (next: Partial<DirectoryState>) => void
  placeholder: string
  columns: readonly SortColumn[]
  counts: Record<Origin, number>
  sources?: readonly Origin[] | undefined
  /** The data sets this build lists and those switched on: the filter names them, a link to one that is off offers it. */
  dataSets?:
    | { listed: readonly ListedSet[]; on: readonly ListedSet[]; unread?: boolean | undefined }
    | undefined
  scope?: Scope | undefined
  /** After the source filter. */
  filters?: ReactNode
  table: ReactNode
}) {
  const { i18n } = useLingui()
  return (
    <>
      <PageBar
        title={title}
        translated
        status={
          <>
            <BarCount widest={widestCount(i18n, total, noun)}>
              {countText(i18n, shown, total, noun)}
            </BarCount>
            {status}
          </>
        }
        actions={actions}
      />
      <LibraryTabs />
      <div className="directory">
        {dataSets && <SetLinkAlert src={state.sources} {...dataSets} />}
        {dataSets?.unread && <SetsUnread />}
        <DirectoryFilters
          query={state.query}
          onQuery={(q) => set({ query: q })}
          placeholder={placeholder}
          sorting={{ columns, sort: state.sort, onSort: (sort) => set({ sort }) }}
          scope={scope}
        >
          <SourceFilter
            src={state.sources}
            counts={counts}
            sources={sources}
            sets={dataSets?.on}
            onChange={(src) => set({ sources: src })}
          />
          {filters}
        </DirectoryFilters>
        {table}
      </div>
    </>
  )
}
