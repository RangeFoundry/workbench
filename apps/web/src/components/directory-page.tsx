import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { useMediaQuery } from '@mantine/hooks'
import { BarCount } from '@rangefoundry/ui'
import { type ReactNode, useCallback } from 'react'
import { useRouter } from '@/platform/navigation.ts'
import { type UsedKind, usePageHost } from '@/platform/page-host.tsx'
import type { ListedSet } from '../lib/data-sets.ts'
import type { DirectoryState } from '../lib/directory.ts'
import { countText, type ListNoun, widestCount } from '../lib/lists.ts'
import { intoParam, readShownLoad } from '../lib/open-loads.ts'
import { workbenchHref } from '../lib/query.ts'
import type { Origin } from '../lib/sources.ts'
import { DirectoryFilters, type Scope, type SortColumn } from './directory-table.tsx'
import { LibraryTabs } from './library-tabs.tsx'
import { SetLinkAlert, SetsUnread, SourceFilter } from './list-sources.tsx'
import { PageBar } from './page-bar.tsx'
import { useSidePane } from './side-pane.tsx'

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
  editing,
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
  dataSets?: { listed: readonly ListedSet[]; on: readonly ListedSet[]; unread?: boolean | undefined } | undefined
  scope?: Scope | undefined
  /** After the source filter. */
  filters?: ReactNode
  table: ReactNode
  /** An open record's editor with its list, in place of the filters and the table (`/cases`). */
  editing?: ReactNode
}) {
  const { i18n } = useLingui()
  const router = useRouter()
  const hosted = usePageHost() !== undefined
  // from 1520 px (95em) list rows open beside the list in the docked side pane (#210 S28)
  const wideDock = useMediaQuery('(width >= 95em)', false, { getInitialValueInEffect: true })
  const onUse = useCallback(
    (kind: UsedKind, id: string) => {
      const base = workbenchHref(kind, id)
      router.push(readShownLoad() ? `${base}&${intoParam}=open` : base)
    },
    [router],
  )
  const side = useSidePane(onUse, wideDock && !hosted)
  return (
    <>
      <PageBar
        title={title}
        translated
        status={
          <>
            <BarCount widest={widestCount(i18n, total, noun)}>{countText(i18n, shown, total, noun)}</BarCount>
            {status}
          </>
        }
        actions={actions}
      />
      <LibraryTabs />
      {editing || (
        <div className="directory" onClickCapture={side.onClickCapture}>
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
      )}
      {side.pane}
    </>
  )
}
