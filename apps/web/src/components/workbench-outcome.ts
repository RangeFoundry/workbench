import type { I18n } from '@lingui/core'
import { castHarderThanPeak, cylinderGapLeakage, loadRatio } from '@rangefoundry/ballistics'
import { fromSi } from '@rangefoundry/schema'
import { linguiOf } from '../i18n/lingui.ts'
import { formatNumber } from '../i18n/number.ts'
import { msg, type Translator } from '../i18n/translate.ts'
import type { ErrorBody, InteriorLadderResponse, InteriorResponse } from '../lib/api-types.ts'
import { classWords, type RunConfidence, runInputWords } from '../lib/confidence.ts'
import type { InteriorBody } from '../lib/interior-input.ts'
import { rampAtJump } from '../lib/interior-request.ts'
import { limitShare } from '../lib/limit-text.ts'
import { nth } from '../lib/nth.ts'
import { rawWording } from '../lib/record-values.ts'
import { type Gap, gapWords } from '../lib/resistance-gaps.ts'
import type {
  CylinderGap,
  LadderDirection,
  RunnableLadderKind,
  SeatingLengthKind,
  SeatingStep,
} from '../lib/seating-ladder.ts'
import { formatQuantity, type UnitSystem, withUnit } from '../lib/units.ts'
import type { CapacityRule } from '../lib/volume-tolerance.ts'
import { type WarningField, warningField } from '../lib/warning-field.ts'
import { sayLingui } from '../lib/wording.ts'
import {
  bandLine,
  bulletLeadTime,
  mainStep,
  percentOfPressureLimit,
  type ShownWarning,
  shownWarnings,
  solidFillWarning,
  stepLabel,
} from '../lib/workbench.ts'
import type { Seated } from './seating-preview.tsx'

/** Interior fields that follow the seated bullet. */
export const previewKeys = ['volume', 'travel'] as const
export type PreviewKey = (typeof previewKeys)[number]
export const isPreviewKey = (key: string): key is PreviewKey => (previewKeys as readonly string[]).includes(key)

/** A ladder step of a run: its answer, or the error of a result the model reports as invalid. */
export type Step = {
  charge: number
  body?: InteriorResponse
  error?: { message: string; reason?: string | undefined }
  /** A seating ladder's step: the length the bullet is seated by and what follows from it. */
  seating?: SeatingStep
  /** A temperature ladder's step: the propellant temperature, K. */
  temperature?: number
  /** A seating ladder's step: its volume tolerance (`tolerances.volumeFraction`), none for the default. */
  volumeFraction?: number | undefined
}

/** Its charge, with a seating ladder its volume and travel, with a temperature ladder its propellant temperature. */
export const stepLoad = (load: InteriorBody['load'], s: Step): InteriorBody['load'] => ({
  ...load,
  charge: s.charge,
  ...(s.temperature !== undefined && { propellantTemperature: s.temperature }),
  ...(s.seating && {
    chamber: { ...load.chamber, volume: s.seating.volume },
    barrel: { ...load.barrel, length: s.seating.travel },
    ...(load.resistance && { resistance: rampAtJump(load.resistance, s.seating.jump) }),
    ...(s.seating.cylinderGap && {
      leakage: cylinderGapLeakage({
        boreDiameter: load.chamber.boreDiameter,
        ...s.seating.cylinderGap,
        travel: s.seating.travel,
      }),
    }),
  }),
})

/** The run's request at step `s`: its load, and a seating ladder step's own volume tolerance. */
export const stepBody = (body: InteriorBody, s: Step): InteriorBody => ({
  ...body,
  load: stepLoad(body.load, s),
  ...(s.seating && {
    tolerances: s.volumeFraction === undefined ? undefined : { volumeFraction: s.volumeFraction },
  }),
})

export type Outcome =
  | {
      kind: 'ok'
      /** The answer of the selected step. */
      body: InteriorResponse
      load: InteriorBody['load']
      at: string
      /** Run number: a new result starts the chart's playback afresh. */
      id: number
      /** Brought back with its load's tab, not run in this view. */
      restored?: true | undefined
      /** Bulk density of the powder record at the run, kg/m³. */
      bulkDensity: number | undefined
      /** A powder record was chosen at the run. */
      powderChosen: boolean
      /** The powder has no temperature coefficient: `reference` is the temperature of its record's fit, K. */
      noCoefficient?: { reference: number } | undefined
      /** The record's bore-resistance law the run could not apply, with what was missing. */
      resistanceMissing?: { powder: string; missing: Gap[] } | undefined
      /** The rule of the range's volume tolerance from the capacity's source; none: the API's default. */
      volumeRule?: CapacityRule | undefined
      /** The seated jump the run's engraving ramp started at, m; none without a seating. */
      jump?: number | undefined
      /** Brinell hardness of the bullet record when it is cast with a plain base (`plainBaseCastHardness`). */
      castHardness?: number | undefined
      /** Rounds fired through the chosen firearm's barrel, its record's `roundCount`. */
      roundCount?: number | undefined
      /** No temperature coefficient, so the run took the default of its grain form; `coldPeak`: the peak breech pressure over the cold sensitivity interval, Pa, below the reference. */
      sensitivityDefault?:
        | {
            form: string
            /** The cold sensitivity interval of the default, 1/K. */
            coldInterval: readonly [number, number]
            coldPeak?: [number, number] | undefined
          }
        | undefined
      /** The user bullet design whose mass the run used. */
      design?: string | undefined
      /** The user cartridge design whose values the run's fields took. */
      cartridgeDesign?: string | undefined
      /** The run's chamber volume is a measured case capacity (`volumeMeasured`), not an estimate. */
      volumeMeasured: boolean
      /** The lowest confidence class among the values that drive the peak pressure, with the value it comes from. */
      confidence?: RunConfidence | undefined
      /** The user powder design whose model parameters the run's fields took. */
      powderDesign?: string | undefined
      /** The chosen cartridge's name when the powder record lists other cartridges only. */
      unlisted?: string | undefined
      /** Id of the cartridge record the run compared its limits with. */
      cartridge?: string | undefined
      /** Cartridge, bullet and powder of the run, as their records name them. */
      identity: {
        cartridge?: string | undefined
        bullet?: string | undefined
        powder?: string | undefined
      }
      /** Inputs the prints show that the load does not carry, at the run: the seating and the firearm. */
      printed: {
        seated: Seated
        firearm?: string | undefined
        /** Gun weight at the run, kg; the free recoil readout needs it. */
        firearmMass?: number | undefined
        /** Gas velocity over muzzle velocity of the run's cartridge class (`apps/docs/docs/models/free-recoil.md`). */
        gasFactor: number
        /** Why a cartridge with a record id got the rifle factor without a CIP table. */
        gasFactorNote?: string | undefined
        /** Volume or travel held the seated bullet's value. */
        fromSeating: PreviewKey[]
        /** The run's fields the user did not type: each one's value, SI, and where it comes from. */
        untyped: UntypedRow[]
        /** The run leaks through a revolver's cylinder gap wherever the bullet base has crossed it: no typed leak area replaces it. */
        gapLeak?: boolean
      }
      /** The run returned a warning the one before did not: the warnings block is an alert. */
      announce: boolean
      /** Every step of the run in ladder order; one without a ladder. */
      steps: Step[]
      /** The step `body` and `load.charge` show. */
      selected: number
      /** The ladder's direction, which places the main charge among the steps. */
      direction: LadderDirection
      /** What the ladder varies; a seating ladder seats the bullet by `seatingBy`. */
      ladder: { kind: RunnableLadderKind; seatingBy?: SeatingLengthKind | undefined }
    }
  | {
      kind: 'error'
      status: number
      body: ErrorBody | undefined
      retryAfter: string | null
      /** The run failed while the browser reported no network. */
      offline?: boolean
    }

/** A run field the user did not type, with its value, SI, and the words that say where it comes from. */
export type UntypedRow = { key: string; si: number; source: string }

/** The note of a run whose chamber volume is not a measured capacity: what is estimated and what to enter. */
const volumeNote = {
  title: msg('Chamber volume not measured'),
  text: msg(
    'Peak pressure and muzzle velocity follow the volume, here from a record or a typed value. To use a measured case capacity, enter it in the Cartridge card and empty the volume field.',
  ),
}

/** The note as one sentence pair for the prints, none when the run's volume is measured. */
export const volumeNoteText = (ok: { volumeMeasured: boolean } | undefined, t: Translator['t']) =>
  ok && !ok.volumeMeasured ? `${t(volumeNote.title)}: ${t(volumeNote.text)}` : undefined

export const notReached = msg('A data file did not load or the computation failed. Check the connection and retry.')
export const needsNetwork = msg(
  'Simulations run in this browser. Offline use requires the needed records to be cached.',
)

/** The cylinder run the shown step's travel includes, m: a seating step's own, since its COAL can set the cylinder face. */
export function cylinderRunOf(ok: Extract<Outcome, { kind: 'ok' }>) {
  const step = ok.steps[ok.selected]?.seating
  return (step ? step.cylinderRun : ok.printed.seated.cylinder?.run) ?? 0
}

/** The cylinder gap the shown step leaks through, m: a seating step's own; none with a typed leak area. */
export function gapLeakOf(ok: Extract<Outcome, { kind: 'ok' }>): CylinderGap | undefined {
  if (!ok.printed.gapLeak) return
  const step = ok.steps[ok.selected]?.seating
  return step ? step.cylinderGap : ok.printed.seated.cylinder
}

/** A seating ladder's step seats the bullet at its own depth, so its base is the barrel plus its cylinder run less the step's travel (mm), as the Barrel length study reads it. */
export function stripFigureOf(ok: Extract<Outcome, { kind: 'ok' }>) {
  const { figure, barrel } = ok.printed.seated
  const travel = ok.load.barrel.length
  if (ok.ladder.kind !== 'seating' || !figure || barrel === undefined || travel === undefined) return figure
  return { ...figure, base: fromSi('length', barrel + cylinderRunOf(ok) - travel) }
}

/** A seating or temperature ladder varies one thing at one charge, so the longer barrel run, the measured strings and the groups read the shown step alone. */
export const singleCharge = (ok: Extract<Outcome, { kind: 'ok' }> | undefined) =>
  ok !== undefined && ok.ladder.kind !== 'charge'

/** What a result's derived values and flag read; the Powders tab builds it per powder. */
type Shown = Pick<
  Extract<Outcome, { kind: 'ok' }>,
  'body' | 'load' | 'bulkDensity' | 'resistanceMissing' | 'castHardness'
>

/** A result's derived values. */
export function derived(ok: Shown, t: Translator['t']) {
  const r = ok.body.result
  const { charge, chamber, propellant } = ok.load
  const ratio = loadRatio(charge, ok.bulkDensity, chamber.volume)
  const fill = solidFillWarning(charge, propellant.density, ok.bulkDensity, chamber.volume, t)
  /** The warnings the page adds to the API's, each with its one sentence. */
  const own: ShownWarning[] = [
    ...(ok.resistanceMissing
      ? [
          {
            text: t(
              'Simulation: the parameters of {name} were fitted with a bore-resistance law this run cannot apply (missing: {missing}); the results are biased.',
              {
                name: ok.resistanceMissing.powder,
                missing: ok.resistanceMissing.missing.map((m) => t(gapWords[m])).join(', '),
              },
            ),
            line: t('The bore resistance of {name} is not applied.', {
              name: ok.resistanceMissing.powder,
            }),
            code: ok.resistanceMissing.missing.includes('bulletLength')
              ? 'bulletLengthMissing'
              : 'resistanceNotApplied',
          },
        ]
      : []),
    ...(fill ? [fill] : []),
    ...(ok.castHardness !== undefined && castHarderThanPeak(ok.castHardness, r.peakBreechPressure)
      ? [
          {
            text: t(
              'A plain-base cast bullet harder than the peak pressure can upset (rule of thumb): gas may leak past its base. The model has no such leak.',
            ),
            line: t('Gas may leak past the base of the cast bullet.'),
            code: 'castLeak',
          },
        ]
      : []),
  ]
  return {
    ofMax: percentOfPressureLimit(r.peakBreechPressure, ok.body.limits),
    lead: bulletLeadTime(r),
    ratio,
    fill,
    own,
    warnings: [...ok.body.warnings.map((w) => w.message), ...own.map((w) => w.text)],
  }
}

/** The warnings of a result as one text, the unlisted cartridge's and the low confidence among them; empty without any. */
export const warningsText = (ok: Extract<Outcome, { kind: 'ok' }>, t: Translator['t'], i18n: I18n = linguiOf('en')) =>
  [
    ...derived(ok, t).warnings,
    ...(ok.unlisted ? [ok.unlisted] : []),
    ...lowConfidenceWarning(ok, t, i18n).map((w) => w.text),
  ].join('\n')

/** The warnings of the shown step as the page shows them: in its pressure unit, each with its one sentence. */
export function warningLines(ok: Extract<Outcome, { kind: 'ok' }>, system: UnitSystem, t: Translator['t'], i18n: I18n) {
  return [...shownWarnings(ok.body, system, t, i18n), ...derived(ok, t).own, ...lowConfidenceWarning(ok, t, i18n)]
}

/** The cartridge's name when the powder record lists the cartridges its manufacturer names and this one is not among them; a powder without a list says nothing. */
export const unlistedCartridge = (
  powder: { listedCartridges?: string[] | undefined } | undefined,
  cartridge: { id: string; name: string } | undefined,
) =>
  cartridge && powder?.listedCartridges && !powder.listedCartridges.includes(cartridge.id) ? cartridge.name : undefined

/** The kinds of a result note in their order: limits and model flags, what is missing, how a value is meant. */
export const noteKinds = ['warning', 'message', 'note'] as const
export type NoteKind = (typeof noteKinds)[number]

/** One entry of the result's notes: its sentence, the full reason with what clears it where the sentence is short, and the input it concerns. */
export type ResultNote = {
  kind: NoteKind
  line: string
  text?: string | undefined
  field?: WarningField | undefined
}

/** The note of a run with a seated jump and no engraving ramp to start at it. */
const noRampNote = msg('The seated jump has no effect without an engraving ramp.')

/** The note of a run with a seated jump and no engraving ramp, or none. */
const noRampNotes = (ok: Extract<Outcome, { kind: 'ok' }>, t: Translator['t']): ResultNote[] =>
  ok.jump !== undefined && !ok.load.resistance?.engraving ? [{ kind: 'note', line: t(noRampNote) }] : []

/** What clears a missing case fill, by the reason `loadRatioText` gives. */
const fillActions = {
  powder: msg('Choose a powder record in the Powder card.'),
  density: msg('The powder record gives no bulk density: choose one that does.'),
  volume: msg('Enter the usable case volume in the Cartridge card.'),
}

/** The temperature below which two propellant temperatures count as one, K. */
const sameTemperature = 0.01

/** The message of a powder without a temperature coefficient run at another temperature than its fit's. */
function temperatureMessage(
  ok: Extract<Outcome, { kind: 'ok' }>,
  system: UnitSystem,
  t: Translator['t'],
): ResultNote[] {
  const reference = ok.noCoefficient?.reference
  const at = ok.load.propellantTemperature
  if (reference === undefined || !(Math.abs(at - reference) > sameTemperature)) return []
  return [
    {
      kind: 'message',
      line: t('No temperature coefficient'),
      text: t(
        'The run ignores the powder temperature {temperature}: the burn rate is that at {reference}, the temperature of its fit.',
        {
          temperature: withUnit('temperature', system, at),
          reference: withUnit('temperature', system, reference),
        },
      ),
    },
  ]
}

/** The run's lowest class when low, naming the value and its source: a warning, so the printed sheet carries it too. */
function lowConfidenceWarning(ok: Extract<Outcome, { kind: 'ok' }>, t: Translator['t'], i18n: I18n): ShownWarning[] {
  if (ok.confidence?.confidence.class !== 'low') return []
  const { input, confidence } = ok.confidence
  const line = t('Low confidence: {value}.', { value: sayLingui(i18n, runInputWords[input]) })
  return [
    {
      code: 'lowConfidence',
      line,
      // the printed sheet shows the text alone, so it opens with the line
      text: [
        line,
        t('The peak pressure can be far off.'),
        ...confidence.notes.map((n) => sayLingui(i18n, n)),
        t("Measure the value or check it against the maker's current publication."),
      ].join(' '),
    },
  ]
}

/** The run's lowest class when medium or high, naming the value and its source. */
function confidenceNote(ok: Extract<Outcome, { kind: 'ok' }>, t: Translator['t'], i18n: I18n): ResultNote[] {
  if (!ok.confidence || ok.confidence.confidence.class === 'low') return []
  const { input, confidence } = ok.confidence
  return [
    {
      kind: 'note',
      line: t('Lowest confidence of the values that drive the peak pressure: {level}, {value}.', {
        level: sayLingui(i18n, classWords[confidence.class]),
        value: sayLingui(i18n, runInputWords[input]),
      }),
      text: confidence.notes.map((n) => sayLingui(i18n, n)).join(' ') || undefined,
    },
  ]
}

/** Warnings first, then messages, then notes, each in the order of its source. */
export function resultNotes(
  ok: Extract<Outcome, { kind: 'ok' }>,
  warnings: readonly Partial<ShownWarning>[],
  system: UnitSystem,
  t: Translator['t'],
  i18n: I18n = linguiOf('en'),
): ResultNote[] {
  const { ratio } = derived(ok, t)
  const band = bandLine(ok.body, system, t)
  const fill = !ok.powderChosen ? 'powder' : !ok.bulkDensity ? 'density' : 'volume'
  const designs = [
    ok.cartridgeDesign &&
      t('Case values from the user design {name}, not a catalogue record.', {
        name: ok.cartridgeDesign,
      }),
    ok.powderDesign &&
      t('Powder values from the user design {name}, not a catalogue record.', {
        name: ok.powderDesign,
      }),
    ok.design &&
      t('Computed with the bullet mass of the user design {name}, not a catalogue record.', {
        name: ok.design,
      }),
  ]
  const notes: ResultNote[] = [
    ...warnings.map((w) => ({
      kind: 'warning' as const,
      line: w.line ?? w.text ?? '',
      text: w.line ? w.text : undefined,
      field: warningField(w.code),
    })),
    ...confidenceNote(ok, t, i18n),
    ...(ok.unlisted
      ? [
          {
            kind: 'warning' as const,
            line: t('{cartridge} is not among the cartridges the manufacturer lists this powder for.', {
              cartridge: ok.unlisted,
            }),
          },
        ]
      : []),
    ...temperatureMessage(ok, system, t),
    ...(ok.volumeMeasured
      ? []
      : [
          {
            kind: 'message' as const,
            line: t(volumeNote.title),
            text: t(volumeNote.text),
            field: warningField('volumeNotMeasured'),
          },
        ]),
    ...(ratio === undefined
      ? [
          {
            kind: 'message' as const,
            line: `${t('Case fill')}: ${loadRatioText(ok, ratio, t)}`,
            text: t(fillActions[fill]),
            field: warningField(fill === 'volume' ? 'caseFillVolume' : undefined),
          },
        ]
      : []),
    ...designs.flatMap((line) => (line ? [{ kind: 'note' as const, line }] : [])),
    ...noRampNotes(ok, t),
    ...(ok.sensitivityDefault
      ? [
          {
            kind: 'note' as const,
            line: t('Default temperature coefficient of {form} powder: the powder record gives none.', {
              form: sayLingui(i18n, rawWording(ok.sensitivityDefault.form)),
            }),
            text: t(
              'A coefficient of the grain form, not of this powder, with a wide interval: results away from the reference temperature are approximate.',
            ),
          },
          ...(ok.sensitivityDefault.coldPeak
            ? [
                {
                  kind: 'note' as const,
                  line: t('Cold side: peak pressure {low} to {high} with the default coefficient.', {
                    low: formatQuantity('pressure', system, ok.sensitivityDefault.coldPeak[0]),
                    high: withUnit('pressure', system, ok.sensitivityDefault.coldPeak[1]),
                  }),
                  text: t(
                    'Below the reference the default gives the peak over a cold coefficient of 0 to 0.0030 per K, not one value.',
                  ),
                },
              ]
            : []),
        ]
      : []),
    ...(ok.roundCount && !ok.load.chamber.throatWear
      ? [
          {
            kind: 'note' as const,
            line: t('The barrel has fired {count} rounds: the velocity may be lower than simulated.', {
              count: formatNumber(ok.roundCount, 0),
            }),
            text: t(
              'A worn throat adds volume. One 5.56x45 mm barrel lost 0.29 % of its velocity per 1000 rounds to 8000 and 0.54 % from 8000 to 16000 (Vuong et al. 2026). Enter a measured Throat wear under More of the Gun card.',
            ),
          },
        ]
      : []),
    ...(band ? [{ kind: 'note' as const, line: band }] : []),
  ]
  return noteKinds.flatMap((kind) => notes.filter((n) => n.kind === kind))
}

/** Peak, percent of its limit and muzzle velocity, as the status says them after a run and a step change. */
export function resultLine(ok: Extract<Outcome, { kind: 'ok' }>, system: UnitSystem, t: Translator['t']) {
  const p = (pa: number) => withUnit('pressure', system, pa)
  const { ofMax } = derived(ok, t)
  const single = ok.steps.length < 2
  const pressure = p(ok.body.pressureRange.nominalPressure)
  const values = [
    single ? t('Peak {pressure}', { pressure }) : t('peak {pressure}', { pressure }),
    ...(ofMax?.limit.pressure
      ? [limitShare(ofMax.limit, formatNumber(ofMax.percent, 0), t, p(ofMax.limit.pressure))]
      : []),
    withUnit('velocity', system, ok.body.result.muzzleVelocity),
  ].join(', ')
  if (single) return `${values}.`
  const { seating, temperature } = ok.steps[ok.selected] ?? {}
  const at = seating
    ? withUnit('length', system, seating.value)
    : temperature !== undefined
      ? withUnit('temperature', system, temperature)
      : withUnit('charge', system, ok.load.charge)
  return t('Step {step}, {at}: {values}.', { step: selectedLabel(ok), at, values })
}

/** The shown step's number, 1 to n. */
export const selectedLabel = (ok: Extract<Outcome, { kind: 'ok' }>) => stepLabel(ok.selected)

/** The shown step runs the load as entered. */
export const selectedMain = (ok: Extract<Outcome, { kind: 'ok' }>) =>
  ok.selected === mainStep(ok.steps.length, ok.direction)

/** Warning codes that flag a step as outside the model; the others are about limits. */
const modelCodes = ['rangeIncomplete', 'chargeTooSmall']

/** The flag of a step, worded as a simulation result. */
export function stepFlag(ok: Shown, t: Translator['t']) {
  const { limits, warnings } = ok.body
  // exceeded: the upper end of the pressure range, nominalExceeded: the peak itself; the flag names its maximum
  const name = (l: NonNullable<typeof limits>[number]) => `CIP ${l.symbol}`
  const peak = limits?.find((l) => l.nominalExceeded)
  if (peak) return peak.typed ? t('above your Pmax') : t('above {name}', { name: name(peak) })
  const range = limits?.find((l) => l.exceeded)
  if (range) return range.typed ? t('range above your Pmax') : t('range above {name}', { name: name(range) })
  if (warnings.some((w) => modelCodes.includes(w.code)) || derived(ok, t).fill) return t('model flag')
  return
}

/** A default sensitivity without its cold-side interval, which belongs to one step and is fetched for it. */
export const withoutColdPeak = (d: { form: string; coldInterval: readonly [number, number] } | undefined) =>
  d && { form: d.form, coldInterval: d.coldInterval }

/** The outcome showing step `i`; the cold-side interval of a default sensitivity is fetched for the step. */
export function atStep(ok: Extract<Outcome, { kind: 'ok' }>, i: number) {
  const s = nth(ok.steps, i)
  return {
    ...ok,
    body: s.body ?? ok.body,
    load: stepLoad(ok.load, s),
    selected: i,
    sensitivityDefault: withoutColdPeak(ok.sensitivityDefault),
  }
}

/** The steps of an answer: a ladder's, or the single result as step 1. */
export function stepsOf(json: InteriorResponse | InteriorLadderResponse, charge: number): Step[] {
  if (!('ladderSteps' in json)) return [{ charge, body: json }]
  const { ladderSteps, ...shared } = json
  return ladderSteps.map((s) =>
    'error' in s ? { charge: s.charge, error: s.error } : { charge: s.charge, body: { ...shared, ...s } },
  )
}

/** The load ratio as case fill, the reloader's word: percent of the free volume. */
export function loadRatioText(
  ok: Extract<Outcome, { kind: 'ok' }> | undefined,
  ratio: number | undefined,
  t: Translator['t'],
) {
  if (ratio !== undefined) return `${formatNumber(ratio * 100, 0)} %`
  if (!ok?.powderChosen) return t('needs a powder record')
  if (!ok.bulkDensity) return t('needs bulk density')
  return t('needs a chamber volume')
}

/** Each step as the readouts show it, with its flag. */
export function shownSteps(ok: Extract<Outcome, { kind: 'ok' }> | undefined, t: Translator['t']) {
  return (ok?.steps ?? []).map((s, i) => {
    const at = ok && s.body ? atStep(ok, i) : undefined
    // `n` keeps the order the selection uses; `label` is what the page shows
    return {
      ...s,
      n: i + 1,
      label: stepLabel(i),
      // the step that runs the load as entered
      main: i === mainStep(ok?.steps.length ?? 1, ok?.direction ?? 'up'),
      at,
      d: at && derived(at, t),
      flag: at ? stepFlag(at, t) : undefined,
    }
  })
}
export type ShownStep = ReturnType<typeof shownSteps>[number]
