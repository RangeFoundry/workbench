import { useLingui } from '@lingui/react'
import { Button, Group, MultiSelect, Pill } from '@mantine/core'
import type { ConfidenceClass, Powder } from '@rangefoundry/schema'
import { ChartLine } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from '@/platform/link.tsx'
import { storedRecords } from '@/platform/user-store.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { fetchPowder } from '../lib/api-client.ts'
import {
  bandNote,
  classifyPowder,
  dashes,
  describeCurve,
  type FittedPowder,
  isFitted,
  maxOverlay,
  modelCaption,
  type OverlayPick,
  overlayFrom,
  type UnfittedPowder,
  unfitTitles,
  unfittedGroups,
} from '../lib/burn-rate.ts'
import { useKeptIds } from '../lib/kept-records.ts'
import { useShowLow } from '../lib/low-confidence-choice.ts'
import { designCurves } from '../lib/powder-rows.ts'
import { userRecordId, userRowId } from '../lib/sources.ts'
import { useVisibleRows, withoutLow } from '../lib/visible-rows.ts'
import englishMessages from '../locales/en/components/burn-rate-compare.json' with { type: 'json' }
import { CurveTable } from './curve-table.tsx'
import { LazyVivacityChart } from './lazy-vivacity-chart.tsx'
import { LowConfidenceWarning } from './low-confidence-warning.tsx'
import { Panel } from './panel.tsx'
import { LinkButton } from './record-actions.tsx'
import { SimulationNotice } from './simulation-notice.tsx'
import { EmptyNote, ErrorNote, Loading } from './states.tsx'
import { useManufacturerNames } from './use-manufacturer-names.ts'

loadEnglish(englishMessages)

/** Line sample of a color slot, for the pills. */
function Swatch({ slot }: { slot: number }) {
  return (
    <svg width="28" height="10" aria-hidden="true" className="swatch">
      <line
        x1="1"
        y1="5"
        x2="27"
        y2="5"
        stroke={`var(--series-${slot + 1})`}
        strokeWidth="2"
        strokeDasharray={dashes[slot]}
      />
    </svg>
  )
}

/** Puts the picks in the address as `?add=`, the other parameters kept. */
function writeAdd(picks: OverlayPick[]) {
  const { pathname } = window.location
  const p = new URLSearchParams(window.location.search)
  if (picks.length > 0) p.set('add', picks.map((s) => s.id).join(','))
  else p.delete('add')
  // commas and the colon of a design's `user:` id as typed: the link stays readable
  const s = p.toString().replaceAll('%2C', ',').replaceAll('%3A', ':')
  window.history.replaceState(window.history.state, '', `${pathname}${s ? `?${s}` : ''}`)
}

function OverlayBody({
  read,
  picks,
  loading,
  series,
}: {
  read: boolean
  picks: number
  loading: boolean
  series: { powder: FittedPowder; slot: number }[]
}) {
  const { i18n } = useLingui()
  const [open, setOpen] = useState(false)
  if (!read || loading) return <Loading what="curves" />
  if (picks === 0)
    return (
      <EmptyNote
        icon={<ChartLine size={24} aria-hidden="true" />}
        title={i18n._({ id: 'burnRateCompare.empty', message: 'No powder in the overlay.' })}
      />
    )
  // every pick failed: the error note above stands alone
  if (series.length === 0) return null
  return (
    <>
      <LazyVivacityChart
        series={series}
        title={i18n._({
          id: 'burnRateCompare.chart',
          message: 'Dynamic vivacity of the chosen powders, model output',
        })}
        description={series.map((s) => describeCurve(s.powder, i18n)).join(' ')}
      />
      <p className="screen-only record-note">
        {i18n._(modelCaption)}
        {series.length === 1 && series[0]?.powder.spread !== undefined && ` ${i18n._(bandNote)}`}
      </p>
      <p className="record-note">
        <SimulationNotice />
      </p>
      <Button
        className="curve-toggle"
        variant={open ? 'light' : 'subtle'}
        size="compact-xs"
        aria-expanded={open}
        aria-controls="overlay-values"
        onClick={() => setOpen((o) => !o)}
      >
        {i18n._({ id: 'burnRateCompare.valuesTable', message: 'Values table' })}
      </Button>
      <div id="overlay-values" className="curve-values" data-open={open || undefined}>
        <CurveTable
          powders={series.map((s) => s.powder)}
          caption={i18n._({
            id: 'burnRateCompare.table',
            message: 'Dynamic vivacity of the chosen powders',
          })}
        />
      </div>
    </>
  )
}

/** Picks live in `?add=` only (no preset, no stored overlay) and each burn law loads when picked, so the page carries only names; a color slot stays with its powder, designs come as `user:<id>`. */
export function BurnRateCompare({
  options,
}: {
  options: { value: string; label: string; confidence?: ConfidenceClass | undefined }[]
}) {
  const { i18n } = useLingui()
  const showLow = useShowLow()
  const kept = useKeptIds()
  const [picks, setPicks] = useState<OverlayPick[]>([])
  const [read, setRead] = useState(false)
  const [records, setRecords] = useState<Record<string, Powder | 'error'>>({})
  const names = useManufacturerNames()
  // the browser's designs, undefined until read: the URL's user picks wait for them
  const [designs, setDesigns] = useState<ReturnType<typeof designCurves>>()
  useEffect(() => {
    storedRecords().then(
      (r) => setDesigns(designCurves(r.records)),
      () => setDesigns(new Map()),
    )
  }, [])
  const mine = useMemo(
    () =>
      new Map(
        [...(designs ?? new Map<string, FittedPowder>())].map(([recordId, p]): [string, FittedPowder] => {
          const id = userRowId(recordId)
          const label = i18n._({
            id: 'burnRateCompare.userDesign',
            message: '{name} (user design)',
            values: { name: p.label },
          })
          return [id, { ...p, id, label }]
        }),
      ),
    [designs, i18n],
  )
  // low-confidence powders stay out unless chosen in the settings, saved records name them or they are picked now
  const offered = useMemo(
    () =>
      withoutLow(
        options.map((o) => ({ ...o, id: o.value })),
        showLow,
        (o) => kept.has(o.value) || picks.some((p) => p.id === o.value),
      ),
    [options, showLow, kept, picks],
  )
  const lowIds = useMemo(() => new Set(offered.filter((o) => o.confidence === 'low').map((o) => o.value)), [offered])
  const choices = useMemo(
    () => [
      ...offered.map(({ value, label }) => ({ value, label })),
      ...[...mine.values()]
        .map((p) => ({ value: p.id, label: p.label }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ],
    [offered, mine],
  )
  // classified at render, so the labels get the manufacturer names when they arrive after a record
  const laws = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(records).map(([id, r]): [string, FittedPowder | 'error'] => {
          if (r === 'error') return [id, r]
          const p = classifyPowder(r, names)
          return [id, isFitted(p) ? p : 'error']
        }),
      ),
    [records, names],
  )
  // the ids alone: a language switch relabels the designs but must not read the URL again
  const mineIds = [...mine.keys()].join(',')
  const known = useMemo(
    () => new Set([...options.map((o) => o.value), ...mineIds.split(',').filter(Boolean)]),
    [options, mineIds],
  )
  const requested = useRef(new Set<string>())

  // the URL is read after mounting, so the page stays prerendered; once the browser's designs are read
  useEffect(() => {
    if (designs === undefined) return
    setPicks(overlayFrom(window.location.search, maxOverlay).filter((p) => known.has(p.id)))
    setRead(true)
  }, [known, designs])

  useEffect(() => {
    if (!read) return
    writeAdd(picks)
  }, [picks, read])

  useEffect(() => {
    for (const { id } of picks) {
      // a design's burn law is in this browser already
      if (userRecordId(id) || records[id] || requested.current.has(id)) continue
      requested.current.add(id)
      fetchPowder(id)
        .then((record) => setRecords((l) => ({ ...l, [id]: record ?? 'error' })))
        .catch(() => setRecords((l) => ({ ...l, [id]: 'error' })))
    }
  }, [picks, records])

  const change = (ids: string[]) => {
    const kept = picks.filter((p) => ids.includes(p.id))
    const used = new Set(kept.map((p) => p.slot))
    const free = [...Array(maxOverlay).keys()].filter((k) => !used.has(k))
    const added = ids.filter((id) => !kept.some((p) => p.id === id))
    setPicks([...kept, ...added.map((id, i) => ({ id, slot: free[i] ?? 0 }))])
  }

  const series = picks.flatMap(({ id, slot }) => {
    const powder = mine.get(id) ?? laws[id]
    return powder && powder !== 'error' ? [{ powder, slot }] : []
  })
  const failed = picks.filter((p) => laws[p.id] === 'error')
  const loading = picks.length > series.length + failed.length
  const slotOf = new Map(picks.map((p) => [p.id, p.slot]))
  return (
    <Panel
      id="overlay"
      title={/*i18n*/ { id: 'burnRateCompare.overlay', message: 'Overlay' }}
      translated
      className="burn-overlay"
    >
      <MultiSelect
        label={i18n._({ id: 'burnRateCompare.powders', message: 'Powders in the overlay' })}
        classNames={{ label: 'visually-hidden' }}
        description={i18n._({
          id: 'burnRateCompare.upTo',
          message: 'Up to {max}',
          values: { max: maxOverlay },
        })}
        placeholder={i18n._({ id: 'burnRateCompare.add', message: 'Add powder' })}
        data={choices}
        value={picks.map((p) => p.id)}
        onChange={change}
        maxValues={maxOverlay}
        searchable
        renderOption={({ option }) => (
          <Group component="span" gap="xs" wrap="nowrap">
            {option.label}
            {lowIds.has(option.value) && <LowConfidenceWarning short />}
          </Group>
        )}
        hidePickedOptions
        nothingFoundMessage={i18n._({
          id: 'burnRateCompare.noMatch',
          message: 'No powder with a curve matches',
        })}
        renderPill={({ option, value, onRemove }) => (
          <Pill withRemoveButton {...(onRemove && { onRemove })}>
            <Group component="span" display="inline-flex" gap={4} wrap="nowrap">
              <Swatch slot={slotOf.get(String(value)) ?? 0} />
              {option?.label ?? value}
              {lowIds.has(String(value)) && <LowConfidenceWarning short />}
            </Group>
          </Pill>
        )}
      />
      {failed.length > 0 && (
        <ErrorNote
          title={i18n._({
            id: 'burnRateCompare.loadError',
            message: 'A curve could not be loaded.',
          })}
          onRetry={() => {
            for (const p of failed) requested.current.delete(p.id)
            const retried = new Set(failed.map((p) => p.id))
            setRecords((l) => Object.fromEntries(Object.entries(l).filter(([id]) => !retried.has(id))))
          }}
        >
          {failed.map((p) => choices.find((o) => o.value === p.id)?.label ?? p.id).join(', ')}
        </ErrorNote>
      )}
      <OverlayBody read={read} picks={picks.length} loading={loading} series={series} />
    </Panel>
  )
}

/** The lead of the burn-rate page. */
export function BurnRatesLead() {
  const { i18n } = useLingui()
  return (
    <p className="muted page-lead">
      {i18n._({
        id: 'burnRateCompare.lead',
        message: 'Dynamic vivacity, the burn rate per pressure, over burnt fraction.',
      })}
    </p>
  )
}

/** The powders without a curve, in groups by the reason, each a link to its record. */
export function NoCurve({ powders: all }: { powders: UnfittedPowder[] }) {
  const { i18n } = useLingui()
  const powders = useVisibleRows(all)
  const groups = unfittedGroups([...powders])
  if (groups.length === 0) return null
  return (
    <Panel
      id="no-curve"
      title={/*i18n*/ { id: 'burnRateCompare.noCurve', message: 'Without a curve' }}
      translated
      className="no-curve"
    >
      {groups.map((g) => (
        <div key={g.kind}>
          <p>{i18n._(unfitTitles[g.kind])}</p>
          <ul className="inline-list">
            {g.powders.map((p) => (
              <li key={p.id}>
                <Link href={`/powders/${p.id}`}>{p.label}</Link>
                {p.confidence === 'low' && <LowConfidenceWarning short />}
                {p.detailWhy && ` (${i18n._(p.detailWhy)})`}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Panel>
  )
}

/** The page bar's action: the powder list in burn-rate order. */
export function PowdersByBurnRate() {
  const { i18n } = useLingui()
  return (
    <LinkButton href="/powders?sort=-rate">
      {i18n._({ id: 'burnRateCompare.byRate', message: 'Powders by burn rate' })}
    </LinkButton>
  )
}
