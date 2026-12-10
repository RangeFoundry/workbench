import { useLingui } from '@lingui/react'
import {
  ActionIcon,
  Button,
  Checkbox,
  Drawer,
  Group,
  NativeSelect,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { fromSi, type LadderRecord, toSi } from '@rangefoundry/schema'
import { Trash } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { parseNumber, plainNumber } from '../i18n/number.ts'
import type { Translator } from '../i18n/translate.ts'
import { ambiguousMessage } from '../lib/ambiguous-number.ts'
import {
  limitSay,
  type Measured,
  measuredOf,
  recordAt,
  roomFor,
  type StepKey,
  stepKey,
  withRecord,
} from '../lib/ladder-records.ts'
import { parseVelocity, parseWeather, type WeatherText, weatherText } from '../lib/range-entry.ts'
import { stringStats } from '../lib/string-stats.ts'
import { controlSize } from '../lib/theme.ts'
import { fixedFieldText, formatQuantity, type Quantity, type UnitSystem, withUnit } from '../lib/units.ts'
import { signedDelta } from './run-delta.ts'
import { SimulationNotice } from './simulation-notice.tsx'
import { type OtherLoad, useResult } from './workbench-context.ts'
import { loadRatioText, type Outcome, type ShownStep, shownSteps } from './workbench-outcome.ts'

type Ok = Extract<Outcome, { kind: 'ok' }>
type Sign = NonNullable<LadderRecord['pressureSigns']>[number]

/** The key of step `i` of a run; none for a step whose value the run does not carry. */
export function stepKeyAt(ok: Ok, i: number): StepKey | undefined {
  const s = ok.steps[i]
  const kind = ok.ladder.kind
  const si = kind === 'seating' ? s?.seating?.value : kind === 'temperature' ? s?.temperature : s?.charge
  return si === undefined ? undefined : stepKey(kind, si)
}

/** The record of each step of `ok`, in step order. */
export const stepRecords = (ok: Ok, records: readonly LadderRecord[]) =>
  ok.steps.map((_, i) => {
    const key = stepKeyAt(ok, i)
    return key && recordAt(records, key)
  })

export function signName(sign: Sign, t: Translator['t']) {
  const names: Record<Sign, string> = {
    flattenedPrimer: t('Flattened primer'),
    crateredPrimer: t('Cratered primer'),
    piercedPrimer: t('Pierced primer'),
    ejectorMark: t('Ejector mark'),
    hardBoltLift: t('Hard bolt lift'),
    caseHeadExpansion: t('Case head expansion'),
  }
  return names[sign]
}

export const signs: Sign[] = [
  'flattenedPrimer',
  'crateredPrimer',
  'piercedPrimer',
  'ejectorMark',
  'hardBoltLift',
  'caseHeadExpansion',
]

/** The measured cells of a step's grid row: shots, mean, SD and ES, group, signs. */
export function measuredCells(m: Measured | undefined, system: UnitSystem, t: Translator['t']) {
  const v = (ms: number | undefined) => (ms === undefined ? '' : formatQuantity('velocity', system, ms))
  const n = m?.signs.length ?? 0
  return [
    m?.shots ? plainNumber(m.shots) : '',
    v(m?.velocity?.mean),
    v(m?.velocity?.standardDeviation),
    v(m?.velocity?.extremeSpread),
    m?.group === undefined ? '' : formatQuantity('length', system, m.group),
    n === 0 ? '' : n === 1 ? signName(m?.signs[0] as Sign, t) : t('{count} signs', { count: n }),
  ]
}

/** A typed number in a unit to SI: `undefined` for an empty field. */
function typedSi(
  text: string,
  unit: UnitSystem[keyof UnitSystem],
  i18n: ReturnType<typeof useLingui>['i18n'],
  t: Translator['t'],
): { si: number | undefined } | { error: string } {
  const p = parseNumber(text)
  if (p.kind === 'empty') return { si: undefined }
  if (p.kind === 'ambiguous') return { error: ambiguousMessage(p, i18n) }
  if (p.kind !== 'number' || p.value <= 0) return { error: t('Enter a number above zero.') }
  return { si: unit.toSi(p.value) }
}

/** The chart toolbar's buttons that open the shown step's range record and the compare, in the toolbar's free room so the chart keeps its height. */
export function StepRecordControls() {
  const { t } = useTranslation()
  const { ok, steps } = useResult()
  const [panel, setPanel] = useState<'record' | 'compare'>()
  const close = () => setPanel(undefined)
  const shown = ok && steps[ok.selected]
  return (
    <>
      <Button
        variant="default"
        size={controlSize.row.button}
        aria-label={steps.length > 1 ? t('Range record, step {label}', { label: shown?.label ?? '' }) : undefined}
        onClick={() => setPanel('record')}
        disabled={!shown || !shown.body}
      >
        {t('Range record')}
      </Button>
      <Button variant="default" size={controlSize.row.button} onClick={() => setPanel('compare')}>
        {t('Compare A and B')}
      </Button>
      <StepRecordDrawer opened={panel === 'record'} onClose={close} />
      <StepCompareDrawer opened={panel === 'compare'} onClose={close} />
    </>
  )
}

/** One step's range record on the workbench: chronograph strings, group, pressure signs, conditions, date and note, kept in the load. */
export function StepRecordDrawer({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { ok, steps, stepValue, select, ladderRecords, setLadderRecords, system } = useResult()
  const key = (ok && steps[ok.selected] && stepKeyAt(ok, ok.selected)) || undefined
  const runnable = steps.filter((s) => s.body)
  return (
    <RecordDrawer
      opened={opened}
      onClose={onClose}
      stepKey={key}
      record={key && recordAt(ladderRecords, key)}
      change={(f) => key && setLadderRecords((rs) => withRecord(rs, key, f))}
      system={system}
    >
      {ok && runnable.length > 1 && (
        <NativeSelect
          label={t('Step')}
          size={controlSize.bar.input}
          data={runnable.map((s) => ({
            value: String(s.n - 1),
            label: t('Step {label}, {value}', { label: s.label, value: stepValue(s) }),
          }))}
          value={String(ok.selected)}
          onChange={(e) => select(Number(e.currentTarget.value))}
        />
      )}
    </RecordDrawer>
  )
}

/** A step's range record in a side panel, on the workbench and in Range mode; `children` choose the step. */
export function RecordDrawer({
  opened,
  onClose,
  stepKey,
  record,
  change,
  system,
  dayOfShot,
  children,
}: {
  opened: boolean
  onClose: () => void
  stepKey: StepKey | undefined
  record: LadderRecord | undefined
  change: Change
  system: UnitSystem
  /** The range day a shot added here goes to; none leaves the record's date as it is. */
  dayOfShot?: DayOfShot | undefined
  children?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <Drawer.Root opened={opened && !!stepKey} onClose={onClose} position="right" size="md">
      <Drawer.Overlay />
      <Drawer.Content className="step-panel">
        {/* a div: a second <header> beside the site header would be another banner landmark */}
        <Drawer.Header component="div">
          <Drawer.Title>{t('Range record')}</Drawer.Title>
          <Drawer.CloseButton aria-label={t('Close the range record')} />
        </Drawer.Header>
        <Drawer.Body>
          {stepKey && (
            <Stack gap="md">
              {children}
              <Text size="sm" c="dimmed">
                {t(
                  'What you measured and saw at the range for this step, saved with the load. The simulated values stay apart: simulation, not load data.',
                )}
              </Text>
              <StepForm
                // a step of its own starts its fields afresh
                key={`${stepKey.kind} ${stepKey.value}`}
                record={record}
                change={change}
                system={system}
                dayOfShot={dayOfShot}
              />
            </Stack>
          )}
        </Drawer.Body>
      </Drawer.Content>
    </Drawer.Root>
  )
}

export type Change = (f: (r: LadderRecord) => LadderRecord) => void

/** The day of a shot fired now and its conditions; undefined when the user did not choose one. */
export type DayOfShot = () => Promise<{ date: string; conditions: Weather | undefined } | undefined>

/** `r` dated `day` unless it has a date, with the day's conditions unless it has its own. */
export function onShotDay(r: LadderRecord, day: { date: string; conditions: Weather | undefined }) {
  const dated = { ...r, date: r.date ?? day.date }
  return day.conditions && !r.conditions ? withWeather(dated, day.conditions) : dated
}

/** `r` without `field`, or with it set to `value`. */
export function setField<K extends keyof LadderRecord>(r: LadderRecord, field: K, value: LadderRecord[K]) {
  const { [field]: _, ...rest } = r
  return (value === undefined ? rest : { ...rest, [field]: value }) as LadderRecord
}

function StepForm({
  record,
  change,
  system,
  dayOfShot,
}: {
  record: LadderRecord | undefined
  change: Change
  system: UnitSystem
  dayOfShot: DayOfShot | undefined
}) {
  const { t } = useTranslation()
  return (
    <>
      <TextInput
        type="date"
        label={t('Date fired')}
        size={controlSize.bar.input}
        value={record?.date ?? ''}
        onChange={(e) => {
          const v = e.currentTarget.value
          change((r) => setField(r, 'date', /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined))
        }}
      />
      <Strings record={record} change={change} system={system} dayOfShot={dayOfShot} />
      <GroupFields record={record} change={change} system={system} />
      <Checkbox.Group
        label={t('Pressure signs you saw')}
        description={t(
          'Observations, not a measured pressure: each sign has other causes, and seeing none proves no pressure either.',
        )}
        value={record?.pressureSigns ?? []}
        onChange={(v) =>
          change((r) => setField(r, 'pressureSigns', v.length ? signs.filter((s) => v.includes(s)) : undefined))
        }
      >
        <Stack gap="xs" mt="xs">
          {signs.map((s) => (
            <Checkbox key={s} value={s} label={signName(s, t)} />
          ))}
        </Stack>
      </Checkbox.Group>
      <Conditions record={record} change={change} system={system} />
      <Textarea
        label={t('Note')}
        autosize
        minRows={2}
        maxLength={2000}
        value={record?.note ?? ''}
        onChange={(e) => {
          const v = e.currentTarget.value
          change((r) => setField(r, 'note', v || undefined))
        }}
      />
    </>
  )
}

type StringList = NonNullable<LadderRecord['strings']>
type Shot = StringList[number]['shots'][number]

/** The strings with shot `k` of string `si` changed, or removed for `undefined`; an emptied string goes. */
function withShot(strings: StringList, si: number, k: number, shot: Shot | undefined) {
  const next = strings
    .map((s, i) =>
      i !== si
        ? s
        : {
            ...s,
            shots: shot ? s.shots.map((x, j) => (j === k ? shot : x)) : s.shots.filter((_, j) => j !== k),
          },
    )
    .filter((s) => s.shots.length > 0)
  return next.length ? next : undefined
}

function Strings({
  record,
  change,
  system,
  dayOfShot,
}: {
  record: LadderRecord | undefined
  change: Change
  system: UnitSystem
  dayOfShot: DayOfShot | undefined
}) {
  const { t, tn } = useTranslation()
  const { i18n } = useLingui()
  const strings = record?.strings ?? []
  const [to, setTo] = useState(String(Math.max(strings.length - 1, 0)))
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string>()
  const unit = system.velocity
  const into = Math.min(Number(to), strings.length)
  const setShot = (si: number, k: number, shot: Shot | undefined) =>
    change((r) => setField(r, 'strings', withShot(r.strings ?? [], si, k, shot)))
  const add = async () => {
    const v = parseVelocity(typed, unit.toSi, t, i18n)
    if ('error' in v) return setError(v.error)
    if (into >= strings.length && !roomFor.string(record)) return setError(limitSay.strings(t))
    if (!roomFor.shot(strings[into]?.shots.length ?? 0)) return setError(limitSay.stringShots(t))
    const day = dayOfShot && (await dayOfShot())
    if (dayOfShot && !day) return
    setError(undefined)
    setTyped('')
    const shot = { velocity: { value: fromSi('velocity', v.velocity) } }
    change((r) => {
      const all = r.strings ?? []
      const next = {
        ...r,
        strings:
          into < all.length
            ? all.map((s, i) => (i === into ? { ...s, shots: [...s.shots, shot] } : s))
            : [...all, { shots: [shot] }],
      }
      return day ? onShotDay(next, day) : next
    })
    if (into >= strings.length) setTo(String(strings.length))
  }
  return (
    <section aria-labelledby="step-record-chrono">
      <Text id="step-record-chrono" component="h3" fw={600} mb="xs">
        {t('Chronograph')}
      </Text>
      {strings.map((s, si) => {
        const st = stringStats(s.shots.filter((x) => !x.fouling))
        return (
          // strings have no id: their position is the key
          // oxlint-disable-next-line react/no-array-index-key -- strings are appended and removed as a whole
          <div key={si} className="step-string">
            <Text size="sm" fw={600}>
              {t('String {n}', { n: si + 1 })}
            </Text>
            <div className="step-scroll">
              <Table className="step-shots" withRowBorders={false}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t('Shot')}</Table.Th>
                    <Table.Th className="num">{t('Velocity ({unit})', { unit: unit.symbol })}</Table.Th>
                    <Table.Th>{t('Cold bore')}</Table.Th>
                    <Table.Th>{t('Fouling')}</Table.Th>
                    <Table.Th>{t('Left out')}</Table.Th>
                    <Table.Th>
                      <span className="visually-hidden">{t('Remove')}</span>
                    </Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {s.shots.map((shot, k) => {
                    const n = k + 1
                    const mark = (field: 'coldBore' | 'fouling', on: boolean) => {
                      const { [field]: _, ...rest } = shot
                      setShot(si, k, on ? { ...rest, [field]: true } : rest)
                    }
                    return (
                      // oxlint-disable-next-line react/no-array-index-key -- shots have no id: the position in the string is the key
                      <Table.Tr key={k}>
                        <Table.Td>{plainNumber(n)}</Table.Td>
                        <Table.Td className="num">
                          {formatQuantity('velocity', system, toSi('velocity', shot.velocity.value))}
                        </Table.Td>
                        <Table.Td>
                          <Checkbox
                            aria-label={t('Cold bore, shot {n}', { n })}
                            checked={!!shot.coldBore}
                            onChange={(e) => mark('coldBore', e.currentTarget.checked)}
                          />
                        </Table.Td>
                        <Table.Td>
                          <Checkbox
                            aria-label={t('Fouling shot, shot {n}', { n })}
                            checked={!!shot.fouling}
                            onChange={(e) => mark('fouling', e.currentTarget.checked)}
                          />
                        </Table.Td>
                        <Table.Td>
                          <Checkbox
                            aria-label={t('Left out of the statistics, shot {n}', { n })}
                            checked={!!shot.excluded}
                            onChange={(e) => {
                              const { excluded: _, ...rest } = shot
                              setShot(si, k, e.currentTarget.checked ? { ...rest, excluded: true } : rest)
                            }}
                          />
                        </Table.Td>
                        <Table.Td>
                          <ActionIcon
                            variant="subtle"
                            size={controlSize.row.icon}
                            aria-label={t('Remove shot {n}', { n })}
                            onClick={() => setShot(si, k, undefined)}
                          >
                            <Trash aria-hidden="true" />
                          </ActionIcon>
                        </Table.Td>
                      </Table.Tr>
                    )
                  })}
                </Table.Tbody>
              </Table>
            </div>
            {st && (
              <Text size="sm">
                {tn(
                  st.count,
                  'Mean {mean}, SD {sd}, ES {es} over {count} shot',
                  'Mean {mean}, SD {sd}, ES {es} over {count} shots',
                  {
                    mean: withUnit('velocity', system, st.mean),
                    sd:
                      st.standardDeviation === undefined
                        ? t('n/a')
                        : withUnit('velocity', system, st.standardDeviation),
                    es: withUnit('velocity', system, st.extremeSpread),
                    count: st.count,
                  },
                )}
              </Text>
            )}
          </div>
        )
      })}
      <form
        className="step-add-shot"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <TextInput
          label={t('Velocity ({unit})', { unit: unit.symbol })}
          size={controlSize.bar.input}
          inputMode="decimal"
          value={typed}
          error={error}
          onChange={(e) => setTyped(e.currentTarget.value)}
        />
        {strings.length > 0 && (
          <NativeSelect
            label={t('Into')}
            size={controlSize.bar.input}
            data={[
              ...strings.map((_, i) => ({
                value: String(i),
                label: t('String {n}', { n: i + 1 }),
              })),
              { value: String(strings.length), label: t('A new string') },
            ]}
            value={String(into)}
            onChange={(e) => setTo(e.currentTarget.value)}
          />
        )}
        <Button type="submit" variant="default" size={controlSize.bar.button}>
          {t('Add shot')}
        </Button>
      </form>
      <Text size="xs" c="dimmed" mt="xs">
        {t('Fouling shots and shots left out are not in the mean, SD and ES.')}
      </Text>
    </section>
  )
}

function GroupFields({
  record,
  change,
  system,
}: {
  record: LadderRecord | undefined
  change: Change
  system: UnitSystem
}) {
  const { t, tn } = useTranslation()
  const { i18n } = useLingui()
  const g = record?.group
  const text = (q: 'range' | 'length', mm: number | undefined) =>
    mm === undefined ? '' : fixedFieldText(q, system, toSi('length', mm))
  const [distance, setDistance] = useState(text('range', g?.distance.value))
  const [size, setSize] = useState(text('length', g?.size?.value))
  const [error, setError] = useState<{ distance?: string; size?: string }>({})
  const shots = g?.shots?.length ?? 0
  const write = (d: string, s: string) => {
    const dist = typedSi(d, system.range, i18n, t)
    const sz = typedSi(s, system.length, i18n, t)
    const errors = {
      ...('error' in dist && { distance: dist.error }),
      ...('error' in sz && { size: sz.error }),
    }
    const [dm, sm] = ['si' in dist ? dist.si : undefined, 'si' in sz ? sz.si : undefined]
    if (!errors.distance && dm === undefined && (sm !== undefined || shots > 0))
      errors.distance = t('Enter the distance to the target.')
    setError(errors)
    if (errors.distance || errors.size) return
    change((r) =>
      setField(
        r,
        'group',
        dm === undefined
          ? undefined
          : {
              ...(r.group?.shots && { shots: r.group.shots }),
              distance: { value: fromSi('length', dm) },
              ...(sm !== undefined && { size: { value: fromSi('length', sm) } }),
            },
      ),
    )
  }
  return (
    <section aria-labelledby="step-record-group">
      <Text id="step-record-group" component="h3" fw={600} mb="xs">
        {t('Group')}
      </Text>
      <Group grow align="flex-start">
        <TextInput
          label={t('Distance ({unit})', { unit: system.range.symbol })}
          size={controlSize.bar.input}
          inputMode="decimal"
          value={distance}
          error={error.distance}
          onChange={(e) => {
            setDistance(e.currentTarget.value)
            write(e.currentTarget.value, size)
          }}
        />
        <TextInput
          label={t('Group size ({unit})', { unit: system.length.symbol })}
          description={t('Center to center of the two shots farthest apart.')}
          size={controlSize.bar.input}
          inputMode="decimal"
          value={size}
          error={error.size}
          onChange={(e) => {
            setSize(e.currentTarget.value)
            write(distance, e.currentTarget.value)
          }}
        />
      </Group>
      {shots > 0 && (
        <Group justify="space-between" mt="xs">
          <Text size="sm">
            {tn(shots, '{count} shot on the target, from Shot groups', '{count} shots on the target, from Shot groups')}
          </Text>
          <Button
            variant="default"
            size={controlSize.row.button}
            onClick={() => {
              setError({})
              change((r) => (r.group ? { ...r, group: setShotsOff(r.group) } : r))
            }}
          >
            {t('Remove the shots')}
          </Button>
        </Group>
      )}
    </section>
  )
}

const setShotsOff = (g: NonNullable<LadderRecord['group']>) => {
  const { shots: _, ...rest } = g
  return rest
}

type Weather = NonNullable<LadderRecord['conditions']>

/** `r` with the air temperature, air pressure and wind of `c`; the powder temperature and humidity have no field on the page and stay as stored. */
export function withWeather(r: LadderRecord, c: Weather) {
  const { airTemperature: _a, stationPressure: _p, windSpeed: _w, ...kept } = r.conditions ?? {}
  const all = { ...kept, ...c }
  return setField(r, 'conditions', Object.keys(all).length ? all : undefined)
}

/** The air temperature, air pressure and wind of `c` as one text, to tell two apart. */
export const weatherOf = (c: Weather | undefined) =>
  JSON.stringify([c?.airTemperature?.value, c?.stationPressure?.value, c?.windSpeed?.value])

export function Conditions({
  record,
  change,
  system,
}: {
  record: LadderRecord | undefined
  change: Change
  system: UnitSystem
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const [text, setText] = useState<WeatherText>(() => weatherText(record?.conditions, system))
  const [error, setError] = useState<string>()
  const set = (next: WeatherText) => {
    setText(next)
    const read = parseWeather(next, system, t, i18n)
    if ('error' in read) return setError(read.error)
    setError(undefined)
    change((r) => withWeather(r, read.conditions))
  }
  const field = (k: keyof WeatherText, label: string) => (
    <TextInput
      label={label}
      size={controlSize.bar.input}
      inputMode="decimal"
      value={text[k]}
      onChange={(e) => set({ ...text, [k]: e.currentTarget.value })}
    />
  )
  return (
    <section aria-labelledby="step-record-conditions">
      <Text id="step-record-conditions" component="h3" fw={600} mb="xs">
        {t('Conditions')}
      </Text>
      <Stack gap="xs">
        {field('temperature', t('Air temperature ({unit})', { unit: system.temperature.symbol }))}
        {field('pressure', t('Air pressure ({unit})', { unit: system.airPressure.symbol }))}
        {field('wind', t('Wind speed ({unit})', { unit: system.windSpeed.symbol }))}
        {error && (
          <Text size="sm" c="var(--error-text)" role="alert">
            {error}
          </Text>
        )}
      </Stack>
    </section>
  )
}

/** A side of the compare: a step of this load or of another open load. */
type Side = {
  title: string
  step: ShownStep
  measured: Measured | undefined
}

const sideId = (load: string, i: number) => `${load}:${i}`

/** Two steps, of this load or of another open load, side by side with B − A. */
function StepCompareDrawer({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { ok, steps, otherLoads, ladderRecords } = useResult()
  const [picked, setPicked] = useState<{ a?: string; b?: string }>({})
  if (!ok) return null
  const others: OtherLoad[] = opened ? otherLoads() : []
  const loads = [
    { key: 'this', title: t('This load'), ok, records: ladderRecords, steps },
    ...others.map((o) => ({ ...o, steps: shownSteps(o.ok, t) })),
  ]
  const choices = loads.flatMap((l) =>
    l.steps.filter((s) => s.body).map((s) => ({ id: sideId(l.key, s.n - 1), load: l, step: s })),
  )
  const sideOf = (id: string | undefined, fallback: string) => {
    const c = choices.find((x) => x.id === id) ?? choices.find((x) => x.id === fallback)
    if (!c) return
    const key = stepKeyAt(c.load.ok, c.step.n - 1)
    return {
      id: c.id,
      title: c.load.title,
      step: c.step,
      measured: measuredOf(key && recordAt(c.load.records, key)),
    }
  }
  const next = steps.find((s) => s.body && s.n - 1 !== ok.selected)
  const a = sideOf(picked.a, sideId('this', ok.selected)) ?? sideOf(choices[0]?.id, '')
  const b =
    sideOf(picked.b, next ? sideId('this', next.n - 1) : '') ?? sideOf(choices.find((c) => c.id !== a?.id)?.id, '')
  return (
    <Drawer.Root opened={opened} onClose={onClose} position="right" size="lg">
      <Drawer.Overlay />
      <Drawer.Content className="step-panel">
        <Drawer.Header component="div">
          <Drawer.Title>{t('Compare A and B')}</Drawer.Title>
          <Drawer.CloseButton aria-label={t('Close the compare')} />
        </Drawer.Header>
        <Drawer.Body>
          <Stack gap="md">
            <SimpleGrid cols={{ base: 1, xs: 2 }}>
              {(['a', 'b'] as const).map((k) => (
                <SidePick
                  key={k}
                  label={k === 'a' ? t('A') : t('B')}
                  value={(k === 'a' ? a : b)?.id ?? ''}
                  loads={loads}
                  onChange={(v) => setPicked((p) => ({ ...p, [k]: v }))}
                />
              ))}
            </SimpleGrid>
            {choices.length < 2 ? (
              <Text size="sm">
                {t('A compare needs two steps with a result: a ladder, or a second load open in a tab.')}
              </Text>
            ) : (
              a && b && <CompareTable a={a} b={b} />
            )}
          </Stack>
        </Drawer.Body>
      </Drawer.Content>
    </Drawer.Root>
  )
}

function SidePick({
  label,
  value,
  loads,
  onChange,
}: {
  label: string
  value: string
  loads: { key: string; title: string; steps: ShownStep[] }[]
  onChange: (v: string) => void
}) {
  const { t } = useTranslation()
  const { stepValue } = useResult()
  const options = (l: (typeof loads)[number]) =>
    l.steps
      .filter((s) => s.body)
      .map((s) => ({
        value: sideId(l.key, s.n - 1),
        label: t('Step {label}, {value}', { label: s.label, value: stepValue(s) }),
      }))
  return (
    <NativeSelect
      label={label}
      size={controlSize.bar.input}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      data={
        loads.length === 1
          ? options(loads[0] as (typeof loads)[number])
          : loads.map((l) => ({ group: l.title, items: options(l) }))
      }
    />
  )
}

type Row = { label: string; a: ReactNode; b: ReactNode; delta: string | undefined }

/** A row of SI values of `q` with B − A; an empty cell where a side has none. */
function quantityRow(
  label: string,
  q: Quantity,
  x: number | undefined,
  y: number | undefined,
  system: UnitSystem,
): Row {
  return {
    label,
    a: x === undefined ? '' : withUnit(q, system, x),
    b: y === undefined ? '' : withUnit(q, system, y),
    delta: x === undefined || y === undefined ? undefined : signedDelta(q, y, x, system),
  }
}

/** Each side's group at its distance; the change only between groups shot at the same distance. */
function groupRow(ma: Measured | undefined, mb: Measured | undefined, system: UnitSystem, t: Translator['t']): Row {
  const text = (m: Measured | undefined) =>
    m?.group === undefined || m.groupDistance === undefined
      ? ''
      : t('{size} at {distance}', {
          size: withUnit('length', system, m.group),
          distance: withUnit('range', system, m.groupDistance),
        })
  const row = quantityRow(t('Group'), 'length', ma?.group, mb?.group, system)
  const same =
    ma?.groupDistance !== undefined &&
    mb?.groupDistance !== undefined &&
    Math.abs(ma.groupDistance - mb.groupDistance) < 1e-6
  return { ...row, a: text(ma), b: text(mb), delta: same ? row.delta : undefined }
}

/** The change between two percentages in whole points; undefined when either is missing or they round alike. */
function points(x: number | undefined, y: number | undefined, tn: Translator['tn']) {
  if (x === undefined || y === undefined) return
  const d = Math.round(y) - Math.round(x)
  if (d === 0) return
  return tn(Math.abs(d), '{sign}{count} point', '{sign}{count} points', { sign: d > 0 ? '+' : '−' })
}

const percent = (x: number | undefined, t: Translator['t']) =>
  x === undefined ? t('no limit') : `${plainNumber(Math.round(x))} %`

function simulatedRows(a: Side, b: Side, system: UnitSystem, tr: Translator): Row[] {
  const { t, tn } = tr
  const [ab, bb] = [a.step.body, b.step.body]
  if (!ab || !bb) return []
  const range = (r: typeof ab.pressureRange) =>
    t('{low} to {high}', {
      low: formatQuantity('pressure', system, r.lowPressure),
      high: withUnit('pressure', system, r.highPressure),
    })
  const top = signedDelta('pressure', bb.pressureRange.highPressure, ab.pressureRange.highPressure, system)
  const [pa, pb] = [a.step.d?.ofMax?.percent, b.step.d?.ofMax?.percent]
  const fill = (s: Side) => (s.step.d?.ratio === undefined ? undefined : s.step.d.ratio * 100)
  return [
    quantityRow(
      t('Peak pressure'),
      'pressure',
      ab.pressureRange.nominalPressure,
      bb.pressureRange.nominalPressure,
      system,
    ),
    {
      label: t('Pressure range'),
      a: range(ab.pressureRange),
      b: range(bb.pressureRange),
      delta: top && t('{delta} at the top', { delta: top }),
    },
    { label: t('% of Pmax'), a: percent(pa, t), b: percent(pb, t), delta: points(pa, pb, tn) },
    quantityRow(t('Muzzle velocity'), 'velocity', ab.result.muzzleVelocity, bb.result.muzzleVelocity, system),
    quantityRow(t('Muzzle energy'), 'energy', ab.result.muzzleEnergy, bb.result.muzzleEnergy, system),
    {
      label: t('Case fill'),
      a: a.step.at && loadRatioText(a.step.at, a.step.d?.ratio, t),
      b: b.step.at && loadRatioText(b.step.at, b.step.d?.ratio, t),
      delta: points(fill(a), fill(b), tn),
    },
    {
      label: t('Flags'),
      a: a.step.flag ?? t('none'),
      b: b.step.flag ?? t('none'),
      delta: undefined,
    },
  ]
}

function measuredRows(a: Side, b: Side, system: UnitSystem, t: Translator['t']): Row[] {
  const [ma, mb] = [a.measured, b.measured]
  if (!ma && !mb) return []
  const v = (k: 'mean' | 'standardDeviation' | 'extremeSpread') => [ma?.velocity?.[k], mb?.velocity?.[k]] as const
  const signsText = (m: Measured | undefined) =>
    m && (m.signs.length ? m.signs.map((s) => signName(s, t)).join(', ') : t('none seen'))
  return [
    quantityRow(t('Mean velocity'), 'velocity', ...v('mean'), system),
    quantityRow(t('SD'), 'velocity', ...v('standardDeviation'), system),
    quantityRow(t('ES'), 'velocity', ...v('extremeSpread'), system),
    groupRow(ma, mb, system, t),
    { label: t('Pressure signs'), a: signsText(ma), b: signsText(mb), delta: undefined },
  ]
}

function CompareTable({ a, b }: { a: Side; b: Side }) {
  const tr = useTranslation()
  const { t } = tr
  const { system } = useResult()
  const simulated = simulatedRows(a, b, system, tr)
  const measured = measuredRows(a, b, system, t)
  const head = (s: Side, letter: string) =>
    t('{letter}: {load}, step {label}', { letter, load: s.title, label: s.step.label })
  const rows = (rs: Row[]) =>
    rs.map((r) => (
      <Table.Tr key={r.label}>
        <Table.Th scope="row">{r.label}</Table.Th>
        <Table.Td className="num">{r.a}</Table.Td>
        <Table.Td className="num">{r.b}</Table.Td>
        <Table.Td className="num">{r.delta ?? ''}</Table.Td>
      </Table.Tr>
    ))
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a table wider than a narrow phone scrolls in its own box, which takes the focus for the arrow keys
    <div className="step-scroll" role="region" aria-label={t('Compare A and B')} tabIndex={0}>
      <Table className="step-compare">
        <caption className="visually-hidden">{t('Compare A and B')}</caption>
        <Table.Thead>
          <Table.Tr>
            <Table.Th scope="col">
              <span className="visually-hidden">{t('Value')}</span>
            </Table.Th>
            <Table.Th scope="col" className="num">
              <span aria-hidden="true">{t('A')}</span>
              <span className="visually-hidden">{head(a, t('A'))}</span>
            </Table.Th>
            <Table.Th scope="col" className="num">
              <span aria-hidden="true">{t('B')}</span>
              <span className="visually-hidden">{head(b, t('B'))}</span>
            </Table.Th>
            <Table.Th scope="col" className="num">
              {t('B − A')}
            </Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          <Table.Tr>
            <Table.Td colSpan={4}>
              <SimulationNotice screenOnly />
            </Table.Td>
          </Table.Tr>
          {rows(simulated)}
          {measured.length > 0 && (
            <>
              <Table.Tr>
                <Table.Td colSpan={4} fw={600}>
                  {t('Range records: measured and seen')}
                </Table.Td>
              </Table.Tr>
              {rows(measured)}
            </>
          )}
        </Table.Tbody>
      </Table>
    </div>
  )
}
