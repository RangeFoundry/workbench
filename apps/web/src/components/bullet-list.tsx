import { useLingui } from '@lingui/react'
import { Button } from '@mantine/core'
import { bulletFits, type CartridgeDiameters } from '@rangefoundry/ballistics'
import { Plus } from 'lucide-react'
import { useDeferredValue, useMemo } from 'react'
import Link from '@/platform/link.tsx'
import { loadEnglish } from '../i18n/lingui.ts'
import { bulletKinds, bulletSectionalDensity } from '../lib/bullet-kinds.ts'
import {
  bulletFacetKeys,
  bulletFacets,
  bulletTypeText,
  coefficientText,
  listCells,
  type PackedBullet,
  unpackBullets,
} from '../lib/bullet-list-data.ts'
import {
  type BulletRow,
  ballisticCoefficientText,
  bulletBallisticCoefficient,
  bulletCells,
  bulletKey,
  bulletMatches,
} from '../lib/bullet-rows.ts'
import { compareHref, maxComparedBullets } from '../lib/compare-ids.ts'
import { bulletIncomplete } from '../lib/complete-records.ts'
import { heldSets, listOrigins, useDataSets } from '../lib/data-sets.ts'
import { facetNames } from '../lib/facets.ts'
import { listTitles } from '../lib/list-titles.ts'
import { filterText, matchingText } from '../lib/lists.ts'
import { productLabel } from '../lib/manufacturers.ts'
import {
  countOrigins,
  designerHref,
  inOrigins,
  onlyText,
  originNames,
  originOf,
  readOrigins,
  userBulletRows,
} from '../lib/sources.ts'
import { controlSize } from '../lib/theme.ts'
import type { UnitSystem } from '../lib/units.ts'
import { userBullets } from '../lib/variants.ts'
import { useVisibleRows } from '../lib/visible-rows.ts'
import englishMessages from '../locales/en/components/bullet-list.json' with { type: 'json' }
import { CompareButton, hiddenPicks, SelectionSummary, usePicks } from './compare-picks.tsx'
import { DirectoryPage } from './directory-page.tsx'
import { type DirectoryColumn, DirectoryTable, useListState } from './directory-table.tsx'
import { FacetFilters, useFacets } from './facet-filters.tsx'
import { DeleteRow, sourceColumn, useInLoadColumn, useResolved, useUserRecords } from './list-sources.tsx'
import { MissingMark } from './missing-mark.tsx'
import { useShownCartridge, useShownLoad } from './record-actions.tsx'
import { EmptyList } from './states.tsx'
import { UnitsIconButton, useUnits } from './units-settings.tsx'
import { useSetRows } from './use-set-rows.ts'

loadEnglish(englishMessages)

/** A cartridge of the "Fits cartridge" filter: its id, name and the CIP values of the fit. */
type FitCartridge = { id: string; name: string; fit: CartridgeDiameters }

/** A row's cells: the shared ones and the list's own Diameter and SD. */
const rowCells = (b: BulletRow, system: UnitSystem) => ({
  ...bulletCells(b, system),
  ...listCells(b, system),
})

/** The bullet directory: page bar with the count, search row, windowed table. */
export function BulletList({ packed, cartridges = [] }: { packed: PackedBullet[]; cartridges?: FitCartridge[] }) {
  const { i18n } = useLingui()
  const [records, removeRow] = useUserRecords()
  const mine = useResolved(records, userBullets)
  const { listed, on: switchedOn, unread } = useDataSets()
  const fromSets = useSetRows('bullets')
  const onSets = useMemo(() => heldSets(listed, switchedOn, fromSets), [listed, switchedOn, fromSets])
  const sources = useMemo(() => listOrigins(onSets), [onSets])
  // the browser's designs first: a few rows would sit unseen behind 1684 catalogue rows
  const catalogue = useVisibleRows(useMemo(() => unpackBullets(packed), [packed]))
  const items = useMemo<BulletRow[]>(
    () => [...userBulletRows(mine, bulletKinds), ...catalogue, ...fromSets],
    [mine, catalogue, fromSets],
  )
  const { system } = useUnits()
  const [state, set, clear] = useListState(bulletFacetKeys)
  const filters = useDeferredValue(state)
  const counts = useMemo(() => countOrigins(items), [items])
  const keys = useMemo(() => items.map(bulletKey), [items])
  const fitting = useMemo(() => new Map(cartridges.map((c) => [c.id, c])), [cartridges])
  // a cartridge id the list does not know filters nothing and shows as no scope
  const fits = fitting.get(state.fits ?? '')
  const fit = fitting.get(filters.fits ?? '')?.fit
  const shownLoad = useShownLoad()
  const shownCartridge = fitting.get(useShownCartridge() ?? '')
  const facets = useMemo(() => bulletFacets(i18n), [i18n])
  const searched = useMemo(
    () =>
      items.filter(
        (b, i) =>
          inOrigins(b, filters.sources, sources) &&
          bulletMatches(b, filters.query, keys[i]) &&
          (!fit || (b.diameter !== null && bulletFits(b.diameter, fit))),
      ),
    [items, keys, filters, fit, sources],
  )
  const { shown, options } = useFacets(items, searched, facets, filters)
  const cells = useMemo(() => new Map(items.map((b) => [b.id, rowCells(b, system)])), [items, system])
  const cell = (b: BulletRow) => cells.get(b.id) ?? rowCells(b, system)
  const ids = useMemo(() => new Set(items.map((b) => b.id)), [items])
  // the Type column's text, once per row and language: also its sort key
  const types = useMemo(() => new Map(items.map((b) => [b.id, bulletTypeText(i18n, b)])), [items, i18n])
  const typeOf = (b: BulletRow) => types.get(b.id) ?? bulletTypeText(i18n, b)
  // the compare view's columns, in the order ticked; a bullet record's Compare (`compareFrom`) links with that bullet ticked
  const [picked, untick, replace] = usePicks(
    maxComparedBullets,
    state.compareIds,
    (pick) => set({ compareIds: pick }),
    (id) => ids.has(id),
  )

  const on = readOrigins(state.sources, sources)
  const named = [
    fits && i18n._({ id: 'bullets.fitting', message: 'fitting {name}', values: { name: fits.name } }),
    onlyText(i18n, on, sources, onSets),
    ...facetNames(facets, state.facets ?? {}, i18n),
    matchingText(i18n, state.query),
  ].filter(Boolean)
  const lengthUnit = system.length.symbol
  const columns: DirectoryColumn<BulletRow>[] = [
    {
      key: 'name',
      label: /*i18n*/ { id: 'bullets.column.name', message: 'Name' },
      value: (b) => b.name,
      cell: (b) => (
        <>
          {/* the maker before the name where its column is hidden (directory.css) */}
          <span className="name-maker">{b.manufacturerName} </span>
          {b.name}
          {bulletIncomplete(b) && <MissingMark />}
        </>
      ),
    },
    {
      key: 'manufacturer',
      label: /*i18n*/ { id: 'bullets.column.manufacturer', message: 'Manufacturer' },
      width: '9rem',
      wide: true,
      dim: true,
      value: (b) => b.manufacturerName,
      cell: (b) => b.manufacturerName,
    },
    {
      key: 'cal',
      label: /*i18n*/ { id: 'bullets.column.cal', message: 'Caliber' },
      width: '4.5rem',
      wide: true,
      // no sort of its own: Diameter sorts by the same value
      cell: (b) => cell(b).caliber,
    },
    {
      key: 'diameter',
      label: /*i18n*/ { id: 'bullets.column.diameter', message: 'Diameter' },
      unit: lengthUnit,
      num: true,
      width: '5.5rem',
      value: (b) => b.diameter,
      cell: (b) => cell(b).diameterValue,
    },
    {
      key: 'mass',
      label: /*i18n*/ { id: 'bullets.column.mass', message: 'Mass' },
      unit: system.mass.symbol,
      num: true,
      width: '5rem',
      value: (b) => b.mass,
      cell: (b) => cell(b).mass,
    },
    {
      key: 'length',
      label: /*i18n*/ { id: 'bullets.column.length', message: 'Length' },
      unit: lengthUnit,
      num: true,
      width: '5rem',
      wide: true,
      value: (b) => b.length,
      cell: (b) => cell(b).length,
    },
    {
      key: 'sd',
      label: /*i18n*/ { id: 'bullets.column.sd', message: 'SD' },
      unit: system.sectionalDensity.symbol,
      help: /*i18n*/ {
        id: 'bullets.column.sdHelp',
        message: 'Sectional density, computed: mass over diameter squared.',
      },
      num: true,
      width: '5rem',
      wide: true,
      value: (b) => bulletSectionalDensity(b),
      cell: (b) => cell(b).sectionalDensity,
    },
    {
      key: 'g1',
      label: /*i18n*/ { id: 'bullets.column.g1', message: 'G1' },
      unit: 'lb/in²',
      help: /*i18n*/ {
        id: 'bullets.column.g1Help',
        message: "The manufacturer's first published BC of this drag model.",
      },
      num: true,
      width: '4.5rem',
      value: (b) => b.ballisticCoefficientG1,
      cell: (b) => coefficientText(b.ballisticCoefficientG1),
    },
    {
      key: 'g7',
      label: /*i18n*/ { id: 'bullets.column.g7', message: 'G7' },
      unit: 'lb/in²',
      help: /*i18n*/ {
        id: 'bullets.column.g7Help',
        message: "The manufacturer's first published BC of this drag model.",
      },
      num: true,
      width: '4.5rem',
      value: (b) => b.ballisticCoefficientG7,
      cell: (b) => coefficientText(b.ballisticCoefficientG7),
    },
    {
      key: 'type',
      label: /*i18n*/ { id: 'bullets.column.type', message: 'Type' },
      // narrower than the name, which is the widest column; a longer type ends in an ellipsis
      width: '9rem',
      wide: true,
      value: (b) => typeOf(b) || undefined,
      cell: typeOf,
    },
    sourceColumn<BulletRow>(productLabel, removeRow, onSets),
    useInLoadColumn<BulletRow>('bullet', productLabel, shownLoad),
  ]
  const facts = (b: BulletRow) => {
    const c = cell(b)
    const bc = bulletBallisticCoefficient(b)
    return [
      b.origin === 'user' ? i18n._(originNames.user) : onSets.find((s) => s.id === b.origin)?.label,
      b.manufacturerName,
      c.caliber,
      c.mass && `${c.mass} ${system.mass.symbol}`,
      bc && ballisticCoefficientText(bc),
      typeOf(b),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  return (
    <DirectoryPage
      title={listTitles.bullets}
      noun="bullets"
      shown={shown.length}
      total={items.length}
      status={
        <SelectionSummary
          count={picked.length}
          max={maxComparedBullets}
          hidden={hiddenPicks(picked, shown, items, productLabel)}
          onUntick={untick}
          onClear={() => replace([])}
        />
      }
      actions={
        <>
          <CompareButton
            count={picked.length}
            min={2}
            max={maxComparedBullets}
            href={compareHref(picked)}
            need={i18n._({
              id: 'bullets.pickToCompare',
              message: 'Pick 2 to {max}',
              values: { max: maxComparedBullets },
            })}
          />
          <Button component={Link} href="/bullets/designer" leftSection={<Plus aria-hidden="true" />}>
            {i18n._({ id: 'bullets.new', message: 'New bullet' })}
          </Button>
          <UnitsIconButton />
        </>
      }
      state={state}
      set={set}
      placeholder={i18n._({
        id: 'bullets.search',
        message: 'Manufacturer, name, 168, .308 or 7.82…',
      })}
      columns={columns}
      counts={counts}
      sources={sources}
      dataSets={{ listed, on: switchedOn, unread }}
      scope={
        fits && {
          label: i18n._({
            id: 'bullets.fits',
            message: 'Fits {name}',
            values: { name: fits.name },
          }),
          onRemove: () => set({ fits: '' }),
        }
      }
      filters={
        <>
          {shownCartridge && (
            <Button
              size={controlSize.row.button}
              variant={state.fits === shownCartridge.id ? 'filled' : 'default'}
              aria-pressed={state.fits === shownCartridge.id}
              onClick={() => set({ fits: state.fits === shownCartridge.id ? '' : shownCartridge.id })}
            >
              {i18n._({ id: 'bullets.fitsThisLoad', message: 'Fits this load' })}
            </Button>
          )}
          <FacetFilters
            facets={facets}
            options={options}
            state={state}
            onChange={(next) => set({ facets: next })}
            onClear={clear}
          />
        </>
      }
      table={
        <DirectoryTable
          rows={shown}
          columns={columns}
          link="name"
          href={(b) => (b.origin === 'user' ? designerHref('bullets', b.id) : `/bullets/${b.id}`)}
          facts={facts}
          label={productLabel}
          caption={
            named.length === 0
              ? i18n._({ id: 'bullets.all', message: 'All bullets' })
              : i18n._({
                  id: 'bullets.filtered',
                  message: 'Bullets, {filters}',
                  values: { filters: named.join(', ') },
                })
          }
          noun="bullets"
          sort={state.sort}
          onSort={(sort) => set({ sort })}
          phoneAction={(b, tabIndex) =>
            b.origin === 'user' ? (
              <DeleteRow row={b} name={productLabel(b)} onDelete={removeRow} tabIndex={tabIndex} />
            ) : null
          }
          breakBefore={state.sort ? undefined : (b, previous) => b.origin !== previous.origin}
          selection={{
            ids: picked,
            max: maxComparedBullets,
            onChange: replace,
            can: (b) => originOf(b) !== 'user',
          }}
          empty={<EmptyList noun="bullets" filters={filterText(named)} onClear={clear} />}
        />
      }
    />
  )
}
