import { Button, Group, NativeSelect, Text, TextInput } from '@mantine/core'
import { BarCount } from '@rangefoundry/ui'
import { Camera, Gauge, Trash } from 'lucide-react'
import { useState } from 'react'
import Link from '@/platform/link.tsx'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { dayText } from '../lib/dates.ts'
import { recordAt, sameStep, savedSteps, stepText, withRecord } from '../lib/ladder-records.ts'
import { openOnWorkbench } from '../lib/open-loads.ts'
import { loadSummary } from '../lib/range-entry.ts'
import englishMessages from '../locales/en/components/range-mode.json' with { type: 'json' }
import { PageBar } from './page-bar.tsx'
import { EmptyNote, Message } from './states.tsx'
import { type DayOfShot, RecordDrawer } from './step-record.tsx'
import { useOnline, useRangeMode } from './use-range-mode.ts'
import { RangeEntry, useRangeDay } from './workbench-range.tsx'

loadEnglish(englishMessages)

/** The smallest side of a control on this page, px (WCAG 2.2 criterion 2.5.5). */
const target = 44

type Range = ReturnType<typeof useRangeMode>

/** The offer to add the day's rounds to the firearm's count: the button names the number it adds. */
function RoundCount({ r }: { r: Range }) {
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

/** The load to enter shots for, the workbench's unsaved ones first, and what its name in the select may cut: its components. */
function LoadChoice({ r }: { r: Range }) {
  const { t } = useTranslation()
  if (!r.loads?.length) return null
  const summary = r.load ? loadSummary(r.load.data, r.nameOf ?? (() => undefined), r.system, t) : []
  return (
    <div>
      <NativeSelect
        label={t('Load')}
        size="lg"
        title={r.load?.name}
        value={r.load?.value ?? ''}
        onChange={(e) => r.choose(e.currentTarget.value || undefined)}
        data={[
          { value: '', label: t('Choose a load'), disabled: true },
          ...r.loads.map((l) => ({
            value: l.value,
            label: l.draft === undefined ? l.name : t('{name}, unsaved', { name: l.name }),
          })),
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

/** The step records of this browser's loads by the day they were fired, newest first; one opens its load and step here. */
function RangeDays({ r }: { r: Range }) {
  const { t, tn } = useTranslation()
  if (r.days.length === 0) return null
  return (
    <section aria-labelledby="range-days">
      <Text id="range-days" component="h2" fw={600}>
        {t('Range days')}
      </Text>
      {r.days.map(({ date, steps }) => (
        <section key={date} aria-label={dayText(date)}>
          <Text component="h3" size="sm" fw={600} mt="xs">
            {dayText(date)}
          </Text>
          <ul className="range-days">
            {steps.map(({ load, record }) => {
              const at = savedSteps(load.data).findIndex((k) => sameStep(k, record))
              const shots = (record.strings ?? []).reduce((n, s) => n + s.shots.length, 0)
              const text = tn(shots, '{load}, {step}: {count} shot', '{load}, {step}: {count} shots', {
                load: load.name,
                step: stepText(record, r.system),
              })
              const current = load.value === r.load?.value && at === r.selected
              return (
                <li key={`${load.value} ${record.kind} ${record.value}`}>
                  {at < 0 ? (
                    <Text size="sm">{t('{text} (not a step of the ladder now)', { text })}</Text>
                  ) : (
                    <Button
                      variant={current ? 'light' : 'subtle'}
                      justify="start"
                      fullWidth
                      mih={target}
                      aria-current={current || undefined}
                      onClick={() => {
                        r.choose(load.value, at)
                        window.scrollTo({ top: 0 })
                      }}
                    >
                      {text}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </section>
  )
}

/** The unsaved loads of closed workbench tabs: Save and open makes one a saved load here, Delete drops it after asking. */
function DraftList({ r }: { r: Range }) {
  const { t } = useTranslation()
  if (r.loadDrafts.length === 0) return null
  return (
    <section aria-labelledby="range-drafts">
      <Text id="range-drafts" fw={600}>
        {t('Drafts of closed workbench tabs')}
      </Text>
      <div className="range-actions">
        {r.loadDrafts.map((d) => (
          <Group key={`${d.key} ${d.index}`} gap="xs" data-draft w="100%">
            <Text style={{ flex: '1 1 8rem', overflowWrap: 'anywhere' }}>{d.tab.name}</Text>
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
      </div>
    </section>
  )
}

/** The links and actions under the entry: the rest of the step's record, the round count, the photo tool and the workbench. */
function RangeLinks({ r, dayOfShot }: { r: Range; dayOfShot: DayOfShot }) {
  const { t } = useTranslation()
  const [panel, setPanel] = useState(false)
  const key = r.steps[r.selected]?.key
  const load = r.load
  if (!load) return null
  return (
    <>
      <div role="status" aria-live="polite">
        {r.saved}
      </div>
      <RoundCount r={r} />
      <div className="range-actions">
        <Button variant="default" mih={target} onClick={() => setPanel(true)}>
          {t('Group, date and note')}
        </Button>
        <Button
          component={Link}
          href="/groups"
          variant="default"
          mih={target}
          leftSection={<Camera aria-hidden="true" />}
        >
          {t('Shot groups for a target photo')}
        </Button>
        {load.id && (
          <Button
            component={Link}
            href="/workbench"
            variant="default"
            mih={target}
            onClick={(e) => load.id && openOnWorkbench(load.id, e)}
          >
            {t('Open the load in the workbench')}
          </Button>
        )}
        <Button component={Link} href="/session" variant="default" mih={target}>
          {t('Session summary')}
        </Button>
      </div>
      <RecordDrawer
        opened={panel}
        onClose={() => setPanel(false)}
        stepKey={key}
        record={key && recordAt(r.records, key)}
        change={(f) => key && r.setRecords((rs) => withRecord(rs, key, f))}
        system={r.system}
        dayOfShot={dayOfShot}
      />
    </>
  )
}

export function RangeMode() {
  const { t } = useTranslation()
  const r = useRangeMode()
  const online = useOnline()
  // above the load's entry, so a switch of load keeps the day and its question past midnight
  const day = useRangeDay()

  return (
    <>
      <PageBar
        title={/*i18n*/ { id: 'page.range', message: 'Range mode' }}
        translated
        status={<BarCount>{online ? t('Online') : t('Offline, saved on this device')}</BarCount>}
      />
      <div className="range-view range-page">
        {r.failure && <Message severity="error">{r.failure}</Message>}
        {r.loads?.length === 0 && r.loadDrafts.length === 0 && (
          <EmptyNote
            icon={<Gauge size={32} aria-hidden="true" />}
            title={t('No load in this browser yet')}
            description={t('Start a load in the workbench, then enter its shots here, online or offline.')}
            action={
              <Button component={Link} href="/workbench" mih={target}>
                {t('Open the workbench')}
              </Button>
            }
          />
        )}
        <LoadChoice r={r} />
        {r.load && r.steps.length === 0 && (
          <Text>
            {t(
              'This load has no first ladder step yet: set its charge, seating or powder temperature in the workbench to enter shots.',
            )}
          </Text>
        )}
        {r.load && r.steps.length > 0 && (
          <RangeEntry
            key={r.load.value}
            steps={r.steps}
            selected={r.selected}
            select={r.select}
            records={r.records}
            setRecords={r.setRecords}
            system={r.system}
            day={day}
            problem={r.problem}
          >
            <RangeLinks r={r} dayOfShot={day.dayOfShot} />
          </RangeEntry>
        )}
        <RangeDays r={r} />
        <DraftList r={r} />
      </div>
    </>
  )
}
