import { useLingui } from '@lingui/react'
import { Badge, Button, Checkbox, Flex, Group, NativeSelect, Tabs, TextInput } from '@mantine/core'
import type { VelocityUnit } from '@rangefoundry/importers'
import { fromSi, toSi } from '@rangefoundry/schema'
import { FileUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import Link from '@/platform/link.tsx'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish, ungrouped } from '../i18n/lingui.ts'
import { formatNumber, parseNumber } from '../i18n/number.ts'
import {
  exampleCsv,
  exampleSessionFileName,
  formatNames,
  formats,
  readSessions,
  sessionCsvBlob,
  sessionJsonBlob,
} from '../lib/chrono.ts'
import { chronoDiagnosticText, chronoErrorText } from '../lib/chrono-diagnostics.ts'
import { dayText, localDay } from '../lib/dates.ts'
import { download } from '../lib/download.ts'
import {
  appendSessionWorkspace,
  buildSessionWorkspace,
  clearSessionWorkspace,
  loadSessionWorkspace,
  rereadSessionWorkspace,
  type SessionWorkspace,
  type SkippedFileNote,
  saveSessionWorkspace,
  setShotExclusion,
  setStringBulletMass,
  setStringLeftOutOfFits,
  setStringNote,
  workspaceToChronoImport,
} from '../lib/session-workspace.ts'
import { stringName } from '../lib/string-name.ts'
import {
  bulletMetrics,
  type StringStats,
  seriesOutlierAdvice,
  shotsNeededTargets,
  stringStats,
} from '../lib/string-stats.ts'
import { controlSize } from '../lib/theme.ts'
import { type UnitSystem, withUnit } from '../lib/units.ts'
import englishMessages from '../locales/en/components/session-summary.json' with { type: 'json' }
import { ChronoDropZone } from './chrono-drop-zone.tsx'
import { TemplateLinks } from './chrono-file-input.tsx'
import { LazyLineChart, preloadChart } from './lazy-chart.tsx'
import { LinkToLoad } from './link-to-load.tsx'
import { PageBar } from './page-bar.tsx'
import { Panel } from './panel.tsx'
import { PrintButton } from './record-actions.tsx'
import { PanelTable } from './scroll-region.tsx'
import { EmptyNote, ErrorNote, Message } from './states.tsx'
import { StringComparison } from './string-comparison.tsx'
import { TourButton } from './tour-button.tsx'
import { UnitsIconButton, useUnits } from './units-settings.tsx'

loadEnglish(englishMessages)

/** Multi-file chronograph session page: reads one or more exports, analyses every series, and persists edits locally. */
export function SessionSummary() {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { system } = useUnits()
  // the unit for files that name none: the Settings unit until one is chosen here
  const [chosen, setChosen] = useState<VelocityUnit>()
  const unit = chosen ?? (system.velocity.symbol as VelocityUnit)
  const [workspace, setWorkspace] = useState<SessionWorkspace>()
  const [error, setError] = useState<unknown>()
  const [saveFailed, setSaveFailed] = useState(false)
  // kept outside the input so a unit change re-reads the current files and choosing the same file reads it again
  const pickedFiles = useRef<File[]>([])
  const addInput = useRef<HTMLInputElement>(null)
  // latest tracks replace/clear generations; userActed prevents a delayed initial load from overwriting newer actions
  const latest = useRef(0)
  const userActed = useRef(false)
  const workspaceRef = useRef<SessionWorkspace | undefined>(undefined)
  workspaceRef.current = workspace
  // counts batches chosen so a new batch resets the open tab while a unit change keeps it
  const [batchKey, setBatchKey] = useState(0)

  useEffect(() => {
    preloadChart()
    let active = true
    void loadSessionWorkspace().then((saved) => {
      if (active && !userActed.current && saved) {
        workspaceRef.current = saved
        setWorkspace(saved)
      }
    })
    return () => {
      active = false
    }
  }, [])

  function commitWorkspace(next: SessionWorkspace) {
    userActed.current = true
    workspaceRef.current = next
    setWorkspace(next)
    setSaveFailed(false)
    void saveSessionWorkspace(next).then((ok) => {
      if (!ok) setSaveFailed(true)
    })
  }

  async function importFiles(files: File[], fallback: VelocityUnit, mode: 'replace' | 'append' | 'reread') {
    userActed.current = true
    const run = mode === 'append' ? latest.current : ++latest.current
    if (mode === 'replace') {
      pickedFiles.current = files
      setBatchKey((k) => k + 1)
    } else if (mode === 'append') {
      pickedFiles.current = [...pickedFiles.current, ...files]
    }
    setError(undefined)
    if (files.length === 0) return

    const results = await readSessions(files, fallback)
    if (run !== latest.current) return

    const valid = results.flatMap((r) => (r.ok ? [{ fileName: r.fileName, data: r.data }] : []))
    const failed = results.flatMap((r) => (r.ok ? [] : [{ fileName: r.fileName, error: r.error }]))
    const skippedNotes: SkippedFileNote[] = failed.map((f) => ({
      fileName: f.fileName,
      reason: chronoErrorText(f.error, t, i18n),
    }))

    const current = workspaceRef.current
    if (valid.length === 0) {
      if (mode === 'append' && current) {
        commitWorkspace({ ...current, skipped: [...current.skipped, ...skippedNotes] })
      } else {
        workspaceRef.current = undefined
        setWorkspace(undefined)
        clearSessionWorkspace(current?.record.id)
        setError(
          failed.length === 1
            ? failed[0]?.error
            : new Error(skippedNotes.map((s) => `${s.fileName}: ${s.reason}`).join('\n')),
        )
      }
      return
    }

    try {
      if (mode === 'append' && current) {
        commitWorkspace(appendSessionWorkspace(current, valid, skippedNotes))
      } else if (mode === 'reread' && current) {
        commitWorkspace(rereadSessionWorkspace(current, valid, skippedNotes))
      } else {
        commitWorkspace(buildSessionWorkspace(valid, skippedNotes, new Date(), current?.record.id))
      }
    } catch (err) {
      setError(err)
    }
  }

  const importRef = useRef(importFiles)
  importRef.current = importFiles

  // files read with the fallback unit are read again when that unit changes
  useEffect(() => {
    if (pickedFiles.current.length > 0) void importRef.current(pickedFiles.current, unit, 'reread')
  }, [unit])

  const strings = workspace?.record.data.strings ?? []
  const shots = strings.reduce((n, s) => n + s.shots.length, 0)
  const v = system.velocity
  const exportSnapshot = workspace ? workspaceToChronoImport(workspace) : undefined
  const dropZoneLabel =
    workspace && workspace.files.length === 1
      ? workspace.files[0]?.fileName
      : workspace && workspace.files.length > 1
        ? i18n._(
            'sessionSummary.fileCount',
            { count: workspace.files.length },
            { message: '{count, plural, one {# file} other {# files}}', formats: ungrouped },
          )
        : undefined

  return (
    <>
      <PageBar
        title={/*i18n*/ { id: 'page.session', message: 'Session summary' }}
        translated
        status={
          <span role="status">
            {workspace &&
              i18n._({
                id: 'sessionSummary.read',
                message: 'Read {strings}, {shots}.',
                values: {
                  strings: i18n._(
                    'sessionSummary.stringCount',
                    { count: strings.length },
                    {
                      message: '{count, plural, one {# string} other {# strings}}',
                      formats: ungrouped,
                    },
                  ),
                  shots: i18n._(
                    'sessionSummary.shotCount',
                    { count: shots },
                    {
                      message: '{count, plural, one {# shot} other {# shots}}',
                      formats: ungrouped,
                    },
                  ),
                },
              })}
          </span>
        }
        actions={
          <>
            <Button component={Link} href="/range" variant="default">
              {i18n._({ id: 'sessionSummary.rangeMode', message: 'Range mode' })}
            </Button>
            <Button
              variant="default"
              disabled={!exportSnapshot}
              onClick={() =>
                exportSnapshot &&
                download(sessionJsonBlob(exportSnapshot), `rangefoundry-session-${localDay(new Date())}.json`)
              }
            >
              {i18n._({ id: 'sessionSummary.exportJson', message: 'Export JSON' })}
            </Button>
            <Button
              variant="default"
              disabled={!exportSnapshot}
              onClick={() =>
                exportSnapshot &&
                download(sessionCsvBlob(exportSnapshot, v), `rangefoundry-session-${localDay(new Date())}.csv`)
              }
            >
              {i18n._({ id: 'sessionSummary.exportCsv', message: 'Export CSV' })}
            </Button>
            <TourButton page="session" />
            <UnitsIconButton />
            <PrintButton />
          </>
        }
      />
      <div className="sheet">
        <Flex className="session-import" wrap="wrap" rowGap="xs" columnGap="md" align="end" my="xs">
          <ChronoDropZone
            id="chrono-file"
            label={i18n._({ id: 'sessionSummary.chronoFile', message: 'Chronograph files' })}
            variant="bar"
            multiple
            help={i18n._({
              id: 'sessionSummary.readsFormats',
              message: 'Reads {formats} in this browser; edits stay in this browser and nothing is uploaded.',
              values: {
                formats,
              },
            })}
            file={dropZoneLabel}
            onFiles={(files) => files.length > 0 && void importFiles(files, unit, 'replace')}
          />
          {workspace && (
            <>
              <Button variant="default" size={controlSize.bar.button} onClick={() => addInput.current?.click()}>
                {i18n._({ id: 'sessionSummary.addFiles', message: 'Add files' })}
              </Button>
              <input
                ref={addInput}
                type="file"
                className="visually-hidden"
                aria-label={i18n._({ id: 'sessionSummary.addFiles', message: 'Add files' })}
                multiple
                accept=".json,.csv,.txt,.xlsx,.xls,application/json,text/csv,text/plain"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])]
                  e.target.value = ''
                  if (files.length > 0) void importFiles(files, unit, 'append')
                }}
              />
              <Button
                variant="subtle"
                size={controlSize.bar.button}
                onClick={() => {
                  userActed.current = true
                  latest.current++
                  pickedFiles.current = []
                  clearSessionWorkspace(workspace.record.id)
                  workspaceRef.current = undefined
                  setWorkspace(undefined)
                  setError(undefined)
                  setSaveFailed(false)
                }}
              >
                {i18n._({ id: 'sessionSummary.clear', message: 'Clear' })}
              </Button>
            </>
          )}
          <NativeSelect
            id="chrono-unit"
            label={i18n._({
              id: 'sessionSummary.fallbackUnit',
              message: 'Unit if the file has none',
            })}
            value={unit}
            onChange={(e) => setChosen(e.currentTarget.value as VelocityUnit)}
            data={['ft/s', 'm/s']}
          />
          <TemplateLinks />
        </Flex>
        {saveFailed && (
          <Message severity="warning" compact>
            {t('Edits could not be saved in this browser and will be lost on reload.')}
          </Message>
        )}
        {error !== undefined && (
          <ErrorNote
            title={i18n._({ id: 'sessionSummary.notRead', message: 'The file was not read.' })}
            onRetry={() => void importFiles(pickedFiles.current, unit, 'replace')}
          >
            {chronoErrorText(error, t, i18n)}
          </ErrorNote>
        )}
        {workspace ? (
          <SummaryView key={batchKey} workspace={workspace} system={system} onChange={commitWorkspace} />
        ) : (
          error === undefined && (
            <EmptyNote
              icon={<FileUp size={24} aria-hidden="true" />}
              title={i18n._({ id: 'sessionSummary.noFile', message: 'No file read yet.' })}
              description={i18n._({
                id: 'sessionSummary.noFileHelp',
                message:
                  'Choose or drop one or more chronograph files, or load the example: three strings of ten made-up shots.',
              })}
              action={
                <Button
                  variant="default"
                  size={controlSize.row.button}
                  onClick={() =>
                    void importFiles(
                      [new File([exampleCsv], exampleSessionFileName, { type: 'text/csv' })],
                      unit,
                      'replace',
                    )
                  }
                >
                  {i18n._({ id: 'sessionSummary.loadExample', message: 'Load example' })}
                </Button>
              }
            />
          )
        )}
      </div>
    </>
  )
}

/** The open string's statistics, each with the shot count it rests on. */
function Headline({
  st,
  speed,
  symbol,
  level,
}: {
  st: StringStats
  speed: (ms: number) => string
  symbol: string
  level: string
}) {
  const { i18n } = useLingui()
  const interval = st.standardDeviationInterval
  return (
    <Flex component="dl" className="session-headline" wrap="wrap" rowGap="0.25rem" columnGap="1.5rem" m={0}>
      <div>
        <dt>
          {i18n._({
            id: 'sessionSummary.meanN',
            message: 'Mean, n = {n}',
            values: { n: st.count },
          })}
        </dt>
        <dd>
          {speed(st.mean)} {symbol}
        </dd>
      </div>
      <div>
        <dt>{i18n._({ id: 'sessionSummary.sdN', message: 'SD, n = {n}', values: { n: st.count } })}</dt>
        <dd>
          {st.standardDeviation !== undefined
            ? `${speed(st.standardDeviation)} ${symbol}`
            : i18n._({ id: 'sessionSummary.oneShot', message: 'one shot' })}
        </dd>
      </div>
      {interval && (
        <div>
          <dt>
            {i18n._({
              id: 'sessionSummary.sdIntervalN',
              message: 'SD {level}, n = {n}',
              values: { level, n: st.count },
            })}
          </dt>
          <dd>
            {i18n._({
              id: 'sessionSummary.rangeWithUnit',
              message: '{low} to {high} {unit}',
              values: {
                low: speed(interval.lower),
                high: speed(interval.upper),
                unit: symbol,
              },
            })}
          </dd>
        </div>
      )}
      <div>
        <dt>{i18n._({ id: 'sessionSummary.esN', message: 'ES, n = {n}', values: { n: st.count } })}</dt>
        <dd>
          {speed(st.extremeSpread)} {symbol}
        </dd>
      </div>
    </Flex>
  )
}

function StatsRow({
  name,
  st,
  shots,
  open,
  onSelect,
  speed,
  labels,
}: {
  name: string
  st: StringStats | undefined
  shots: number
  open: boolean
  onSelect: () => void
  speed: (ms: number) => string
  /** The column heads, each cell's label where a phone shows a block per string. */
  labels: readonly string[]
}) {
  const { i18n } = useLingui()
  const interval = st?.standardDeviationInterval
  const na = i18n._({ id: 'sessionSummary.notAvailable', message: 'n/a' })
  return (
    <tr className={open ? 'is-open' : undefined} onClick={onSelect}>
      <td>{name}</td>
      <td className="num" data-label={labels[1]}>
        {st?.excluded
          ? i18n._({
              id: 'sessionSummary.countOfTotal',
              message: '{count} of {total}',
              values: { count: st.count, total: shots },
            })
          : (st?.count ?? 0)}
      </td>
      <td className="num" data-label={labels[2]}>
        {st ? speed(st.mean) : na}
      </td>
      <td className="num" data-label={labels[3]}>
        {st?.standardDeviation !== undefined ? speed(st.standardDeviation) : na}
      </td>
      <td className="num" data-label={labels[4]}>
        {interval
          ? i18n._({
              id: 'sessionSummary.range',
              message: '{low} to {high}',
              values: { low: speed(interval.lower), high: speed(interval.upper) },
            })
          : na}
      </td>
      <td className="num" data-label={labels[5]}>
        {st ? speed(st.extremeSpread) : na}
      </td>
      <td className="num" data-label={labels[6]}>
        {st ? speed(st.min) : na}
      </td>
      <td className="num" data-label={labels[7]}>
        {st ? speed(st.max) : na}
      </td>
    </tr>
  )
}

/** Inline bullet mass input + energy/PF/MIP + mean interval/shots needed/outlier advice + note for one series. */
function SeriesAnalysisAndNotes({
  stringIndex,
  name,
  series,
  st,
  system,
  speed,
  level,
  onMassChange,
  onNoteChange,
  onLeftOutChange,
}: {
  stringIndex: number
  name: string
  series: SessionWorkspace['record']['data']['strings'][number]
  st: StringStats | undefined
  system: UnitSystem
  speed: (ms: number) => string
  level: string
  onMassChange: (massGrams: number | undefined) => void
  onNoteChange: (note: string) => void
  onLeftOutChange: (leftOut: boolean) => void
}) {
  const { i18n } = useLingui()
  const v = system.velocity
  const massUnit = system.mass
  const storedMassKg = series.bulletMass ? toSi('mass', series.bulletMass.value) : undefined
  const formattedMass = storedMassKg !== undefined ? String(Number(massUnit.fromSi(storedMassKg).toPrecision(5))) : ''
  const [massDraft, setMassDraft] = useState(formattedMass)
  const [editingMass, setEditingMass] = useState(false)

  useEffect(() => {
    if (!editingMass) setMassDraft(formattedMass)
  }, [formattedMass, editingMass])

  const advice = seriesOutlierAdvice(series.shots)
  const metrics = bulletMetrics(storedMassKg, st?.mean)
  const targets = shotsNeededTargets(st?.confidenceLevel ?? 0.95)

  function handleMassInput(raw: string) {
    setMassDraft(raw)
    const trimmed = raw.trim()
    if (!trimmed) {
      onMassChange(undefined)
      return
    }
    const parsed = parseNumber(trimmed)
    if (parsed.kind === 'number') {
      const value = Number(parsed.text)
      if (Number.isFinite(value) && value > 0) onMassChange(fromSi('mass', massUnit.toSi(value)))
    }
  }

  return (
    <div className="session-series-meta">
      <div className="session-series-fields">
        <TextInput
          id={`session-mass-${stringIndex}`}
          className="session-mass-input"
          size={controlSize.row.input}
          label={i18n._({
            id: 'sessionSummary.bulletMass',
            message: 'Bullet mass ({unit})',
            values: { unit: massUnit.symbol },
          })}
          placeholder={massUnit.symbol === 'gr' ? '168' : '10.9'}
          inputMode="decimal"
          value={massDraft}
          onFocus={() => setEditingMass(true)}
          onBlur={() => {
            setEditingMass(false)
            setMassDraft(formattedMass)
          }}
          onChange={(e) => handleMassInput(e.currentTarget.value)}
        />
        <TextInput
          id={`session-note-${stringIndex}`}
          className="session-note-input"
          size={controlSize.row.input}
          label={i18n._({
            id: 'sessionSummary.seriesNote',
            message: 'Note for {name}',
            values: { name },
          })}
          placeholder={i18n._({ id: 'sessionSummary.seriesNotePlaceholder', message: 'Add a note on this series' })}
          value={series.note ?? ''}
          onChange={(e) => onNoteChange(e.currentTarget.value)}
        />
      </div>
      <Checkbox
        id={`session-left-out-${stringIndex}`}
        size={controlSize.row.toggle}
        label={i18n._({
          id: 'sessionSummary.leftOutOfFits',
          message: 'Leave {name} out of powder fits',
          values: { name },
        })}
        description={i18n._({
          id: 'sessionSummary.leftOutOfFitsHint',
          message: 'The series stays in this session and its statistics.',
        })}
        checked={!!series.leftOutOfFits}
        onChange={(e) => onLeftOutChange(e.currentTarget.checked)}
      />
      {metrics && (
        <div
          className="session-energy-row"
          aria-label={i18n._({ id: 'sessionSummary.energyMetrics', message: 'Energy and power factor' })}
        >
          <span>
            {i18n._({
              id: 'sessionSummary.energyValue',
              message: 'Energy: {value}',
              values: { value: withUnit('energy', system, metrics.energyJ) },
            })}
          </span>
          <span>
            {i18n._({
              id: 'sessionSummary.ipscPfValue',
              message: 'IPSC PF: {value}',
              values: { value: formatNumber(metrics.powerFactor, 1) },
            })}
          </span>
          <span>
            {i18n._({
              id: 'sessionSummary.mipValue',
              message: 'MIP: {value}',
              values: { value: formatNumber(metrics.minimumImpulse, 1) },
            })}
          </span>
        </div>
      )}
      {(st?.meanInterval || advice) && (
        <div className="session-analysis">
          {st?.meanInterval && (
            <p className="session-analysis-line">
              {i18n._({
                id: 'sessionSummary.meanIntervalNote',
                message:
                  'Mean {level}: {low} to {high} {unit}. Shots needed: {sd} for ±30 % SD, {mean} for ±0.5 SD mean.',
                values: {
                  level,
                  low: speed(st.meanInterval.lower),
                  high: speed(st.meanInterval.upper),
                  unit: v.symbol,
                  sd: targets.sd,
                  mean: targets.mean,
                },
              })}
            </p>
          )}
          {advice && (
            <p className="session-analysis-line">
              {advice.outlier
                ? i18n._({
                    id: 'sessionSummary.outlierFlagged',
                    message:
                      'Outlier advice: shot {shot} may be an outlier (Grubbs G = {g}, critical {critical}; SD without it: {sd} {unit}).',
                    values: {
                      shot: advice.shotNumber,
                      g: formatNumber(advice.statistic, 2),
                      critical: formatNumber(advice.critical, 2),
                      sd: speed(advice.standardDeviationWithout),
                      unit: v.symbol,
                    },
                  })
                : i18n._({
                    id: 'sessionSummary.outlierNone',
                    message:
                      'Outlier advice: no Grubbs outlier; shot {shot} raises SD most (SD without it: {sd} {unit}).',
                    values: {
                      shot: advice.shotNumber,
                      sd: speed(advice.standardDeviationWithout),
                      unit: v.symbol,
                    },
                  })}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function SummaryView({
  workspace,
  system,
  onChange,
}: {
  workspace: SessionWorkspace
  system: UnitSystem
  onChange: (next: SessionWorkspace) => void
}) {
  const { t, language } = useTranslation()
  const { i18n } = useLingui()
  const { record, files, skipped } = workspace
  const session = record.data
  const stringLabels = session.strings.map((s) => s.label)
  const v = system.velocity
  const speed = (ms: number) => formatNumber(v.fromSi(ms), 1)
  const unique = (items: string[]) => [...new Set(items)]

  const formatLabels = unique(files.map((f) => formatNames[f.format]))
  const devices = unique(
    files.map((f) => [f.device.kind, f.device.manufacturerName, f.device.model].filter(Boolean).join(', ')),
  )
  const dates = unique(files.flatMap((f) => (f.date ? [dayText(f.date, language)] : [])))
  const unitDescriptions = unique(
    files.flatMap((f) =>
      f.velocityUnits.map((u) =>
        u.source === 'file'
          ? i18n._({
              id: 'sessionSummary.unitFromFile',
              message: '{unit}, from the file',
              values: { unit: u.unit },
            })
          : i18n._({
              id: 'sessionSummary.unitAtImport',
              message: '{unit}, named at import',
              values: { unit: u.unit },
            }),
      ),
    ),
  )

  const badges = [
    ...files.map((f) => i18n._({ id: 'sessionSummary.file', message: 'File: {name}', values: { name: f.fileName } })),
    ...(formatLabels.length > 0
      ? [i18n._({ id: 'sessionSummary.format', message: 'Format: {name}', values: { name: formatLabels.join('; ') } })]
      : []),
    i18n._({
      id: 'sessionSummary.date',
      message: 'Date: {date}',
      values: {
        date:
          dates.length > 0 ? dates.join('; ') : i18n._({ id: 'sessionSummary.notInFile', message: 'not in the file' }),
      },
    }),
    ...(devices.length > 0
      ? [i18n._({ id: 'sessionSummary.device', message: 'Device: {device}', values: { device: devices.join('; ') } })]
      : []),
    ...(unitDescriptions.length > 0
      ? [
          i18n._({
            id: 'sessionSummary.unit',
            message: 'Unit: {units}',
            values: { units: unitDescriptions.join('; ') },
          }),
        ]
      : []),
    ...(session.muzzleDistance
      ? [
          i18n._({
            id: 'sessionSummary.muzzleDistance',
            message: 'Muzzle distance: {distance}',
            values: {
              distance: withUnit('length', system, toSi('length', session.muzzleDistance.value)),
            },
          }),
        ]
      : []),
    ...(session.note
      ? [
          i18n._({
            id: 'sessionSummary.note',
            message: 'Note: {note}',
            values: { note: session.note },
          }),
        ]
      : []),
  ]

  const importNotes = [
    ...skipped.map((s) => `${s.fileName}: ${s.reason}`),
    ...files.flatMap((f) =>
      f.warnings.map((w) => {
        const text = chronoDiagnosticText(w, t)
        return files.length > 1 ? `${f.fileName}: ${text}` : text
      }),
    ),
  ]

  const stats = session.strings.map((s) => stringStats(s.shots))
  // one velocity range for every string's chart, so switching tabs compares them
  const velocities = session.strings.flatMap((s) =>
    s.shots.flatMap((shot) => (shot.excluded ? [] : [v.fromSi(shot.velocity.value)])),
  )
  const level = `${formatNumber(100 * (stats.find(Boolean)?.confidenceLevel ?? 0.95), 0)} %`
  const [open, setOpen] = useState('0')
  const [editingReasonKey, setEditingReasonKey] = useState<string>()
  const columns = [
    i18n._({ id: 'sessionSummary.column.string', message: 'String' }),
    i18n._({ id: 'sessionSummary.shots', message: 'Shots' }),
    i18n._({ id: 'sessionSummary.mean', message: 'Mean' }),
    i18n._({ id: 'sessionSummary.column.sd', message: 'SD' }),
    i18n._({
      id: 'sessionSummary.column.sdInterval',
      message: 'SD {level}',
      values: { level },
    }),
    i18n._({ id: 'sessionSummary.column.es', message: 'ES' }),
    i18n._({ id: 'sessionSummary.column.min', message: 'Min' }),
    i18n._({ id: 'sessionSummary.column.max', message: 'Max' }),
  ]

  return (
    <section aria-labelledby="session-result" className="session-result">
      <h2 id="session-result" className="visually-hidden">
        {i18n._({ id: 'sessionSummary.heading', message: 'Session' })}
      </h2>
      <Group gap="xs" my="xs">
        {badges.map((b) => (
          <Badge key={b} variant="light" color="gray" tt="none" size="sm" maw="100%" title={b}>
            {b}
          </Badge>
        ))}
      </Group>
      {importNotes.length > 0 && (
        <Message severity="warning" title={i18n._({ id: 'sessionSummary.importNotes', message: 'Import notes' })}>
          <ul>
            {importNotes.map((note, k) => (
              // oxlint-disable-next-line react/no-array-index-key -- notes keep the import order and may repeat
              <li key={k}>{note}</li>
            ))}
          </ul>
        </Message>
      )}
      <div className="session-panels">
        <Panel
          id="session-strings"
          title={i18n._({
            id: 'sessionSummary.statsTitle',
            message: 'Statistics per string, excluded shots left out ({unit})',
            values: { unit: v.symbol },
          })}
        >
          <PanelTable
            label={i18n._({ id: 'sessionSummary.statsLabel', message: 'String statistics' })}
            className="session-strings"
            testId="session-strings"
            // the panel title says it; the table keeps it as its name
            caption={
              <span className="visually-hidden">
                {i18n._({
                  id: 'sessionSummary.statsTitle',
                  message: 'Statistics per string, excluded shots left out ({unit})',
                  values: { unit: v.symbol },
                })}
              </span>
            }
            columns={columns}
          >
            {session.strings.map((s, k) => (
              <StatsRow
                // oxlint-disable-next-line react/no-array-index-key -- strings keep the import order and have no id
                key={k}
                name={stringName(stringLabels, k, t)}
                st={stats[k]}
                shots={s.shots.length}
                open={String(k) === open}
                onSelect={() => setOpen(String(k))}
                speed={speed}
                labels={columns}
              />
            ))}
          </PanelTable>
          <StringComparison
            strings={session.strings.map((_, k) => ({
              name: stringName(stringLabels, k, t),
              stats: stats[k],
            }))}
          />
          <p className="session-strings-note">
            {i18n._({
              id: 'sessionSummary.sdIntervalNote',
              message:
                'SD {level}: the range that holds the SD of the population the string is drawn from. It assumes roughly normal velocities; a stray shot or a skewed string makes it too narrow.',
              values: { level },
            })}
          </p>
        </Panel>
        <Tabs value={open} onChange={(k) => k && setOpen(k)} className="session-tabs">
          <Panel
            id="session-velocity"
            title={i18n._({ id: 'sessionSummary.velocityTitle', message: 'Velocity per shot' })}
            className="session-velocity"
            controls={
              <Tabs.List>
                {session.strings.map((_, k) => (
                  // oxlint-disable-next-line react/no-array-index-key -- strings keep the import order and have no id
                  <Tabs.Tab key={k} value={String(k)}>
                    {stringName(stringLabels, k, t)}
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            }
          >
            {session.strings.map((s, k) => {
              const name = stringName(stringLabels, k, t)
              const st = stats[k]
              const kept = s.shots.flatMap((shot, n) => (shot.excluded ? [] : ([[n + 1, shot]] as const)))
              return (
                // oxlint-disable-next-line react/no-array-index-key -- strings keep the import order and have no id
                <Tabs.Panel key={k} value={String(k)} className="session-string">
                  <h3 className="print-only">{name}</h3>
                  <div className="session-string-head">
                    {st && <Headline st={st} speed={speed} symbol={v.symbol} level={level} />}
                    <LinkToLoad attach={{ kind: 'string', shots: s.shots }} what={name} />
                  </div>
                  {st && kept.length >= 2 ? (
                    <LazyLineChart
                      x={kept.map(([n]) => n)}
                      y={kept.map(([, shot]) => v.fromSi(shot.velocity.value))}
                      xLabel={i18n._({ id: 'sessionSummary.shot', message: 'Shot' })}
                      yLabel={i18n._({
                        id: 'sessionSummary.velocity',
                        message: 'Velocity ({unit})',
                        values: { unit: v.symbol },
                      })}
                      limits={[
                        {
                          y: v.fromSi(st.mean),
                          label: i18n._({ id: 'sessionSummary.mean', message: 'Mean' }),
                        },
                      ]}
                      include={velocities}
                      points
                      integerX
                      height={240}
                      title={i18n._({
                        id: 'sessionSummary.chartTitle',
                        message: 'Velocity per shot, {name}',
                        values: { name },
                      })}
                      description={i18n._({
                        id: 'sessionSummary.chartDescription',
                        message:
                          'Velocity of the {count} shots of {name} in {unit} by shot number, mean {mean} as a line, excluded shots left out. The shots table lists every value.',
                        values: { count: kept.length, name, unit: v.symbol, mean: speed(st.mean) },
                      })}
                    />
                  ) : (
                    <p className="note">
                      {i18n._({
                        id: 'sessionSummary.tooFewShots',
                        message: 'Fewer than two shots to draw.',
                      })}
                    </p>
                  )}
                </Tabs.Panel>
              )
            })}
          </Panel>
          <Panel
            id="session-shots"
            title={i18n._({ id: 'sessionSummary.shots', message: 'Shots' })}
            className="session-shots-panel"
          >
            {session.strings.map((s, k) => {
              const name = stringName(stringLabels, k, t)
              const st = stats[k]
              return (
                // the open string's shots on screen, every string's in print
                <div
                  // oxlint-disable-next-line react/no-array-index-key -- strings keep the import order and have no id
                  key={k}
                  className="session-shots-of"
                  data-open={String(k) === open || undefined}
                >
                  <SeriesAnalysisAndNotes
                    stringIndex={k}
                    name={name}
                    series={s}
                    st={st}
                    system={system}
                    speed={speed}
                    level={level}
                    onMassChange={(massGrams) => onChange(setStringBulletMass(workspace, k, massGrams))}
                    onNoteChange={(note) => onChange(setStringNote(workspace, k, note))}
                    onLeftOutChange={(leftOut) => onChange(setStringLeftOutOfFits(workspace, k, leftOut))}
                  />
                  <PanelTable
                    label={i18n._({
                      id: 'sessionSummary.shotsOf',
                      message: 'Shots of {name}',
                      values: { name },
                    })}
                    className="session-shots"
                    caption={i18n._({
                      id: 'sessionSummary.shotsOf',
                      message: 'Shots of {name}',
                      values: { name },
                    })}
                    columns={[
                      i18n._({ id: 'sessionSummary.shot', message: 'Shot' }),
                      i18n._({
                        id: 'sessionSummary.velocity',
                        message: 'Velocity ({unit})',
                        values: { unit: v.symbol },
                      }),
                      i18n._({ id: 'sessionSummary.coldBore', message: 'Cold bore' }),
                      i18n._({ id: 'sessionSummary.excluded', message: 'Excluded' }),
                    ]}
                  >
                    {s.shots.map((shot, n) => {
                      const rowKey = `${k}:${n}`
                      const isEditing = editingReasonKey === rowKey
                      const reasonLabel =
                        shot.excluded === true
                          ? i18n._({ id: 'sessionSummary.excludedAtRange', message: 'excluded at the range' })
                          : (shot.excluded ?? '')
                      return (
                        // oxlint-disable-next-line react/no-array-index-key -- shots keep the file order and have no id
                        <tr key={n} className={shot.excluded ? 'is-excluded' : undefined}>
                          <td className="num">{n + 1}</td>
                          <td className="num">{speed(shot.velocity.value)}</td>
                          <td>{shot.coldBore ? i18n._({ id: 'sessionSummary.yes', message: 'yes' }) : ''}</td>
                          <td>
                            {shot.excluded ? (
                              <div className="session-shot-actions">
                                {isEditing ? (
                                  <TextInput
                                    size={controlSize.row.input}
                                    className="session-reason-input"
                                    aria-label={i18n._({
                                      id: 'sessionSummary.exclusionReasonFor',
                                      message: 'Exclusion reason for shot {n}',
                                      values: { n: n + 1 },
                                    })}
                                    placeholder={i18n._({
                                      id: 'sessionSummary.reasonOptional',
                                      message: 'Reason (optional)',
                                    })}
                                    value={typeof shot.excluded === 'string' ? shot.excluded : ''}
                                    onChange={(e) => onChange(setShotExclusion(workspace, k, n, e.currentTarget.value))}
                                    onBlur={() => setEditingReasonKey(undefined)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === 'Escape') setEditingReasonKey(undefined)
                                    }}
                                  />
                                ) : (
                                  <span className="session-shot-reason">{reasonLabel}</span>
                                )}
                                {!isEditing && (
                                  <Button
                                    variant="subtle"
                                    size={controlSize.row.button}
                                    className="no-print"
                                    aria-label={i18n._({
                                      id: 'sessionSummary.editReasonFor',
                                      message: 'Reason for shot {n}',
                                      values: { n: n + 1 },
                                    })}
                                    onClick={() => setEditingReasonKey(rowKey)}
                                  >
                                    {i18n._({ id: 'sessionSummary.reason', message: 'Reason' })}
                                  </Button>
                                )}
                                <Button
                                  variant="subtle"
                                  size={controlSize.row.button}
                                  className="no-print"
                                  aria-label={i18n._({
                                    id: 'sessionSummary.restoreShot',
                                    message: 'Restore shot {n}',
                                    values: { n: n + 1 },
                                  })}
                                  onClick={() => {
                                    if (isEditing) setEditingReasonKey(undefined)
                                    onChange(setShotExclusion(workspace, k, n, undefined))
                                  }}
                                >
                                  {i18n._({ id: 'sessionSummary.restore', message: 'Restore' })}
                                </Button>
                              </div>
                            ) : (
                              <Button
                                variant="subtle"
                                size={controlSize.row.button}
                                className="no-print"
                                aria-label={i18n._({
                                  id: 'sessionSummary.excludeShot',
                                  message: 'Exclude shot {n}',
                                  values: { n: n + 1 },
                                })}
                                onClick={() => {
                                  onChange(setShotExclusion(workspace, k, n, true))
                                  setEditingReasonKey(rowKey)
                                }}
                              >
                                {i18n._({ id: 'sessionSummary.exclude', message: 'Exclude' })}
                              </Button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </PanelTable>
                </div>
              )
            })}
          </Panel>
        </Tabs>
      </div>
    </section>
  )
}
