import { useLingui } from '@lingui/react'
import { Button, Title } from '@mantine/core'
import { toSi, type UserCaseRecord } from '@rangefoundry/schema'
import { Plus } from 'lucide-react'
import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useRouter } from '@/platform/navigation.ts'
import { storedRecord } from '@/platform/user-store.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { type CaseRow, caseMatches, userCaseRows } from '../lib/case-rows.ts'
import { catalogueCartridgeId } from '../lib/firearm.ts'
import { listTitles } from '../lib/list-titles.ts'
import { kebabValue } from '../lib/list-values.ts'
import { filterText, matchingText } from '../lib/lists.ts'
import { productLabel } from '../lib/manufacturers.ts'
import { countOrigins, inOrigins, onlyText, originNames, readOrigins, userRecordId } from '../lib/sources.ts'
import { controlSize } from '../lib/theme.ts'
import { formatQuantity, waterVolume } from '../lib/units.ts'
import { useVisibleRows } from '../lib/visible-rows.ts'
import englishMessages from '../locales/en/components/case-list.json' with { type: 'json' }
import { useCaseGroup } from './case-group-editor.tsx'
import { DirectoryPage } from './directory-page.tsx'
import { type DirectoryColumn, DirectoryTable, useListState } from './directory-table.tsx'
import { LibraryCard } from './library-card.tsx'
import { DeleteRow, sourceColumn, UserRecordsFailed, useUserRecords } from './list-sources.tsx'
import { EmptyList, EmptyNote } from './states.tsx'
import { UnitsIconButton, useUnits } from './units-settings.tsx'
import { useRecordNames } from './use-record-names.ts'

loadEnglish(englishMessages)

/** The user's groups are Mine rows, opened in the case group editor beside the list of them, whose cartridge names come from `cartridgeNames` by cartridge id. */
export function CaseList({
  rows: allCatalogue,
  cartridgeNames,
}: {
  rows: CaseRow[]
  cartridgeNames: Record<string, string>
}) {
  const { i18n } = useLingui()
  const { system } = useUnits()
  const router = useRouter()
  /** Counts the editor's writes, so the browser's groups are read again. */
  const [writes, setWrites] = useState(0)
  const group = useCaseGroup(useCallback(() => setWrites((n) => n + 1), []))
  const [records, removeRecord, read, failed, retry] = useUserRecords(writes)
  const removeRow = async (rowId: string, name: string) => {
    await removeRecord(rowId, name)
    const id = userRecordId(rowId)
    if (id && !(await storedRecord(id).catch(() => true))) group.forget(id)
  }
  const catalogue = useVisibleRows(allCatalogue)
  const groups = records.filter((r): r is UserCaseRecord => r.kind === 'case')
  const openRow = (r: CaseRow) => {
    // the open group's own card: the editor is ahead of the list, which a later write reads again
    if (group.editing && userRecordId(r.id) === group.openId) return
    const record = groups.find((g) => g.id === userRecordId(r.id))
    if (record) group.open(record)
  }
  // a cartridge the lists leave out (retired) is named by its own record
  const unlisted = groups
    .map((g) => catalogueCartridgeId(g.data.cartridge))
    .filter((id): id is string => id !== undefined && !Object.hasOwn(cartridgeNames, id))
    .join('\n')
  const [unlistedNames] = useRecordNames('cartridges', unlisted)
  // the browser's groups first: a few rows would sit unseen behind the catalogue's
  const rows = useMemo(
    () => [...userCaseRows(records, new Map(Object.entries({ ...unlistedNames, ...cartridgeNames }))), ...catalogue],
    [records, unlistedNames, cartridgeNames, catalogue],
  )
  const [state, set, clear] = useListState()
  const filters = useDeferredValue(state)
  const counts = useMemo(() => countOrigins(rows), [rows])
  const own = rows.filter((r) => r.origin === 'user')
  const shown = useMemo(
    () => rows.filter((r) => inOrigins(r, filters.sources) && caseMatches(r, filters.query)),
    [rows, filters],
  )
  const query = state.query.trim()
  const on = readOrigins(state.sources)
  const named = [onlyText(i18n, on), matchingText(i18n, query)].filter(Boolean)
  const columns: DirectoryColumn<CaseRow>[] = [
    {
      key: 'name',
      label: /*i18n*/ { id: 'cases.column.name', message: 'Name' },
      value: (r) => r.name,
      cell: (r) => r.name,
    },
    {
      key: 'manufacturer',
      label: /*i18n*/ { id: 'cases.column.manufacturer', message: 'Manufacturer' },
      width: '10.5rem',
      dim: true,
      value: (r) => r.manufacturerName,
      cell: (r) => r.manufacturerName,
    },
    {
      key: 'cartridge',
      label: /*i18n*/ { id: 'cases.column.cartridge', message: 'Cartridge' },
      width: '9rem',
      value: (r) => r.cartridgeName,
      cell: (r) => r.cartridgeName,
    },
    {
      key: 'material',
      wide: true,
      label: /*i18n*/ { id: 'cases.column.material', message: 'Material' },
      width: '10rem',
      value: (r) => r.material,
      cell: (r) => kebabValue(i18n, r.material),
    },
    {
      key: 'mass',
      label: /*i18n*/ { id: 'cases.column.mass', message: 'Mass' },
      unit: system.mass.symbol,
      num: true,
      width: '6rem',
      value: (r) => r.mass,
      cell: (r) => (r.mass === undefined ? '' : formatQuantity('mass', system, toSi('mass', r.mass))),
    },
    {
      key: 'capacity',
      wide: true,
      label: /*i18n*/ { id: 'cases.column.capacity', message: 'Water capacity' },
      unit: system.capacity.symbol,
      help: /*i18n*/ {
        id: 'cases.column.capacityHelp',
        message: 'Water to the case mouth, as the manufacturer states.',
      },
      num: true,
      width: '8rem',
      value: (r) => r.waterCapacity,
      cell: (r) =>
        r.waterCapacity === undefined ? '' : formatQuantity('capacity', system, waterVolume(r.waterCapacity)),
    },
    sourceColumn<CaseRow>(productLabel, removeRow),
  ]
  const facts = (r: CaseRow) =>
    [r.origin === 'user' && i18n._(originNames.user), r.manufacturerName, r.cartridgeName, kebabValue(i18n, r.material)]
      .filter(Boolean)
      .join(' · ')
  return (
    <DirectoryPage
      title={listTitles.cases}
      noun="cases"
      shown={shown.length}
      total={rows.length}
      actions={
        <>
          {group.actions}
          <UnitsIconButton />
        </>
      }
      editing={
        group.editing && (
          <div className="library" data-editing>
            <section aria-labelledby="library-list" className="library-list">
              <Title order={2} id="library-list" className="visually-hidden">
                {i18n._({ id: 'cases.own', message: 'Your brass groups' })}
              </Title>
              {own.length > 0 ? (
                <ul>
                  {own.map((r) => (
                    <LibraryCard
                      key={r.id}
                      name={r.name}
                      lines={[r.cartridgeName, kebabValue(i18n, r.material)]}
                      current={userRecordId(r.id) === group.openId}
                      onOpen={() => openRow(r)}
                    />
                  ))}
                </ul>
              ) : (
                <EmptyNote
                  icon={<Plus size={24} aria-hidden="true" />}
                  title={i18n._({ id: 'cases.noneOwn', message: 'No brass groups of your own yet' })}
                />
              )}
            </section>
            <div>
              {group.notice}
              {group.editor}
            </div>
          </div>
        )
      }
      state={state}
      set={set}
      placeholder={i18n._({ id: 'cases.search', message: 'Manufacturer, name or cartridge…' })}
      columns={columns}
      counts={counts}
      table={
        <>
          {failed !== undefined && <UserRecordsFailed error={failed} onRetry={retry} />}
          {group.notice}
          <DirectoryTable
            rows={shown}
            columns={columns}
            link="name"
            href={(r) =>
              r.origin === 'user' ? `/cases?record=${encodeURIComponent(userRecordId(r.id) ?? r.id)}` : `/cases/${r.id}`
            }
            onOpen={(r) => (r.origin === 'user' ? openRow(r) : router.push(`/cases/${r.id}`))}
            facts={facts}
            label={productLabel}
            caption={
              named.length === 0
                ? i18n._({ id: 'cases.all', message: 'All brass' })
                : i18n._({
                    id: 'cases.filtered',
                    message: 'Brass, {filters}',
                    values: { filters: named.join(', ') },
                  })
            }
            noun="cases"
            sort={state.sort}
            onSort={(sort) => set({ sort })}
            phoneAction={(r, tabIndex) =>
              r.origin === 'user' ? (
                <DeleteRow row={r} name={productLabel(r)} onDelete={removeRow} tabIndex={tabIndex} />
              ) : null
            }
            breakBefore={state.sort ? undefined : (r, previous) => r.origin !== previous.origin}
            empty={
              read && counts.user === 0 && (named.length === 0 || (on.length === 1 && on[0] === 'user')) ? (
                <EmptyNote
                  icon={<Plus size={24} aria-hidden="true" />}
                  title={i18n._({
                    id: 'cases.noneOwn',
                    message: 'No brass groups of your own yet',
                  })}
                  description={i18n._({
                    id: 'cases.noneOwnHint',
                    message: 'A brass group keeps the cases you measured, with their water capacity, in this browser.',
                  })}
                  action={
                    <Button variant="default" size={controlSize.row.button} onClick={group.start}>
                      {i18n._({ id: 'cases.new', message: 'New brass group' })}
                    </Button>
                  }
                />
              ) : (
                <EmptyList noun="cases" filters={filterText(named)} onClear={clear} />
              )
            }
          />
        </>
      }
    />
  )
}
