import { useLingui } from '@lingui/react'
import { ActionIcon, Button, SimpleGrid, Text, TextInput } from '@mantine/core'
import { fromSi, type LadderRecord, toSi } from '@rangefoundry/schema'
import { Delete as DeleteIcon } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { decimalMark, formatNumber, plainNumber } from '../i18n/number.ts'
import { dayText, localDay } from '../lib/dates.ts'
import { limitSay, measuredOf, recordAt, roomFor, type StepKey, withRecord } from '../lib/ladder-records.ts'
import { conditionsText, parseVelocity, parseWeather, type WeatherText, weatherText } from '../lib/range-entry.ts'
import type { UnitSystem } from '../lib/units.ts'
import { rangeCardNote } from '../lib/workbench.ts'
import { choiceDialog } from './confirm.tsx'
import { printAlone } from './print.ts'
import { Message } from './states.tsx'
import {
  type Change,
  Conditions,
  type DayOfShot,
  onShotDay,
  StepRecordDrawer,
  setField,
  signName,
  signs,
  stepKeyAt,
  weatherOf,
  withWeather,
} from './step-record.tsx'
import { useInputEcho, useResult } from './workbench-context.ts'
import { Measurements, measuredSteps } from './workbench-results.tsx'

/** The smallest side of a control on this tab, px (44 px on a phone). */
const target = 44

const padKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'] as const

type Weather = NonNullable<LadderRecord['conditions']>

/** A step of the strip: its record's key (none for a step whose value the run does not carry), its name and its simulated muzzle velocity, m/s. */
export type EntryStep = { key: StepKey | undefined; name: string; simulated?: number | undefined }

/** A change of the load's step records. */
export type RecordsChange = (f: (rs: LadderRecord[]) => LadderRecord[]) => void

/** What the parts of the entry share: the selected step's record and how to change it. */
type StepProps = {
  record: LadderRecord | undefined
  change: Change
  stepName: string
  system: UnitSystem
}

/** Whether a range card of the Trajectory tab's result is in the page (it renders into `body`). */
function useRangeCard() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const check = () => setReady(document.querySelector('.range-card') !== null)
    check()
    const observer = new MutationObserver(check)
    observer.observe(document.body, { childList: true })
    return () => observer.disconnect()
  }, [])
  return ready
}

/** Whether 2 s passed since the run: the card follows a run after the trajectory's 150 ms delay. */
function useWaited(runId: number | undefined) {
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    setWaited(false)
    if (runId === undefined) return
    const timer = setTimeout(() => setWaited(true), 2000)
    return () => clearTimeout(timer)
  }, [runId])
  return waited
}

const dayKey = (day: string) => `range-day:${day}`

/** The conditions of the range day `day` kept in this browser, in stored units; none when unreadable. */
function readDay(day: string): Weather | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(dayKey(day)) ?? 'null') as Record<string, unknown>
    const c: Weather = {}
    for (const k of ['airTemperature', 'stationPressure', 'windSpeed'] as const) {
      const value = (d?.[k] as { value?: unknown } | undefined)?.value
      if (typeof value === 'number' && Number.isFinite(value)) c[k] = { value }
    }
    return Object.keys(c).length ? c : undefined
  } catch {
    return undefined
  }
}

/** False when the browser refused to keep them. */
function keepDay(day: string, c: Weather) {
  try {
    localStorage.setItem(dayKey(day), JSON.stringify(c))
    return true
  } catch {
    return false
  }
}

/** The range day shots go to: today's when the page opened. Past midnight the first shot asks whether a new day begins, which starts with the conditions of the day before. */
export function useRangeDay() {
  const { t } = useTranslation()
  const [day, setDay] = useState(() => {
    const date = localDay(new Date())
    return { date, conditions: readDay(date), asked: date }
  })

  /** The day of a shot fired now and its conditions; undefined when the question was dismissed. */
  async function dayOfShot(): ReturnType<DayOfShot> {
    const today = localDay(new Date())
    if (today === day.asked) return day
    const was = dayText(day.date)
    const choice = await choiceDialog({
      title: t('New range day?'),
      message: t(
        'This page has been open since {day}. A new day starts with the conditions of {day}; you can change them below.',
        {
          day: was,
        },
      ),
      confirmLabel: t('Start a new day'),
      alternativeLabel: t('Stay on {day}', { day: was }),
    })
    if (!choice) return
    const kept = readDay(today)
    const next =
      choice === 'confirm'
        ? { date: today, conditions: kept ?? day.conditions, asked: today }
        : { ...day, asked: today }
    if (choice === 'confirm' && !kept && next.conditions) keepDay(today, next.conditions)
    setDay(next)
    return next
  }

  return {
    date: day.date,
    conditions: day.conditions,
    setConditions: (conditions: Weather) => setDay((d) => ({ ...d, conditions })),
    dayOfShot,
  }
}

/** The step's strings without its last shot; an emptied string goes. */
function withoutLastShot(r: LadderRecord) {
  const all = r.strings ?? []
  const last = all.at(-1)
  if (!last) return r
  const strings =
    last.shots.length > 1 ? [...all.slice(0, -1), { ...last, shots: last.shots.slice(0, -1) }] : all.slice(0, -1)
  return setField(r, 'strings', strings.length ? strings : undefined)
}

/** A velocity in the units shown without its unit, to 0.1 as a chronograph reads; a dash for none. */
const velocityCell = (ms: number | undefined, system: UnitSystem) =>
  ms === undefined ? '–' : formatNumber(system.velocity.fromSi(ms), 1)

/** The ladder's steps in one row that scrolls sideways, each with its shot count; the selected one is the chart's and the grid's too. */
function StepRibbon({
  steps,
  selected,
  select,
  records,
}: {
  steps: readonly EntryStep[]
  selected: number
  select: (i: number) => void
  records: readonly LadderRecord[]
}) {
  const { t, tn } = useTranslation()
  const ribbon = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ribbon.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selected])
  if (steps.length < 2) return null
  return (
    <div ref={ribbon} className="range-steps" role="group" aria-label={t('Ladder step')}>
      {steps.map((s, i) => {
        if (!s.key) return null
        const n = measuredOf(recordAt(records, s.key))?.shots ?? 0
        return (
          <Button
            key={`${s.key.kind} ${s.key.value}`}
            variant={i === selected ? 'filled' : 'default'}
            aria-pressed={i === selected}
            mih={target}
            onClick={() => select(i)}
          >
            <span className="range-step">
              <span>{s.name}</span>
              <span className="range-step-count">{tn(n, '{count} shot', '{count} shots')}</span>
            </span>
          </Button>
        )
      })}
    </div>
  )
}

/** The simulated velocity beside the last shot, mean, SD and ES of what was measured. */
function StepStats({ step, record, stepName, system }: StepProps & { step: EntryStep }) {
  const { t } = useTranslation()
  const measured = measuredOf(record)?.velocity
  const last = record?.strings?.at(-1)?.shots.at(-1)
  const v = (ms: number | undefined) => velocityCell(ms, system)
  return (
    <section
      aria-label={t('Velocities of {step} in {unit}', {
        step: stepName,
        unit: system.velocity.symbol,
      })}
    >
      <dl className="range-stats">
        {'simulated' in step && (
          <div>
            <dt>{t('Simulated')}</dt>
            <dd>{v(step.simulated)}</dd>
          </div>
        )}
        <div>
          <dt>{t('Last')}</dt>
          <dd>{v(last && toSi('velocity', last.velocity.value))}</dd>
        </div>
        <div>
          <dt>{t('Mean')}</dt>
          <dd>{v(measured?.mean)}</dd>
        </div>
        <div>
          <dt>{t('SD')}</dt>
          <dd>{v(measured?.standardDeviation)}</dd>
        </div>
        <div>
          <dt>{t('ES (n)')}</dt>
          <dd>{measured ? `${v(measured.extremeSpread)} (${plainNumber(measured.count)})` : '–'}</dd>
        </div>
      </dl>
    </section>
  )
}

/** Cold bore and fouling marks for the next shot, the velocity field with its keys, and Add shot. */
function ShotEntry({
  record,
  change,
  stepName,
  system,
  day,
  onSaid,
}: StepProps & { day: ReturnType<typeof useRangeDay>; onSaid: (text: string) => void }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const [typed, setTyped] = useState('')
  const [marks, setMarks] = useState({ coldBore: false, fouling: false })
  const [error, setError] = useState<string>()
  // a second Enter while "New range day?" asks adds no second shot
  const asking = useRef(false)
  const strings = record?.strings ?? []

  async function add() {
    if (asking.current) return
    const p = parseVelocity(typed, system.velocity.toSi, t, i18n)
    if ('error' in p) return setError(p.error)
    const last = strings.at(-1)
    if (!(last && roomFor.shot(last.shots.length)) && !roomFor.string(record)) return setError(limitSay.strings(t))
    setError(undefined)
    asking.current = true
    const shotDay = await day.dayOfShot().finally(() => {
      asking.current = false
    })
    if (!shotDay) return
    const shot = {
      velocity: { value: fromSi('velocity', p.velocity) },
      ...(marks.coldBore && { coldBore: true }),
      ...(marks.fouling && { fouling: true }),
    }
    change((r) => {
      const all = r.strings ?? []
      const end = all.at(-1)
      return onShotDay(
        {
          ...r,
          strings:
            end && roomFor.shot(end.shots.length)
              ? [...all.slice(0, -1), { ...end, shots: [...end.shots, shot] }]
              : [...all, { shots: [shot] }],
        },
        shotDay,
      )
    })
    setTyped('')
    setMarks({ coldBore: false, fouling: false })
    const n = strings.reduce((sum, s) => sum + s.shots.length, 1)
    // a step record holds one date: a shot of a later day goes under the step's first one
    const kept = record?.date && record.date !== shotDay.date ? record.date : undefined
    onSaid(
      kept
        ? t('Shot {n} added to {step}, which keeps its date {day}.', { n, step: stepName, day: dayText(kept) })
        : t('Shot {n} added to {step}.', { n, step: stepName }),
    )
  }

  return (
    <>
      <div className="range-marks" role="group" aria-label={t('Next shot')}>
        {(['coldBore', 'fouling'] as const).map((m) => (
          <Button
            key={m}
            variant={marks[m] ? 'filled' : 'default'}
            aria-pressed={marks[m]}
            mih={target}
            onClick={() => setMarks((x) => ({ ...x, [m]: !x[m] }))}
          >
            {m === 'coldBore' ? t('Cold bore') : t('Fouling shot')}
          </Button>
        ))}
      </div>
      <form
        className="range-entry"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <TextInput
          label={t('Velocity ({unit})', { unit: system.velocity.symbol })}
          size="lg"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          value={typed}
          error={error}
          onChange={(e) => setTyped(e.currentTarget.value)}
          rightSectionWidth={target + 8}
          rightSection={
            <ActionIcon
              variant="subtle"
              size={target}
              aria-label={t('Delete last digit')}
              onClick={() => setTyped((x) => x.slice(0, -1))}
            >
              <DeleteIcon size={24} aria-hidden="true" />
            </ActionIcon>
          }
        />
        {/* Add shot takes the last key's place, so the pad and the button fit the first screen */}
        <SimpleGrid cols={3} spacing="xs" role="group" aria-label={t('Number pad')}>
          {padKeys.map((k) => {
            // the decimal key writes the mark of the language shown; the field takes either mark
            const text = k === '.' ? decimalMark() : k
            return (
              <Button
                key={k}
                type="button"
                variant="default"
                h={52}
                fz="xl"
                aria-label={k === '.' ? t('Decimal mark') : undefined}
                onClick={() => setTyped((x) => (x + text).slice(0, 8))}
              >
                {text}
              </Button>
            )
          })}
          <Button
            type="submit"
            h={52}
            aria-label={t('Add shot to {step}', { step: stepName })}
            disabled={typed.trim() === ''}
          >
            {t('Add shot')}
          </Button>
        </SimpleGrid>
      </form>
    </>
  )
}

/** The step's shots in the order fired with their marks, and the removal of the last one. */
function ShotList({ record, change, stepName, system, onSaid }: StepProps & { onSaid: (text: string) => void }) {
  const { t } = useTranslation()
  const shots = (record?.strings ?? []).flatMap((s) => s.shots)
  return (
    <section aria-labelledby="range-shots">
      <Text id="range-shots" component="h2" fw={600} tabIndex={-1}>
        {t('Shots, {step}', { step: stepName })}
      </Text>
      {shots.length === 0 ? (
        <Text size="sm">{t('No shot entered yet.')}</Text>
      ) : (
        <>
          <ol className="range-shots">
            {shots.map((s, i) => (
              // oxlint-disable-next-line react/no-array-index-key -- shots have no id: the position is the key
              <li key={i}>
                {`${plainNumber(i + 1)}: ${velocityCell(toSi('velocity', s.velocity.value), system)}`}
                {s.coldBore && <span className="range-mark"> {t('cold bore')}</span>}
                {s.fouling && <span className="range-mark"> {t('fouling')}</span>}
                {s.excluded && <span className="range-mark"> {t('left out')}</span>}
              </li>
            ))}
          </ol>
          <Button
            variant="default"
            mih={target}
            mt="xs"
            onClick={() => {
              change(withoutLastShot)
              onSaid(t('Shot {n} removed.', { n: shots.length }))
              // the button goes with the last shot: the focus stays in the list
              if (shots.length === 1) document.getElementById('range-shots')?.focus()
            }}
          >
            {t('Remove the last shot')}
          </Button>
        </>
      )}
    </section>
  )
}

/** The pressure signs seen at the step, one toggle each, worded as observations. */
function SignToggles({ record, change }: StepProps) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="range-signs">
      <Text id="range-signs" component="h2" fw={600}>
        {t('Pressure signs you saw')}
      </Text>
      <Text size="sm" c="dimmed">
        {t(
          'Observations, not a measured pressure: each sign has other causes, and seeing none proves no pressure either.',
        )}
      </Text>
      <div className="range-marks">
        {signs.map((sign) => {
          const on = record?.pressureSigns?.includes(sign) ?? false
          return (
            <Button
              key={sign}
              variant={on ? 'filled' : 'default'}
              aria-pressed={on}
              mih={target}
              onClick={() =>
                change((r) => {
                  const was = r.pressureSigns ?? []
                  const next = signs.filter((x) => (x === sign ? !was.includes(x) : was.includes(x)))
                  return setField(r, 'pressureSigns', next.length ? next : undefined)
                })
              }
            >
              {signName(sign, t)}
            </Button>
          )
        })}
      </div>
    </section>
  )
}

const stepId = (r: StepKey) => `${r.kind} ${r.value}`

/** The conditions of the range day, typed once and kept in this browser; the steps fired that day that follow them change with them. */
function DayConditions({
  range,
  records,
  setRecords,
  stepKey,
  record,
  change,
  stepName,
  system,
}: StepProps & {
  range: ReturnType<typeof useRangeDay>
  records: readonly LadderRecord[]
  setRecords: RecordsChange
  stepKey: StepKey
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const day = range.conditions
  const [text, setText] = useState(() => weatherText(day, system))
  // a switch of units writes the day's values in the new ones
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- only the units rewrite the fields
  useEffect(() => setText(weatherText(day, system)), [system])
  const [error, setError] = useState<string>()
  const [kept, setKept] = useState(true)
  const [own, setOwn] = useState(false)
  // a step without conditions takes the day's with its first shot
  const followsDay = !record?.conditions || weatherOf(record.conditions) === weatherOf(day)
  // the steps following the day as a field's edit began, so a step matching a half-typed value keeps its own
  const followers = useRef<Set<string>>(undefined)
  function begin() {
    const was = weatherOf(day)
    followers.current = new Set(
      records
        // a step whose shots were all removed keeps its date and air values, so it still follows; a powder temperature alone does not
        .filter(
          (r) =>
            r.date === range.date &&
            (!!r.strings?.length || weatherOf(r.conditions) !== weatherOf(undefined)) &&
            weatherOf(r.conditions) === was,
        )
        .map(stepId),
    )
    return followers.current
  }

  function set(next: WeatherText) {
    setText(next)
    const now = parseWeather(next, system, t, i18n)
    if ('error' in now) return setError(now.error)
    setError(undefined)
    range.setConditions(now.conditions)
    setKept(keepDay(range.date, now.conditions))
    const ids = followers.current ?? begin()
    const follows = (r: LadderRecord) => ids.has(stepId(r))
    // no step follows the day: the load stays as it was, so it does not read as changed
    if (records.some(follows)) setRecords((rs) => rs.map((r) => (follows(r) ? withWeather(r, now.conditions) : r)))
  }

  return (
    <section aria-labelledby="range-day">
      <Text id="range-day" component="h2" fw={600}>
        {t('Conditions of the range day')}
      </Text>
      <Text size="sm" c="dimmed">
        {t('Every step fired that day takes them, unless it has conditions of its own.')}
      </Text>
      <div className="range-day-fields">
        {/* no decimal keypad: the one of iOS has no minus for a winter day */}
        <TextInput
          label={t('Air temperature ({unit})', { unit: system.temperature.symbol })}
          size="lg"
          value={text.temperature}
          onFocus={begin}
          onChange={(e) => set({ ...text, temperature: e.currentTarget.value })}
        />
        <TextInput
          label={t('Air pressure ({unit})', { unit: system.airPressure.symbol })}
          size="lg"
          inputMode="decimal"
          value={text.pressure}
          onFocus={begin}
          onChange={(e) => set({ ...text, pressure: e.currentTarget.value })}
        />
        <TextInput
          label={t('Wind speed ({unit})', { unit: system.windSpeed.symbol })}
          size="lg"
          inputMode="decimal"
          value={text.wind}
          onFocus={begin}
          onChange={(e) => set({ ...text, wind: e.currentTarget.value })}
        />
      </div>
      {error && (
        <Text size="sm" c="var(--error-text)" role="alert">
          {error}
        </Text>
      )}
      {!kept && <Message severity="error">{t('This browser did not keep the conditions of the day.')}</Message>}
      <Text size="sm" mt="xs">
        {followsDay
          ? t('{step} takes the conditions of the day.', { step: stepName })
          : t('{step} has its own conditions: {conditions}', {
              step: stepName,
              conditions: conditionsText(record?.conditions, system, t) || t('none'),
            })}
      </Text>
      <div className="range-marks">
        <Button
          variant="default"
          mih={target}
          aria-expanded={own}
          aria-controls="range-own-conditions"
          onClick={() => setOwn((o) => !o)}
        >
          {t('Own conditions for this step')}
        </Button>
        {/* a day with no values would clear the step's own */}
        {!followsDay && day && weatherOf(day) !== weatherOf(undefined) && (
          <Button
            variant="default"
            mih={target}
            onClick={() => {
              change((r) => withWeather(r, day))
              setOwn(false)
            }}
          >
            {t('Use the conditions of the day')}
          </Button>
        )}
      </div>
      <div id="range-own-conditions" hidden={!own}>
        {own && (
          <Conditions
            // a step of its own, or a step the day just changed, starts its fields afresh
            key={`${stepId(stepKey)} ${weatherOf(day)}`}
            record={record}
            change={change}
            system={system}
          />
        )}
      </div>
    </section>
  )
}

/** The rest of the step's record in the panel, the chronograph files and the range card. */
function RangeActions() {
  const { t } = useTranslation()
  const { ok, steps, system, setSeen, chronoSessions, setChronoSessions } = useResult()
  const { trajectoryLoad } = useInputEcho()
  const [chrono, setChrono] = useState(false)
  const [panel, setPanel] = useState(false)
  const card = useRangeCard()
  // the range card is the Trajectory tab's result: mounting the tab (hidden) computes it; offline its chunk may be missing, whose failed load would reload the page away from the entries
  const runId = ok?.id
  const waited = useWaited(runId)
  useEffect(() => {
    if (runId !== undefined && navigator.onLine)
      setSeen((s) => (s.has('trajectory') ? s : new Set([...s, 'trajectory'])))
  }, [runId, setSeen])
  return (
    <>
      <div className="range-actions">
        <Button variant="default" mih={target} onClick={() => setPanel(true)}>
          {t('Group, date and note')}
        </Button>
        <Button
          variant="default"
          mih={target}
          aria-expanded={chrono}
          aria-controls="range-chrono"
          onClick={() => setChrono((c) => !c)}
        >
          {t('Chronograph')}
        </Button>
        <Button
          variant="default"
          mih={target}
          disabled={!card}
          aria-describedby={card ? undefined : 'range-card-needs'}
          // the range card's own module stays with the Trajectory tab, which renders the card
          onClick={() => printAlone('range-card')}
        >
          {t('Print range card')}
        </Button>
      </div>
      <p id="range-card-needs" className="range-needs">
        {rangeCardNote(true, trajectoryLoad.bullet, waited && !card, t)}
      </p>
      <div id="range-chrono" hidden={!chrono}>
        {chrono && (
          <Measurements
            idPrefix="range-measurements"
            steps={measuredSteps(steps, ok)}
            system={system}
            sessions={chronoSessions}
            setSessions={setChronoSessions}
          />
        )}
      </div>
      <StepRecordDrawer opened={panel} onClose={() => setPanel(false)} />
    </>
  )
}

/** The selected ladder step's range record typed with one hand, on the workbench's Range tab and in Range mode; `children` follow the entry. */
export function RangeEntry({
  steps,
  selected,
  select,
  records,
  setRecords,
  system,
  day,
  problem,
  children,
}: {
  steps: readonly EntryStep[]
  selected: number
  select: (i: number) => void
  records: readonly LadderRecord[]
  setRecords: RecordsChange
  system: UnitSystem
  day: ReturnType<typeof useRangeDay>
  /** A write that failed, shown next to the entry. */
  problem?: string | undefined
  children?: ReactNode
}) {
  const [said, setSaid] = useState('')
  const step = steps[selected]
  const key = step?.key
  if (!step || !key) return null
  const props: StepProps = {
    record: recordAt(records, key),
    change: (f) => setRecords((rs) => withRecord(rs, key, f)),
    stepName: step.name,
    system,
  }
  return (
    <>
      <StepRibbon steps={steps} selected={selected} select={select} records={records} />
      <StepStats {...props} step={step} />
      <ShotEntry key={stepId(key)} {...props} day={day} onSaid={setSaid} />
      <div role="status" className="range-said">
        {said}
      </div>
      {problem && <Message severity="error">{problem}</Message>}
      <ShotList {...props} onSaid={setSaid} />
      <SignToggles {...props} />
      <DayConditions
        // a new day may bring the conditions another tab kept for it
        key={day.date}
        {...props}
        range={day}
        records={records}
        setRecords={setRecords}
        stepKey={key}
      />
      {children}
    </>
  )
}

/** Below 48em: the range entry of the workbench's selected ladder step; the result footer shows the simulation. */
export function RangeView({ drafted }: { drafted: boolean }) {
  const { t } = useTranslation()
  const { ok, steps, stepValue, select, system, ladderRecords, setLadderRecords } = useResult()
  // kept once per range day in this browser; the steps carry a copy, so a record holds what applied
  const day = useRangeDay()
  if (!ok || !stepKeyAt(ok, ok.selected) || !steps[ok.selected])
    return (
      <section className="range-view" aria-label={t('Range mode')}>
        <Text>{t('Run the simulation to enter shots per ladder step.')}</Text>
      </section>
    )
  return (
    <section className="range-view" aria-label={t('Range mode')}>
      {!drafted && (
        <Message severity="error">
          {t(
            'This browser did not keep the draft: the range entries are lost on a reload. Save the load to keep them.',
          )}
        </Message>
      )}
      <RangeEntry
        steps={steps.map((s, i) => ({
          key: stepKeyAt(ok, i),
          name: stepValue(s),
          simulated: s.body?.result.muzzleVelocity,
        }))}
        selected={ok.selected}
        select={select}
        records={ladderRecords}
        setRecords={setLadderRecords}
        system={system}
        day={day}
      >
        <RangeActions />
      </RangeEntry>
    </section>
  )
}
