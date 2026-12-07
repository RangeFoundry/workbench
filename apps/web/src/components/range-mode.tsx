import {
  Button,
  Group,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { toSi } from '@rangefoundry/schema'
import { Camera, Delete as DeleteIcon, Gauge, Trash } from 'lucide-react'
import Link from '@/platform/link.tsx'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { decimalMark, formatNumber, plainNumber } from '../i18n/number.ts'
import type { Translator } from '../i18n/translate.ts'
import { openOnWorkbench } from '../lib/open-loads.ts'
import type { RangeStep } from '../lib/range-entry.ts'
import { loadSummary, rangeStats } from '../lib/range-entry.ts'
import { type UnitSystem, withUnit } from '../lib/units.ts'
import englishMessages from '../locales/en/components/range-mode.json' with { type: 'json' }
import { BarCount, PageBar } from './page-bar.tsx'
import { EmptyNote, Message } from './states.tsx'
import { useOnline, useRangeMode } from './use-range-mode.ts'

loadEnglish(englishMessages)

/** The smallest side of a control on this page, px (WCAG 2.2 criterion 2.5.5). */
const target = 44

const padKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'] as const

/** `+1`, `0`, `−2` as a ladder step's name next to its charge. */
function stepName(step: RangeStep, system: UnitSystem, t: Translator['t']) {
  const charge = step.charge === undefined ? undefined : toSi('mass', step.charge)
  const text = charge === undefined ? t('Load as saved') : withUnit('charge', system, charge)
  if (step.offset === undefined || step.offset === 0) return text
  return `${text} (${step.offset > 0 ? '+' : '−'}${plainNumber(Math.abs(step.offset))})`
}

/** The offer to add the session's rounds to the firearm's count: the button names the number it adds. */
function RoundCount({ r }: { r: ReturnType<typeof useRangeMode> }) {
  const { t, tn } = useTranslation()
  const offer = r.roundOffer
  if (!offer) return null
  const n = r.roundsTyped
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void r.addRounds()
      }}
    >
      <Group align="flex-end" wrap="nowrap">
        <TextInput
          label={t('Rounds fired')}
          description={t('With fouling shots, sighters and missed readings.')}
          size="lg"
          inputMode="numeric"
          w="8rem"
          value={r.rounds}
          onChange={(e) => r.setRounds(e.currentTarget.value)}
          error={n === undefined && t('Enter a whole number of rounds, 1 or more.')}
        />
        <Button type="submit" variant="default" mih={target} disabled={r.saving || n === undefined}>
          {tn(
            n ?? offer.shots,
            'Add {count} shot to the round count of {name}',
            'Add {count} shots to the round count of {name}',
            { name: offer.name },
          )}
        </Button>
      </Group>
    </form>
  )
}

/** A velocity with its unit, n/a without one. */
const velocityText = (ms: number | undefined, system: UnitSystem, t: Translator['t']) =>
  ms === undefined
    ? t('n/a')
    : `${formatNumber(system.velocity.fromSi(ms), 1)} ${system.velocity.symbol}`

/** The saved load to enter shots for, and what its name in the select may cut: its components. */
function LoadChoice({ r }: { r: ReturnType<typeof useRangeMode> }) {
  const { t } = useTranslation()
  if (!r.loads?.length) return null
  const summary = r.load ? loadSummary(r.load.data, r.nameOf ?? (() => undefined), r.system, t) : []
  return (
    <div>
      <NativeSelect
        label={t('Saved load')}
        size="lg"
        title={r.load?.name}
        value={r.loadId ?? ''}
        onChange={(e) => r.choose(e.currentTarget.value || undefined)}
        data={[
          { value: '', label: t('Choose a load'), disabled: true },
          ...r.loads.map((l) => ({ value: l.id, label: l.name })),
        ]}
      />
      {r.load && (
        // room for both lines from the start: the names read later move nothing below
        <div className="range-load-summary" data-load-summary style={{ minHeight: '2.875rem' }}>
          {summary.map((line, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- at most two lines in a fixed order
            <Text key={i} size="sm" c="dimmed">
              {line}
            </Text>
          ))}
        </div>
      )}
    </div>
  )
}

/** The unsaved loads of closed workbench tabs: Save and open makes one a saved load here, Delete drops it after asking. */
function DraftList({ r }: { r: ReturnType<typeof useRangeMode> }) {
  const { t } = useTranslation()
  if (r.loadDrafts.length === 0) return null
  return (
    <section aria-labelledby="range-drafts">
      <Text id="range-drafts" fw={600}>
        {t('Drafts in this browser')}
      </Text>
      <Stack gap="xs" mt="xs">
        {r.loadDrafts.map((d) => (
          <Group key={`${d.key} ${d.index}`} gap="xs" wrap="nowrap" data-draft>
            <Text style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{d.tab.name}</Text>
            <Button variant="default" mih={target} onClick={() => void r.openDraft(d)}>
              {t('Save and open')}
            </Button>
            <Button
              variant="default"
              mih={target}
              miw={target}
              aria-label={t('Delete the draft {name}', { name: d.tab.name })}
              onClick={() => void r.deleteDraft(d)}
            >
              <Trash size={18} aria-hidden="true" />
            </Button>
          </Group>
        ))}
      </Stack>
    </section>
  )
}

/** The count, mean, SD and ES of the step's shots, above the number pad. */
function RangeStats({ r, step }: { r: ReturnType<typeof useRangeMode>; step: string }) {
  const { t } = useTranslation()
  const stats = rangeStats(r.string)
  if (!stats) return null
  const shown = (ms: number | undefined) => velocityText(ms, r.system, t)
  return (
    <section aria-label={t('Statistics, {step}', { step })}>
      <dl
        style={{
          display: 'grid',
          gridTemplateColumns: 'auto 1fr',
          gap: '0 var(--mantine-spacing-md)',
          margin: 0,
        }}
      >
        <div style={{ display: 'contents' }}>
          <dt>{t('Shots counted')}</dt>
          <dd style={{ margin: 0 }}>{plainNumber(stats.count)}</dd>
        </div>
        <div style={{ display: 'contents' }}>
          <dt>{t('Mean')}</dt>
          <dd style={{ margin: 0 }}>{shown(stats.mean)}</dd>
        </div>
        <div style={{ display: 'contents' }}>
          <dt>{t('SD')}</dt>
          <dd style={{ margin: 0 }}>{shown(stats.standardDeviation)}</dd>
        </div>
        <div style={{ display: 'contents' }}>
          <dt>{t('ES')}</dt>
          <dd style={{ margin: 0 }}>{shown(stats.extremeSpread)}</dd>
        </div>
      </dl>
    </section>
  )
}

export function RangeMode() {
  const { t } = useTranslation()
  const r = useRangeMode()
  const online = useOnline()
  const { system } = r
  const unit = system.velocity.symbol
  const shown = (ms: number | undefined) => velocityText(ms, system, t)

  return (
    <>
      <PageBar
        title={/*i18n*/ { id: 'page.range', message: 'Range mode' }}
        translated
        status={<BarCount>{online ? t('Online') : t('Offline, saved on this device')}</BarCount>}
      />
      <Stack gap="md" maw="32rem" mx="auto" py="md" px="md">
        {r.failure && <Message severity="error">{r.failure}</Message>}
        {r.loads?.length === 0 && r.loadDrafts.length === 0 && (
          <EmptyNote
            icon={<Gauge size={32} aria-hidden="true" />}
            title={t('No saved loads in this browser')}
            description={t('Save a load in the workbench while online, then open it here.')}
            action={
              <Button component={Link} href="/workbench" mih={target}>
                {t('Open the workbench')}
              </Button>
            }
          />
        )}
        <LoadChoice r={r} />
        <DraftList r={r} />
        {r.load && r.step && (
          <>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="visually-hidden">{t('Ladder step')}</legend>
              {/* cells of one width, so the steps line up whatever their number */}
              <div
                className="range-steps"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(7rem, 1fr))',
                  gap: 'var(--mantine-spacing-xs)',
                }}
              >
                {r.steps.map((s) => (
                  <Button
                    key={s.key}
                    variant={s.key === r.step?.key ? 'filled' : 'default'}
                    aria-pressed={s.key === r.step?.key}
                    mih={target}
                    miw={target}
                    onClick={() => r.chooseStep(s.key)}
                  >
                    {stepName(s, system, t)}
                  </Button>
                ))}
              </div>
            </fieldset>
            <RangeStats r={r} step={stepName(r.step, system, t)} />
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void r.add()
              }}
            >
              <Stack gap="sm">
                <TextInput
                  label={t('Velocity ({unit})', { unit })}
                  size="lg"
                  inputMode="none"
                  autoComplete="off"
                  enterKeyHint="done"
                  value={r.entry}
                  onChange={(e) => r.setEntry(e.currentTarget.value)}
                />
                <SimpleGrid cols={3} spacing="xs" aria-label={t('Number pad')} role="group">
                  {padKeys.map((key) => {
                    // the decimal key writes the mark of the language shown
                    const k = key === '.' ? decimalMark() : key
                    return (
                      <Button
                        key={key}
                        type="button"
                        variant="default"
                        h={56}
                        fz="xl"
                        onClick={() => r.append(k)}
                      >
                        {k}
                      </Button>
                    )
                  })}
                  <Button
                    type="button"
                    variant="default"
                    h={56}
                    aria-label={t('Delete last digit')}
                    onClick={r.erase}
                  >
                    <DeleteIcon size={24} aria-hidden="true" />
                  </Button>
                </SimpleGrid>
                <Button type="submit" h={56} fz="lg" disabled={r.saving || r.entry.trim() === ''}>
                  {t('Add shot')}
                </Button>
              </Stack>
            </form>
            <div role="status" aria-live="polite">
              {r.saved}
            </div>
            {r.problem && <Message severity="error">{r.problem}</Message>}
            <section aria-label={t('Shots of this step')}>
              <Text component="h2" fw={600} mb="xs">
                {t('Shots, {step}', { step: stepName(r.step, system, t) })}
              </Text>
              {(r.string?.shots.length ?? 0) === 0 && <Text>{t('No shot entered yet.')}</Text>}
              <ol style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {r.string?.shots.map((shot, k) => (
                  // shots have no id: the position in the string is the key
                  // oxlint-disable-next-line react/no-array-index-key -- shots are only appended
                  <li key={k}>
                    <Group justify="space-between" wrap="nowrap">
                      <Text td={shot.excluded ? 'line-through' : undefined}>
                        {plainNumber(k + 1)}: {shown(shot.velocity.value)}
                        {shot.excluded && (
                          <span className="visually-hidden"> {t('(excluded)')}</span>
                        )}
                      </Text>
                      <Button
                        variant={shot.excluded ? 'filled' : 'default'}
                        aria-pressed={!!shot.excluded}
                        aria-label={t('Exclude shot {n}', { n: k + 1 })}
                        mih={target}
                        miw={target}
                        onClick={() => void r.exclude(k, !shot.excluded)}
                      >
                        {t('Exclude')}
                      </Button>
                    </Group>
                  </li>
                ))}
              </ol>
            </section>
            <section aria-label={t('Conditions and note')}>
              <Text component="h2" fw={600} mb="xs">
                {t('Conditions and note')}
              </Text>
              <Stack gap="sm">
                {r.lastWeather && !Object.values(r.weather).some((v) => v.trim()) && (
                  <Button
                    variant="default"
                    mih={target}
                    onClick={() =>
                      r.lastWeather && void r.keep({ weather: r.lastWeather, note: r.note })
                    }
                  >
                    {t('Copy the conditions of the last step')}
                  </Button>
                )}
                <TextInput
                  label={t('Air temperature ({unit})', { unit: system.temperature.symbol })}
                  size="lg"
                  value={r.weather.temperature}
                  onChange={(e) =>
                    void r.keep({
                      weather: { ...r.weather, temperature: e.currentTarget.value },
                      note: r.note,
                    })
                  }
                />
                <TextInput
                  label={t('Air pressure ({unit})', { unit: system.airPressure.symbol })}
                  size="lg"
                  inputMode="decimal"
                  value={r.weather.pressure}
                  onChange={(e) =>
                    void r.keep({
                      weather: { ...r.weather, pressure: e.currentTarget.value },
                      note: r.note,
                    })
                  }
                />
                <TextInput
                  label={t('Wind speed ({unit})', { unit: system.windSpeed.symbol })}
                  size="lg"
                  inputMode="decimal"
                  value={r.weather.wind}
                  onChange={(e) =>
                    void r.keep({
                      weather: { ...r.weather, wind: e.currentTarget.value },
                      note: r.note,
                    })
                  }
                />
                <Textarea
                  label={t('Note')}
                  size="lg"
                  autosize
                  minRows={2}
                  maxLength={2000}
                  value={r.note}
                  onChange={(e) => void r.keep({ weather: r.weather, note: e.currentTarget.value })}
                />
                {(r.string?.shots.length ?? 0) === 0 && (
                  <Text size="sm">{t('Kept with the first shot of this step.')}</Text>
                )}
              </Stack>
            </section>
            <Button
              component={Link}
              href="/groups"
              variant="default"
              mih={target}
              leftSection={<Camera aria-hidden="true" />}
            >
              {t('Shot groups for a target photo')}
            </Button>
            <RoundCount r={r} />
            <Button
              component={Link}
              href="/workbench"
              variant="default"
              mih={target}
              onClick={() => r.load && openOnWorkbench(r.load.id)}
            >
              {t('Open the load in the workbench')}
            </Button>
            <Button component={Link} href="/session" variant="default" mih={target}>
              {t('Session summary')}
            </Button>
          </>
        )}
      </Stack>
    </>
  )
}
