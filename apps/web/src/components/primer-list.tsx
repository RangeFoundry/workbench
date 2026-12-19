import { useLingui } from '@lingui/react'
import { useDeferredValue, useMemo } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import { listTitles } from '../lib/list-titles.ts'
import { kebabValue } from '../lib/list-values.ts'
import { filterText, matchingText } from '../lib/lists.ts'
import { productLabel } from '../lib/manufacturers.ts'
import { type PrimerRow, primerMatches } from '../lib/primer-rows.ts'
import type { Origin } from '../lib/sources.ts'
import { useVisibleRows } from '../lib/visible-rows.ts'
import englishMessages from '../locales/en/components/primer-list.json' with { type: 'json' }
import { DirectoryPage } from './directory-page.tsx'
import { type DirectoryColumn, DirectoryTable, useListState } from './directory-table.tsx'
import { sourceColumn } from './list-sources.tsx'
import { EmptyList } from './states.tsx'

loadEnglish(englishMessages)

/** No user record holds a primer: the catalogue is the list's one source, so the filter filters nothing. */
const primerSources: readonly Origin[] = ['rangefoundry']

/** The primer directory: manufacturer, name, product number, size, magnum flag and priming compound. */
export function PrimerList({ rows: all }: { rows: PrimerRow[] }) {
  const rows = useVisibleRows(all)
  const { i18n } = useLingui()
  const [state, set, clear] = useListState()
  const filters = useDeferredValue(state)
  const shown = useMemo(() => rows.filter((r) => primerMatches(r, filters.query, i18n)), [rows, filters, i18n])
  const named = [matchingText(i18n, state.query)].filter(Boolean)
  const columns: DirectoryColumn<PrimerRow>[] = [
    {
      key: 'name',
      label: /*i18n*/ { id: 'primers.column.name', message: 'Name' },
      value: (r) => r.name,
      cell: (r) => r.name,
    },
    {
      key: 'manufacturer',
      label: /*i18n*/ { id: 'primers.column.manufacturer', message: 'Manufacturer' },
      width: '10.5rem',
      dim: true,
      value: (r) => r.manufacturerName,
      cell: (r) => r.manufacturerName,
    },
    {
      key: 'number',
      wide: true,
      label: /*i18n*/ { id: 'primers.column.number', message: 'Product number' },
      width: '9rem',
      value: (r) => r.productNumber,
      cell: (r) => r.productNumber ?? '',
    },
    {
      key: 'size',
      label: /*i18n*/ { id: 'primers.column.size', message: 'Size' },
      width: '9rem',
      value: (r) => r.size,
      cell: (r) => kebabValue(i18n, r.size),
    },
    {
      key: 'magnum',
      label: /*i18n*/ { id: 'primers.column.magnum', message: 'Magnum' },
      width: '6rem',
      value: (r) => (r.magnum === undefined ? undefined : r.magnum ? 'yes' : 'no'),
      cell: (r) =>
        r.magnum === undefined
          ? ''
          : r.magnum
            ? i18n._({ id: 'primers.yes', message: 'Yes' })
            : i18n._({ id: 'primers.no', message: 'No' }),
    },
    {
      key: 'compound',
      wide: true,
      label: /*i18n*/ { id: 'primers.column.compound', message: 'Compound' },
      width: '10rem',
      value: (r) => r.compound,
      cell: (r) => (r.compound ? kebabValue(i18n, r.compound) : ''),
    },
    sourceColumn<PrimerRow>((r) => r.name),
  ]
  const facts = (r: PrimerRow) =>
    [r.manufacturerName, kebabValue(i18n, r.size), r.compound && kebabValue(i18n, r.compound)]
      .filter(Boolean)
      .join(' · ')
  return (
    <DirectoryPage
      title={listTitles.primers}
      noun="primers"
      shown={shown.length}
      total={rows.length}
      state={state}
      set={set}
      placeholder={i18n._({ id: 'primers.search', message: 'Manufacturer, name or size…' })}
      columns={columns}
      counts={{ rangefoundry: rows.length, user: 0 }}
      sources={primerSources}
      table={
        <DirectoryTable
          rows={shown}
          columns={columns}
          link="name"
          href={(r) => `/primers/${r.id}`}
          facts={facts}
          label={productLabel}
          caption={
            named.length === 0
              ? i18n._({ id: 'primers.all', message: 'All primers' })
              : i18n._({
                  id: 'primers.filtered',
                  message: 'Primers, {filters}',
                  values: { filters: named.join(', ') },
                })
          }
          noun="primers"
          sort={state.sort}
          onSort={(sort) => set({ sort })}
          empty={<EmptyList noun="primers" filters={filterText(named)} onClear={clear} />}
        />
      }
    />
  )
}
