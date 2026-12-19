import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Popover } from '@astryxdesign/core/Popover'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { TableCell, TableRow } from '@astryxdesign/core/Table'
import type { I18n } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { type FreeRecoil, freeRecoil } from '@rangefoundry/ballistics'
import { fromSi } from '@rangefoundry/schema'
import { ipscPowerFactor, minimumImpulse } from '@rangefoundry/statistics'
import { ChevronLeft, ChevronRight, TriangleExclamationPoint } from 'lucide-react'
import { memo, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { formatNumber, plainNumber } from '../i18n/number.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import type { ErrorBody, InteriorResponse } from '../lib/api-types.ts'
import { describeCurve, type FittedPowder, isFitted, type UnfittedPowder } from '../lib/burn-rate.ts'
import { translateMessage } from '../lib/core-messages.ts'
import { limitShare, limitWithValue } from '../lib/limit-text.ts'
import { burnRateLabel, type Lot } from '../lib/lot-rows.ts'
import { momentumParts, momentumText, momentumUnit } from '../lib/momentum.ts'
import { type RunnableLadderKind, seatingLengthName } from '../lib/seating-ladder.ts'
import { storedChoice } from '../lib/stored-choice.ts'
import { niceTicks } from '../lib/ticks.ts'
import {
  formatQuantity,
  inchText,
  lengthText,
  msText,
  percentText,
  psi,
  shownLength,
  type UnitSystem,
  unitsOf,
  withUnit,
} from '../lib/units.ts'
import { type CapacityRule, capacityRuleText } from '../lib/volume-tolerance.ts'
import type { WarningField } from '../lib/warning-field.ts'
import { maxVolumeFraction, pressureLimit } from '../lib/workbench.ts'
import { popoverWidth } from './app-popover.tsx'
import { LazyVivacityChart } from './lazy-vivacity-chart.tsx'
import { NavIcon } from './nav-icons.tsx'
import { baselineStep, keyDelta, keyQuantities } from './run-delta.ts'
import { RecordSourcesLink } from './sources.tsx'
import { StandardBadge } from './standard-badge.tsx'
import { useExpertMode } from './use-more-fields.ts'
import { ChargeTargetOpen, useResult } from './workbench-context.ts'
import { derived, loadRatioText, needsNetwork, notReached, type Outcome, type ShownStep } from './workbench-outcome.ts'
import { WorkbenchTable } from './workbench-table.tsx'

const reasonText: Record<string, Message> = { noValue: msg('no value') }

/** What an invalid run (the reasons of `InteriorReason` in ballistics) means and what to change. */
const invalidRunText: Record<string, Message> = {
  input: msg("A value is outside the model's range. Check the field named below."),
  chamberVolume: msg(
    'The charge does not fit the chamber: the solid powder and its covolume fill the usable case volume. Lower the charge or enter a larger usable case volume.',
  ),
  noShotStart: msg(
    'The powder burned out before the bullet started to move. Raise the charge or lower the start pressure.',
  ),
  stuck: msg('The bullet stopped in the bore before the muzzle. Raise the charge or lower the bore resistance.'),
  integration: msg(
    'The calculation did not converge. Check the values, in particular the charge and the usable case volume.',
  ),
  maxTime: msg(
    'The bullet did not reach the muzzle within the run time. Raise the charge or check the bullet travel and the barrel length.',
  ),
}

/** A limit as stored: bar with the record's decimals, and psi. */
function limitValue(l: NonNullable<InteriorResponse['limits']>[number]) {
  if (l.pressure === undefined) return ''
  return `${plainNumber(+fromSi('pressure', l.pressure).toPrecision(12))} bar (${formatNumber(l.pressure / psi, 0)} psi)`
}

function yesNo(value: boolean | undefined, t: Translator['t']) {
  if (value === undefined) return ''
  return value ? <strong className="exceeded">{t('yes')}</strong> : t('no')
}

/** The sentence for an error answer: for a refused run what is wrong and what to change. */
function errorHeadline(status: number, b: Pick<ErrorBody, 'reason' | 'message'>, t: Translator['t'], i18n: I18n) {
  const sentence = status === 422 && b.reason ? invalidRunText[b.reason] : undefined
  if (sentence) return t(sentence)
  return b.message ? translateMessage(b.message, i18n) : t('HTTP {status}', { status })
}

/** The input of the load form a refusal points at: the one its `input` field names, else the charge, which every other reason's sentence asks to change. */
const refusalFields: Record<string, WarningField> = {
  'chamber.volume': 'volume',
  'barrel.twist': 'twist',
  charge: 'charge',
}

/** A refused run in one line, with the input to change; undefined for a run that was not refused. */
export function refusalOf(outcome: Outcome | undefined, t: Translator['t'], i18n: I18n) {
  if (outcome?.kind !== 'error') return
  const b = outcome.body
  if (outcome.status === 502 || !b) return { line: t(outcome.offline ? needsNetwork : notReached), field: undefined }
  const field = outcome.status !== 422 ? undefined : b.reason === 'input' ? refusalFields[b.field ?? ''] : 'charge'
  return { line: errorHeadline(outcome.status, b, t, i18n), field }
}

export function ErrorView({ outcome }: { outcome: Extract<Outcome, { kind: 'error' }> }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const b = outcome.body
  if (outcome.status === 502 || !b) return <p>{t(outcome.offline ? needsNetwork : notReached)}</p>
  return (
    <>
      {b.notice && <p>{t('Notice: {notice}', { notice: translateMessage(b.notice, i18n) })}</p>}
      {outcome.status === 400 && b.issues ? (
        <>
          <p>{t('The request does not match the schema:')}</p>
          <ul>
            {b.issues.map((i) => (
              <li key={`${i.path.join('.')} ${i.message}`}>
                {i.path.join('.')}: {translateMessage(i.message, i18n)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>{errorHeadline(outcome.status, b, t, i18n)}</p>
      )}
      {outcome.status === 422 && (b.reason || b.field) && (
        <p>
          {b.reason && b.field
            ? t('Reason: {reason}; field: {field}', {
                reason: translateMessage(b.reason, i18n),
                field: b.field,
              })
            : b.reason
              ? t('Reason: {reason}', { reason: translateMessage(b.reason, i18n) })
              : t('field: {field}', { field: b.field ?? '' })}
        </p>
      )}
      {outcome.status === 503 && b.reason === 'busy' && outcome.retryAfter && (
        <p>{t('Retry after {seconds} s', { seconds: outcome.retryAfter })}</p>
      )}
    </>
  )
}

/** The volume's part of the range's list: its tolerance, and the rule it follows (`volume-tolerance.ts`). */
function volumeText(fraction: number, rule: CapacityRule | undefined, t: Translator['t']) {
  const value = percentText(fraction)
  if (fraction >= maxVolumeFraction) return t('volume {value} (capped; the real spread can be wider)', { value })
  return rule
    ? t('volume {value}, from {rule}', { value, rule: t(capacityRuleText[rule]) })
    : t('volume {value}', { value })
}

/** The facts of the peak pressure readout: its time and travel and what the tolerance range covers (#209). */
export function peakFacts(ok: Extract<Outcome, { kind: 'ok' }>, system: UnitSystem, t: Translator['t']) {
  const { result: r, pressureRange: range } = ok.body
  const tol = range.tolerances
  const failed = range.cases.filter((c) => c.maxPressure === null).length
  const temperature =
    system.temperature === unitsOf.temperature.degF
      ? `${formatNumber((tol.temperatureKelvin * 9) / 5, 1)} °F`
      : `${formatNumber(tol.temperatureKelvin, 1)} K`
  const covered = [
    t('charge {value}', { value: percentText(tol.chargeFraction) }),
    volumeText(tol.volumeFraction, ok.volumeRule, t),
    ...(tol.massFraction > 0 ? [t('bullet mass {value}', { value: percentText(tol.massFraction) })] : []),
    t('burn rate {value}', { value: percentText(tol.burnRateFraction) }),
    t('temperature {value}', { value: temperature }),
    t('start pressure {value}', { value: percentText(tol.startPressureFraction) }),
  ].join(', ')
  return [
    t('At {time} and {travel} of travel.', {
      time: msText(r.maxPressureTime),
      travel: shownLength('travel', system, r.maxPressureTravel),
    }),
    t('The range covers the input tolerances only, no model error: {list}.', {
      list: covered,
    }),
    range.complete
      ? undefined
      : t('{failed} of {total} range cases could not be computed; the true range can be wider.', {
          failed,
          total: range.cases.length,
        }),
  ]
    .filter(Boolean)
    .join(' ')
}

/** The print's pressure range: the corner-case range, named, with its unit. */
const printedRange = (range: { low: number; high: number }, system: UnitSystem, t: Translator['t']) =>
  t('Corner-case range, input tolerances: {low} to {high} {unit}', {
    low: formatQuantity('pressure', system, range.low),
    high: formatQuantity('pressure', system, range.high),
    unit: system.pressure.symbol,
  })

/** A value that is a phrase, not a number: smaller, so it stays on one line in a tile. */
const readoutPhrase = 'readout-phrase'

/** A value and its unit, the unit in the muted small type of the readout units. */
const unit = (value: string, symbol: string) => (
  <>
    {value} <span className="readout-unit">{symbol}</span>
  </>
)

// the hover facts also as text: a title alone reaches neither the keyboard nor every screen reader
const readoutFact = (text: string | undefined) => text && <dd className="visually-hidden">{text}</dd>

/** Where the bullet's powder burns out, and how much of it is burnt at the muzzle. */
function BurnoutItem({ ok, system }: { ok: Extract<Outcome, { kind: 'ok' }>; system: UnitSystem }) {
  const { t } = useTranslation()
  const r = ok.body.result
  const burnoutTitle = r.burnout ? t('Burnout {time} after ignition.', { time: msText(r.burnout.time) }) : undefined
  const burnt = formatNumber(r.muzzleBurntFraction * 100, 0)
  const burnoutAt = (travel: number) =>
    unit(inchText(lengthText('travel', system, travel), system.length.symbol), system.length.symbol)
  return (
    <div title={[burnoutTitle, t('{percent} % burnt at the muzzle.', { percent: burnt })].filter(Boolean).join(' ')}>
      <dt>{t('Burnout at')}</dt>
      <dd className={r.burnout ? undefined : readoutPhrase}>
        {r.burnout ? burnoutAt(r.burnout.travel) : t('no burnout in the barrel')}
      </dd>
      <dd className="readout-note">{t('{percent} % burnt', { percent: burnt })}</dd>
      {readoutFact(burnoutTitle)}
    </div>
  )
}

/** The notes the run's gas factor carries when it is the default of a cartridge without a table. */
const gasFactorNotes: Record<string, Message> = {
  'cartridge record not loaded': msg('cartridge record not loaded'),
  'cartridge record without a CIP table': msg('cartridge record without a CIP table'),
}

/** The momentum of the free recoil, total, of the bullet and of the gas, in the unit of the page. */
function momentumNote(
  recoil: FreeRecoil,
  ok: Extract<Outcome, { kind: 'ok' }>,
  system: UnitSystem,
  t: Translator['t'],
) {
  const parts = momentumParts(recoil, ok.load.bullet.mass, ok.body.result.muzzleVelocity)
  return t('Momentum {total} {unit} (bullet {bullet}, gas {gas})', {
    total: momentumText(system, parts.total),
    bullet: momentumText(system, parts.bullet),
    gas: momentumText(system, parts.gas),
    unit: momentumUnit(system).symbol,
  })
}

/** The free recoil of the firearm, when its mass is known. */
function RecoilItem({ ok, system }: { ok: Extract<Outcome, { kind: 'ok' }>; system: UnitSystem }) {
  const { t } = useTranslation()
  const { firearmMass, gasFactor, gasFactorNote } = ok.printed
  if (firearmMass === undefined) return null
  const recoil = freeRecoil({
    firearmMass,
    projectileMass: ok.load.bullet.mass,
    chargeMass: ok.load.charge,
    muzzleVelocity: ok.body.result.muzzleVelocity,
    gasFactor,
  })
  const energy = `${formatNumber(system.energy.fromSi(recoil.energy), 1)} ${system.energy.symbol}`
  const velocity = `${formatNumber(system.velocity.fromSi(recoil.velocity), 2)} ${system.velocity.symbol}`
  const recoilNote = t('Free recoil {energy}, {velocity}', { energy, velocity })
  const known = gasFactorNote ? gasFactorNotes[gasFactorNote] : undefined
  const note = known ? t(known) : gasFactorNote
  const recoilTitle = note
    ? t(
        '{summary}. Kinetic energy and velocity of the free firearm. Momentum of the bullet plus the powder gas (charge mass times {factor} times muzzle velocity; factor {factor}, {note}); muzzle devices not counted.',
        { summary: recoilNote, factor: gasFactor, note },
      )
    : t(
        '{summary}. Kinetic energy and velocity of the free firearm. Momentum of the bullet plus the powder gas (charge mass times {factor} times muzzle velocity); muzzle devices not counted.',
        { summary: recoilNote, factor: gasFactor },
      )
  const momentum = momentumNote(recoil, ok, system, t)
  return (
    <div title={recoilTitle}>
      <dt>{t('Free recoil')}</dt>
      <dd>
        {unit(formatNumber(system.energy.fromSi(recoil.energy), 1), system.energy.symbol)},{' '}
        {unit(formatNumber(system.velocity.fromSi(recoil.velocity), 2), system.velocity.symbol)}
      </dd>
      <dd className="readout-note">{momentum}</dd>
      {readoutFact(recoilTitle)}
    </div>
  )
}

/** The muzzle spin: turns per second at the muzzle times 60; no rifling, no spin. */
function SpinItem({ ok }: { ok: Extract<Outcome, { kind: 'ok' }> }) {
  const { t } = useTranslation()
  const twist = ok.load.barrel.twist
  const spin = twist ? (ok.body.result.muzzleVelocity / twist) * 60 : undefined
  return (
    <div>
      <dt>{t('Muzzle spin')}</dt>
      <dd className={spin === undefined ? readoutPhrase : undefined}>
        {spin === undefined ? t('no twist') : unit(formatNumber(spin / 1000, 1), 'krpm')}
      </dd>
    </div>
  )
}

type OfMax = NonNullable<ReturnType<typeof derived>['ofMax']>

/** As wide as a tabular digit: in place of a missing digit it keeps a number's start and width. */
const figureSpace = '\u2007'

/** The peak pressure's share of the limit: as text in the report, else a button to the limits table. */
function PeakLimits({
  ok,
  system,
  printed,
  ofMax,
}: {
  ok: Extract<Outcome, { kind: 'ok' }>
  system: UnitSystem
  printed: boolean
  ofMax: OfMax
}) {
  const { t } = useTranslation()
  const pressure = ofMax.limit.pressure
  if (pressure === undefined) return null
  const percent = formatNumber(ofMax.percent, 0)
  const share = limitShare(ofMax.limit, percent, t)
  const lead = share.startsWith(percent) ? 3 - percent.length : 0
  return (
    <span>
      {printed ? (
        // the report prints the limits table itself: the limit as text, no control
        limitShare(ofMax.limit, percent, t, withUnit('pressure', system, pressure))
      ) : (
        <Popover
          placement="below"
          alignment="center"
          width={popoverWidth.table}
          padding={3}
          label={t('Pressure limits')}
          content={
            <div className="limits-popover">
              <LimitsView body={ok.body} system={system} />
            </div>
          }
        >
          <button
            type="button"
            className="readout-limits"
            data-over={ofMax.percent > 100 || undefined}
            aria-haspopup="dialog"
            title={limitWithValue(ofMax.limit, withUnit('pressure', system, pressure), t)}
          >
            <TriangleExclamationPoint size={14} aria-hidden="true" />
            {share.padStart(share.length + lead, figureSpace)}
          </button>
        </Popover>
      )}
    </span>
  )
}

/** The meter's colour step: from 85 % of the limit near, from 100 % over. */
const meterLevel = (percent: number) => (percent >= 100 ? 'over' : percent >= 85 ? 'near' : undefined)

/** Astryx ProgressBar semantic variant matching the pressure limit share. */
const meterVariant = (percent: number) => (percent >= 100 ? 'error' : percent >= 85 ? 'warning' : 'accent')

/** Whether secondary readouts under the 3 key cards are shown; open by default, one click folds them for maximum chart space (#210). */
const secondaryReadouts = storedChoice(
  'workbenchSecondaryReadouts',
  (text) => text !== 'off',
  (on) => (on ? null : 'off'),
)

const useSecondaryReadouts = () => useSyncExternalStore(secondaryReadouts.subscribe, secondaryReadouts.read, () => true)

/** Extra readouts are shown whenever Expert mode is on, or when the user has not folded them. */
function useReadoutVisibility() {
  const [expert] = useExpertMode()
  const secondary = useSecondaryReadouts()
  return { expert, allOpen: expert || secondary }
}

/** The charge for a wanted velocity or pressure: in the Charge block's head, and beside the readouts as `compact`. */
export function FindCharge({ compact }: { compact?: boolean }) {
  const open = useContext(ChargeTargetOpen)
  const { t } = useTranslation()
  if (!open) return null
  return (
    <span className={compact ? 'find-charge' : 'find-charge'}>
      <Button size="sm" variant="ghost" label={t('Find charge…')} onClick={open} />
    </span>
  )
}

/** The key readouts' changes against the same step of the baseline run, and the control that keeps the shown run as the baseline; one line, so nothing below moves. */
function RunChange({
  ok,
  system,
  allOpen,
  expert,
}: {
  ok: Extract<Outcome, { kind: 'ok' }>
  system: UnitSystem
  allOpen: boolean
  expert: boolean
}) {
  const { t } = useTranslation()
  const { baseline, keepBaseline } = useResult()
  const kept = baseline?.id === ok.id
  const before = kept ? undefined : baselineStep(baseline, ok)
  const changes = keyQuantities.flatMap((q) => keyDelta(q, ok, before, system) ?? [])
  const text = kept
    ? t('This run is the baseline.')
    : before &&
      (changes.length === 0
        ? t('No change against the baseline')
        : before.load.charge === ok.load.charge
          ? t('{changes} against the baseline', { changes: changes.join(', ') })
          : t('{changes} against the baseline at {from}', {
              changes: changes.join(', '),
              from: withUnit('charge', system, before.load.charge),
            }))
  return (
    <div className="readout-change">
      <dt className="visually-hidden">{t('Baseline')}</dt>
      <dd key={ok.id} className="readout-delta" title={text || undefined}>
        <span>{text}</span>
        <div className="readout-delta-actions">
          <Button
            variant="ghost"
            size="sm"
            isDisabled={kept}
            label={t('Keep as baseline')}
            onClick={() => !kept && keepBaseline()}
          />
          <FindCharge compact />
          {!expert && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={allOpen}
              label={allOpen ? t('Hide extra values') : t('All values')}
              onClick={() => secondaryReadouts.set(!allOpen)}
            />
          )}
        </div>
      </dd>
    </div>
  )
}

/** Peak pressure with its share of the limit and the limits table one click away, muzzle velocity and energy, then the others. */
export function Readouts({
  ok,
  system,
  stale,
  printed = false,
}: {
  ok: Extract<Outcome, { kind: 'ok' }>
  system: UnitSystem
  stale: boolean
  /** In the print report: text in place of controls. */
  printed?: boolean
}) {
  const { t } = useTranslation()
  const { expert, allOpen } = useReadoutVisibility()
  const { result: r, pressureRange: range } = ok.body
  // one pressure range on screen and in print: the tolerance range the CIP limit warnings check (#209)
  const toleranceRange = { low: range.lowPressure, high: range.highPressure }
  const { ofMax, lead, ratio } = derived(ok, t)
  const p = (pa: number) => unit(formatQuantity('pressure', system, pa), system.pressure.symbol)
  const msUnit = (s: number) => unit(formatNumber(s * 1e3, 3), 'ms')
  const peakTitle = peakFacts(ok, system, t)
  const mipTitle = t('0.1 times the bullet mass in g times the muzzle velocity in m/s ({source}).', {
    source: 'DSB Sportordnung 2.21.1',
  })
  const leadTitle = t('From the 10 % pressure time ({time} after ignition) to muzzle exit.', {
    time: msText(r.tenPercentPressureTime),
  })
  const fillTitle = t(
    "Load ratio: the charge's bulk volume over the free volume behind the bullet; above 100 % the charge is compressed.",
  )
  // the chart's key of that quantity before the label (workbench-results.css)
  const key = (q: 'pressure' | 'velocity' | 'energy') => <span className="series-key" data-q={q} aria-hidden="true" />
  const limits = ofMax?.limit.pressure && <PeakLimits ok={ok} system={system} printed={printed} ofMax={ofMax} />
  const big = (value: string, unit: string) => (
    <>
      <span className="readout-value">{value}</span> <span className="readout-unit">{unit}</span>
    </>
  )
  return (
    <>
      <dl className="readouts readout-keys" data-stale={stale || undefined}>
        <div title={peakTitle} className="readout-wide">
          <Card padding={2} variant="muted">
            <div className="astryx-readout-card">
              <dt>
                {key('pressure')}
                {t('Peak pressure')}
              </dt>
              <dd className="readout-big">
                {big(formatQuantity('pressure', system, range.nominalPressure), system.pressure.symbol)}
              </dd>
              <dd className="readout-note">
                {printed
                  ? printedRange(toleranceRange, system, t)
                  : t('range {low} to {high} {unit}', {
                      low: formatQuantity('pressure', system, toleranceRange.low),
                      high: formatQuantity('pressure', system, toleranceRange.high),
                      unit: system.pressure.symbol,
                    })}
              </dd>
              <dd className="readout-share">
                {ofMax ? limits : <span className="readout-phrase">{t('no comparable limit')}</span>}
              </dd>
              {ofMax && (
                <dd className="readout-bar-astryx" data-level={meterLevel(ofMax.percent)} aria-hidden="true">
                  <ProgressBar
                    label={t('Percent of maximum')}
                    isLabelHidden
                    value={Math.min(100, ofMax.percent)}
                    max={100}
                    variant={meterVariant(ofMax.percent)}
                  />
                </dd>
              )}
              {readoutFact(peakTitle)}
            </div>
          </Card>
        </div>
        <div>
          <Card padding={2} variant="muted">
            <div className="astryx-readout-card">
              <dt>
                {key('velocity')}
                {t('Muzzle velocity')}
              </dt>
              <dd className="readout-big">
                {big(formatQuantity('velocity', system, r.muzzleVelocity), system.velocity.symbol)}
              </dd>
            </div>
          </Card>
        </div>
        <div>
          <Card padding={2} variant="muted">
            <div className="astryx-readout-card">
              <dt>
                {key('energy')}
                {t('Muzzle energy')}
              </dt>
              <dd className="readout-big">
                {big(formatQuantity('energy', system, r.muzzleEnergy), system.energy.symbol)}
              </dd>
            </div>
          </Card>
        </div>
        {!printed && <RunChange ok={ok} system={system} allOpen={allOpen} expert={expert} />}
      </dl>
      {(printed || allOpen) && (
        <dl className="readouts readout-list" data-stale={stale || undefined}>
          <div>
            <dt>{t('Muzzle pressure')}</dt>
            <dd>{p(r.muzzleBreechPressure)}</dd>
          </div>
          <div title={t('From shot start to muzzle exit.')}>
            <dt>{t('Barrel time')}</dt>
            <dd>{msUnit(r.barrelTime)}</dd>
            {readoutFact(t('From shot start to muzzle exit.'))}
          </div>
          <div title={leadTitle}>
            <dt>{t('Bullet lead time')}</dt>
            <dd className={lead === undefined ? readoutPhrase : undefined}>
              {lead === undefined ? t('not available') : msUnit(lead)}
            </dd>
            {readoutFact(leadTitle)}
          </div>
          <BurnoutItem ok={ok} system={system} />
          <div title={fillTitle}>
            <dt>{t('Case fill')}</dt>
            {/* without a value the reason in print; on screen it is a result note */}
            <dd className={ratio === undefined ? readoutPhrase : undefined}>
              {ratio === undefined && !printed
                ? t('not available')
                : loadRatioText(ok, ratio, t).padStart(ratio === undefined ? 0 : 5, figureSpace)}
            </dd>
            {ratio !== undefined && ratio > 1 && (
              <dd className="readout-note readout-beside">
                <Badge variant="warning" label={t('compressed')} />
              </dd>
            )}
            {readoutFact(fillTitle)}
          </div>
          <div>
            <dt>{t('Efficiency')}</dt>
            <dd>{unit(formatNumber(r.efficiency * 100, 1), '%')}</dd>
          </div>
          <RecoilItem ok={ok} system={system} />
          <SpinItem ok={ok} />
          <div>
            <dt>{t('Power factor (IPSC)')}</dt>
            <dd>{formatNumber(ipscPowerFactor(ok.load.bullet.mass, r.muzzleVelocity), 0)}</dd>
          </div>
          <div title={mipTitle}>
            <dt>{t('MIP factor')}</dt>
            <dd>{formatNumber(minimumImpulse(ok.load.bullet.mass, r.muzzleVelocity), 1)}</dd>
            {readoutFact(mipTitle)}
          </div>
        </dl>
      )}
    </>
  )
}

const limitColumns = [
  msg('Standard'),
  msg('Symbol'),
  msg('Method'),
  msg('Value'),
  msg('Compared'),
  msg('Upper end above'),
  msg('Nominal above'),
]

/** Why a limit was not compared: a known reason in words, else the API's own text. */
function notComparedReason(reason: string | undefined, t: Translator['t'], i18n: I18n) {
  if (!reason) return t('not compared')
  const known = reasonText[reason]
  return known ? t(known) : translateMessage(reason, i18n)
}

/** On a bar from 0 with its nominal and the compared limit (`pressureLimit`, as the chart's limit line); nothing without that limit. */
function LimitRange({ body, system }: { body: InteriorResponse; system: UnitSystem }) {
  const { t } = useTranslation()
  const limit = pressureLimit(body.limits)
  if (limit?.pressure === undefined) return null
  const { lowPressure: low, highPressure: high, nominalPressure: nominal } = body.pressureRange
  const end = niceTicks(0, Math.max(high, limit.pressure) * 1.05).at(-1) ?? limit.pressure
  const at = (pa: number) => `${(Math.min(pa, end) / end) * 100}%`
  const text = (pa: number) => formatQuantity('pressure', system, pa)
  const unit = system.pressure.symbol
  // the nominal's and the limit's labels on the far sides of their lines, so they never meet
  const below = nominal < limit.pressure
  const name = limitWithValue(limit, `${text(limit.pressure)} ${unit}`, t)
  return (
    <div
      className="limit-range"
      role="img"
      aria-label={t('Range {low} to {high} {unit}, nominal {nominal} {unit}, {name}', {
        low: text(low),
        high: text(high),
        nominal: text(nominal),
        unit,
        name,
      })}
    >
      <span className="limit-range-band" style={{ left: at(low), width: `calc(${at(high)} - ${at(low)})` }} />
      <span className="limit-range-nominal" style={{ left: at(nominal) }} />
      <span className="limit-range-limit" style={{ left: at(limit.pressure) }} />
      <span className="limit-range-text" data-end style={{ left: at(low) }}>
        {text(low)}
      </span>
      <span className="limit-range-text" style={{ left: at(high) }}>
        {text(high)}
      </span>
      <span className="limit-range-text" data-below data-end={below || undefined} style={{ left: at(nominal) }}>
        {t('nominal {value}', { value: text(nominal) })}
      </span>
      <span
        className="limit-range-text limit-range-name"
        data-below
        data-end={!below || undefined}
        style={{ left: at(limit.pressure) }}
      >
        {name}
      </span>
    </div>
  )
}

/** With `system` the range bar between them (the popover); on screen the line links the cartridge record's sources, on paper it names the record. */
export function LimitsView({
  body,
  system,
  printed = false,
}: {
  body: InteriorResponse
  system?: UnitSystem | undefined
  /** In the print report: the record's name in place of the link. */
  printed?: boolean
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const resolved = body.resolved?.cartridge
  if (!body.limits || body.limits.length === 0)
    return (
      <p className="prompt empty-state">{t('No pressure limit: choose a cartridge to compare with its limits.')}</p>
    )
  const heads = limitColumns.map((c) => t(c))
  return (
    <div className="result-group">
      <WorkbenchTable
        label={t('Pressure limits')}
        className="limits"
        caption={t('Pressure limits of the cartridge')}
        columns={heads}
      >
        {body.limits.map((l, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- two limits can share symbol, variant and method
          <TableRow key={i}>
            <TableCell data-label={heads[0]} role="cell">
              {l.typed ? t('typed') : <StandardBadge label="CIP" />}
            </TableCell>
            <TableCell data-label={heads[1]} role="cell">
              {l.symbol}
              {l.variant && ` (${l.variant})`}
            </TableCell>
            <TableCell data-label={heads[2]} role="cell">
              {l.typed ? '' : (l.method ?? t('not stated in the record'))}
            </TableCell>
            <TableCell data-label={heads[3]} className="num" role="cell">
              {limitValue(l)}
            </TableCell>
            <TableCell data-label={heads[4]} role="cell">
              {l.compared ? t('yes') : t('no: {reason}', { reason: notComparedReason(l.reason, t, i18n) })}
            </TableCell>
            <TableCell data-label={heads[5]} role="cell">
              {yesNo(l.exceeded, t)}
            </TableCell>
            <TableCell data-label={heads[6]} role="cell">
              {yesNo(l.nominalExceeded, t)}
            </TableCell>
          </TableRow>
        ))}
      </WorkbenchTable>
      {system && <LimitRange body={body} system={system} />}
      {resolved &&
        !body.limits.every((l) => l.typed) &&
        (printed ? (
          <p className="limit-sources">
            {t('Pressure limits: C.I.P. TDCC, cartridge record {name}', { name: resolved.name })}
          </p>
        ) : (
          <p className="limit-sources">
            {t('Source: C.I.P. TDCC')} <RecordSourcesLink kind="cartridges" id={resolved.id} />
          </p>
        ))}
    </div>
  )
}

/** The dynamic vivacity curve of the chosen powder, as on its page without the table; memoized. */
export const BurnRate = memo(function BurnRate({
  p,
  powderId,
  marks,
  height,
}: {
  p: FittedPowder | UnfittedPowder
  powderId?: string | undefined
  marks?: { z: number; label: string }[] | undefined
  /** The chart's height, px. */
  height: number
}) {
  // memoized: the numbers of its text and chart are written in the language shown
  const { t } = useTranslation()
  const { i18n } = useLingui()
  return (
    <div className="burn-rate">
      {isFitted(p) ? (
        <LazyVivacityChart
          series={[{ powder: p, slot: 0 }]}
          title={t('Dynamic vivacity of {label}, model output', { label: p.label })}
          description={describeCurve(p, i18n)}
          height={height}
          marks={marks}
        />
      ) : (
        <p>{p.reason}</p>
      )}
      {!powderId && <p>{t('From the typed model parameters, no interval.')}</p>}
    </div>
  )
})

export const flagView = (text: string, title = text) => (
  <span className="flag" title={title}>
    <Badge
      variant="warning"
      icon={<NavIcon name="safety" size={12} />}
      label={<span className="flag-word">{text}</span>}
    />
  </span>
)

const ladderNames: Record<RunnableLadderKind, Message> = {
  charge: msg('Charge ladder'),
  seating: msg('Seating ladder'),
  temperature: msg('Temperature ladder'),
}

/** What the run's ladder varies, for its legend and table name. */
export const ladderName = (ok: Extract<Outcome, { kind: 'ok' }> | undefined, t: Translator['t']) =>
  t(ladderNames[ok?.ladder.kind ?? 'charge'])

/** The charge ladder strip of the shown run: a step selector, or the one step as text. */
export function LadderStrip({
  ok,
  steps,
  stale,
  system,
  chargeText,
  value,
  select,
}: {
  ok: Extract<Outcome, { kind: 'ok' }> | undefined
  steps: ShownStep[]
  stale: boolean
  system: UnitSystem
  /** The charge of the shown result, else of the field. */
  chargeText: string
  /** What a step varies: its charge, or its seating length. */
  value: (s: ShownStep) => string
  /** Shows ladder step `i`. */
  select: (i: number) => void
}) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  // the selected step in view in a strip that scrolls sideways
  const cells = useRef<HTMLDivElement>(null)
  const [selectedStep, runId] = [ok?.selected, ok?.id]
  useEffect(() => {
    if (selectedStep === undefined) return
    // the strip's own scroll only: scrollIntoView would move the page as well
    const strip = cells.current
    const cell = strip?.querySelector('.ladder-cell[data-selected]')
    if (!cell || !strip) return
    const [c, r] = [cell.getBoundingClientRect(), strip.getBoundingClientRect()]
    strip.scrollLeft += c.left - r.left - (r.width - c.width) / 2
  }, [selectedStep, runId])
  const validIndexes = steps.flatMap((s) => (s.body ? [s.n - 1] : []))
  const currentPos = ok ? validIndexes.indexOf(ok.selected) : -1
  const prevIndex = validIndexes[currentPos - 1]
  const nextIndex = currentPos >= 0 ? validIndexes[currentPos + 1] : undefined
  return (
    <fieldset className="ladder-strip" data-stale={stale || undefined}>
      {/* one step is no ladder: its legend names the charge alone, for screen readers */}
      <legend className={steps.length > 1 ? 'ladder-legend' : 'visually-hidden'}>
        {steps.length > 1 ? ladderName(ok, t) : t('Charge')}
      </legend>
      {ok && steps.length > 1 ? (
        <div className="ladder-strip-row">
          <span className="ladder-step-nav">
            <Button
              variant="secondary"
              size="sm"
              isIconOnly
              label={t('Previous step')}
              isDisabled={prevIndex === undefined}
              icon={<ChevronLeft size={16} aria-hidden="true" />}
              onClick={() => prevIndex !== undefined && select(prevIndex)}
            />
          </span>
          {/* native radios: arrow keys move and select; Home and End are added */}
          <div
            ref={cells}
            role="radiogroup"
            aria-label={t('Ladder steps')}
            tabIndex={-1}
            className="ladder-cells"
            onKeyDown={(e) => {
              if (e.key !== 'Home' && e.key !== 'End') return
              e.preventDefault()
              const valid = steps.filter((s) => s.body)
              const target = e.key === 'Home' ? valid[0] : valid[valid.length - 1]
              if (!target) return
              const to = target.n - 1
              select(to)
              e.currentTarget.querySelectorAll('input')[to]?.focus()
            }}
          >
            {steps.map((s) => (
              <label key={s.n} className="ladder-cell" data-selected={s.n - 1 === ok.selected || undefined}>
                <input
                  type="radio"
                  name="ladder-step"
                  className="visually-hidden"
                  checked={s.n - 1 === ok.selected}
                  disabled={!s.body}
                  onChange={() => select(s.n - 1)}
                />
                {/* a selector: the readouts and the Ladder table give each step's values; the cell shows what the step varies, its step number is for screen readers and the main charge's tooltip */}
                <span className="visually-hidden">
                  {s.main
                    ? t('Step {label}, as entered:', { label: s.label })
                    : t('Step {label}:', { label: s.label })}{' '}
                </span>
                <strong title={s.main ? t('As entered') : undefined}>{value(s)}</strong>{' '}
                {s.body && (
                  <span className="cell-meta">
                    {withUnit('pressure', system, s.body.pressureRange.nominalPressure)}
                    {s.d?.ofMax ? ` (${formatNumber(s.d.ofMax.percent, 0)} %)` : ''}
                    {' · '}
                    {withUnit('velocity', system, s.body.result.muzzleVelocity)}
                  </span>
                )}{' '}
                {s.flag && flagView(s.flag)}
                {s.error &&
                  flagView(
                    t('model: {reason}', {
                      reason: s.error.reason ? translateMessage(s.error.reason, i18n) : t('invalid'),
                    }),
                  )}
              </label>
            ))}
          </div>
          <span className="ladder-step-nav">
            <Button
              variant="secondary"
              size="sm"
              isIconOnly
              label={t('Next step')}
              isDisabled={nextIndex === undefined}
              icon={<ChevronRight size={16} aria-hidden="true" />}
              onClick={() => nextIndex !== undefined && select(nextIndex)}
            />
          </span>
        </div>
      ) : (
        // one step as text: its values are the readouts above, its warnings the notes line
        <span className="ladder-step">
          {ok ? t('Charge: {charge}', { charge: chargeText }) : t('Charge: {charge}, not run', { charge: chargeText })}
        </span>
      )}
    </fieldset>
  )
}

type LadderLot = { fraction: number; steps: Record<Lot, ShownStep[]> }

/** The leading columns of the ladder table: what a step varies, with a seating ladder the case volume. */
export function ladderLead(ok: Extract<Outcome, { kind: 'ok' }> | undefined, t: Translator['t']) {
  if (ok?.ladder.kind === 'seating')
    return [seatingLengthName[ok.ladder.seatingBy ?? 'overallLength'], t('Usable case volume')]
  return ok?.ladder.kind === 'temperature' ? [t('Powder temperature')] : [t('Charge')]
}

/** The cells of a computed ladder step from its peak pressure on. */
function LadderResultCells({
  step,
  system,
  velocity,
  ratioShown,
  lot,
}: {
  step: {
    body: InteriorResponse
    d: NonNullable<ShownStep['d']>
    at: Extract<Outcome, { kind: 'ok' }>
  }
  system: UnitSystem
  velocity: (r: InteriorResponse['result']) => string
  ratioShown: boolean
  lot: LadderLot | undefined
}) {
  const { t } = useTranslation()
  const { body, d, at } = step
  return (
    <>
      <TableCell data-label={t('Peak pressure')} className="num">
        {formatQuantity('pressure', system, body.pressureRange.nominalPressure)} {system.pressure.symbol}
      </TableCell>
      <TableCell data-label={t('Percent of maximum')} className="num">
        {d.ofMax ? `${formatNumber(d.ofMax.percent, 0)} %` : t('no limit')}
      </TableCell>
      <TableCell data-label={t('Muzzle velocity')} className="num">
        {velocity(body.result)}
      </TableCell>
      <TableCell data-label={t('Muzzle energy')} className="num">
        {formatQuantity('energy', system, body.result.muzzleEnergy)} {system.energy.symbol}
      </TableCell>
      {ratioShown && <TableCell data-label={t('Case fill')}>{loadRatioText(at, d.ratio, t)}</TableCell>}
      {lot && (
        <TableCell data-label={t('Barrel time')} className="num">
          {msText(body.result.barrelTime)}
        </TableCell>
      )}
      <TableCell data-label={t('Burnt at the muzzle')} className="num">
        {formatNumber(body.result.muzzleBurntFraction * 100, 0)} %
      </TableCell>
    </>
  )
}

type LadderRowProps = {
  s: ShownStep
  which?: Lot | undefined
  ok: Extract<Outcome, { kind: 'ok' }> | undefined
  system: UnitSystem
  value: (s: ShownStep) => string
  velocity: (r: InteriorResponse['result']) => string
  lead: string[]
  lot: LadderLot | undefined
  ratioShown: boolean
  /** The columns the result's cells span when the step has none. */
  resultSpan: number
}

/** One row of the ladder table: a step, or a lot row of it. */
function LadderRow({ s, which, ok, system, value, velocity, lead, lot, ratioShown, resultSpan }: LadderRowProps) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const current = !which && ok && s.n - 1 === ok.selected
  return (
    <TableRow aria-current={current ? 'true' : undefined} data-lot={which}>
      <TableCell data-label={t('Step')}>
        {s.main && !which ? t('{label}, as entered', { label: s.label }) : s.label}
      </TableCell>
      <TableCell data-label={lead[0]} className="num">
        {value(s)}
      </TableCell>
      {s.seating && (
        <TableCell data-label={lead[1]} className="num">
          {formatQuantity('capacity', system, s.seating.volume)} {system.capacity.symbol}
        </TableCell>
      )}
      {lot && (
        <TableCell data-label={t('Burn rate')} className="num">
          {burnRateLabel(which, lot.fraction, t)}
        </TableCell>
      )}
      <TableCell data-label={t('Flags')}>
        {s.flag || s.error ? flagView(s.flag ?? t('model error')) : t('none')}
      </TableCell>
      {s.body && s.d && s.at ? (
        <LadderResultCells
          step={{ body: s.body, d: s.d, at: s.at }}
          system={system}
          velocity={velocity}
          ratioShown={ratioShown}
          lot={lot}
        />
      ) : (
        <TableCell data-label={t('Result')} colSpan={resultSpan}>
          {t('Not computed: {reason}', {
            reason: s.error ? translateMessage(s.error.message, i18n) : '',
          })}
        </TableCell>
      )}
    </TableRow>
  )
}

/** The headings of the ladder table: the lot rows add the burn rate and the barrel time. */
function ladderHeads(lead: string[], lot: LadderLot | undefined, ratioShown: boolean, t: Translator['t']) {
  return [
    t('Step'),
    ...lead,
    ...(lot ? [t('Burn rate')] : []),
    t('Flags'),
    t('Peak pressure'),
    t('Percent of maximum'),
    t('Muzzle velocity'),
    t('Muzzle energy'),
    ...(ratioShown ? [t('Case fill')] : []),
    ...(lot ? [t('Barrel time')] : []),
    t('Burnt at the muzzle'),
  ]
}

/** The steps of the shown run as a table, one row per charge, with the lot rows under each charge when there are any. */
export function LadderTable({
  ok,
  steps,
  system,
  value,
  velocity,
  lot,
}: {
  ok: Extract<Outcome, { kind: 'ok' }> | undefined
  steps: ShownStep[]
  system: UnitSystem
  /** What a step varies: its charge, its seating length or its powder temperature. */
  value: (s: ShownStep) => string
  velocity: (r: InteriorResponse['result']) => string
  /** The rows at a burn rate above and below, in step order, and the change they were run at. */
  lot?: LadderLot | undefined
}) {
  const { t } = useTranslation()
  // without a load ratio on any step the column would repeat the load ratio readout's phrase
  const ratioShown = steps.some((st) => st.d?.ratio !== undefined)
  // a seating ladder names its length (COAL or CBTO) and shows the case volume behind the bullet
  const seating = ok?.ladder.kind === 'seating'
  const lead = ladderLead(ok, t)
  const columns = ladderHeads(lead, lot, ratioShown, t)
  // the cells before the result's: the step, what it varies, the seating volume, the burn rate and the flags
  const before = 3 + (seating ? 1 : 0) + (lot ? 1 : 0)
  const row = (s: ShownStep, which?: Lot) => (
    <LadderRow
      key={`${s.n}${which ?? ''}`}
      s={s}
      which={which}
      ok={ok}
      system={system}
      value={value}
      velocity={velocity}
      lead={lead}
      lot={lot}
      ratioShown={ratioShown}
      resultSpan={columns.length - before}
    />
  )
  const title = t('{ladder} steps', { ladder: ladderName(ok, t) })
  return (
    <WorkbenchTable label={title} className="limits ladder-table" caption={title} columns={columns}>
      {steps.flatMap((s, i) => [
        ...(lot?.steps.low[i] ? [row(lot.steps.low[i], 'low')] : []),
        row(s),
        ...(lot?.steps.high[i] ? [row(lot.steps.high[i], 'high')] : []),
      ])}
    </WorkbenchTable>
  )
}
