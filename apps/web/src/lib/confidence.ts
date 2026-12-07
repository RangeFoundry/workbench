import type { I18n, MessageDescriptor } from '@lingui/core'
import {
  type ConfidenceClass,
  type ConfidenceOptions,
  derivedConfidence,
  fieldConfidence,
  lowestConfidence,
  type MeasurementMethod,
  type Provenance,
  type Source,
  type SourceOrigin,
  sourceBaseConfidence,
} from '@rangefoundry/schema'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/confidence.json' with { type: 'json' }

loadEnglish(englishMessages)

export type { ConfidenceClass }

/** Confidence badge metadata attached to a displayed value. */
export interface ValueConfidence {
  confidence: ConfidenceClass
  base?: ConfidenceClass | undefined
  sources: readonly Source[]
  reasons?: readonly string[] | undefined
  basis?: MessageDescriptor | undefined
  sourceLabel?: string | undefined
  detail?: string | undefined
}

/** Short label of each confidence class. */
const confidenceLabels: Record<ConfidenceClass, MessageDescriptor> = {
  high: /*i18n*/ { id: 'confidence.level.high', message: 'High' },
  medium: /*i18n*/ { id: 'confidence.level.medium', message: 'Medium' },
  low: /*i18n*/ { id: 'confidence.level.low', message: 'Low' },
}

/** Localized short label for confidence class `c`. */
export const confidenceLabel = (c: ConfidenceClass, i18n: I18n): string =>
  i18n._(confidenceLabels[c])

/** Labels for citation origins in confidence tooltips and the Sources table. */
export const originLabels: Record<SourceOrigin, MessageDescriptor> = {
  manufacturer: /*i18n*/ { id: 'recordSources.origin.manufacturer', message: 'manufacturer' },
  standard: /*i18n*/ { id: 'recordSources.origin.standard', message: 'standard' },
  'third-party': /*i18n*/ { id: 'recordSources.origin.thirdParty', message: 'third-party' },
  public: /*i18n*/ { id: 'recordSources.origin.public', message: 'public' },
  community: /*i18n*/ { id: 'recordSources.origin.community', message: 'community' },
}

/** Capitalized labels for citation origins in designer select controls. */
export const originOptionLabels: Record<SourceOrigin, MessageDescriptor> = {
  manufacturer: /*i18n*/ {
    id: 'confidence.originOption.manufacturer',
    message: 'Manufacturer',
  },
  standard: /*i18n*/ { id: 'confidence.originOption.standard', message: 'Standard' },
  'third-party': /*i18n*/ { id: 'confidence.originOption.thirdParty', message: 'Third-party' },
  public: /*i18n*/ { id: 'confidence.originOption.public', message: 'Public' },
  community: /*i18n*/ { id: 'confidence.originOption.community', message: 'Community' },
}

/** Labels for measurement methods in confidence tooltips and designer controls. */
export const methodLabels: Record<MeasurementMethod, MessageDescriptor> = {
  caliper: /*i18n*/ { id: 'confidence.method.caliper', message: 'Caliper' },
  micrometer: /*i18n*/ { id: 'confidence.method.micrometer', message: 'Micrometer' },
  scale: /*i18n*/ { id: 'confidence.method.scale', message: 'Scale' },
  'water-capacity': /*i18n*/ { id: 'confidence.method.waterCapacity', message: 'Water capacity' },
  chronograph: /*i18n*/ { id: 'confidence.method.chronograph', message: 'Chronograph' },
  transducer: /*i18n*/ { id: 'confidence.method.transducer', message: 'Pressure transducer' },
  piezo: /*i18n*/ { id: 'confidence.method.piezo', message: 'Piezo transducer' },
  'spark-range': /*i18n*/ { id: 'confidence.method.sparkRange', message: 'Spark range' },
  ruler: /*i18n*/ { id: 'confidence.method.ruler', message: 'Ruler' },
  photo: /*i18n*/ { id: 'confidence.method.photo', message: 'Photograph' },
}

const entryTitles = {
  range: /*i18n*/ { id: 'sourceLink.entry.range', message: 'Entered at the range' },
  targetDesigner: /*i18n*/ {
    id: 'sourceLink.entry.targetDesigner',
    message: 'Entered in the target designer',
  },
}

/** The title of `source`; one the user entered in the app is named in the language shown. */
export const sourceTitle = (source: Source, i18n: I18n) =>
  source.title ?? (source.entry ? i18n._(entryTitles[source.entry]) : '')

/** Localized label of a source entry, falling back to publisher when untitled. */
function sourceName(s: Source, i18n: I18n): string {
  return sourceTitle(s, i18n) || s.publisher || ''
}

/** Derives presentation confidence for a single field path of a record. */
export function recordFieldConfidence(
  provenance: Provenance | undefined,
  fieldPath: string,
  options?: ConfidenceOptions,
): ValueConfidence | undefined {
  const fc = fieldConfidence(provenance, fieldPath, options)
  if (!fc) return undefined
  return {
    confidence: fc.confidence,
    base: fc.base,
    sources: fc.sources,
    ...(fc.reasons.length > 0 && { reasons: fc.reasons }),
  }
}

/** Derives conservative (lowest) confidence across several field paths of one record. */
export function recordFieldsConfidence(
  provenance: Provenance | undefined,
  fieldPaths: readonly string[],
  options?: ConfidenceOptions,
): ValueConfidence | undefined {
  const found = fieldPaths.flatMap((p) => {
    const fc = fieldConfidence(provenance, p, options)
    return fc ? [fc] : []
  })
  if (found.length === 0) return undefined
  const confidence = lowestConfidence(found.map((f) => f.confidence))
  const base = lowestConfidence(found.map((f) => f.base))
  if (!confidence || !base) return undefined
  const sources = [...new Map(found.flatMap((f) => f.sources).map((s) => [s, s])).values()]
  const reasons = [...new Set(found.flatMap((f) => f.reasons))]
  return { confidence, base, sources, ...(reasons.length > 0 && { reasons }) }
}

/** Derives confidence for a value computed from `inputPaths` of a record. */
export function derivedFieldConfidence(
  provenance: Provenance | undefined,
  inputPaths: readonly string[],
  basis?: MessageDescriptor,
  options?: ConfidenceOptions,
): ValueConfidence | undefined {
  const inputs = inputPaths.flatMap((p) => {
    const fc = fieldConfidence(provenance, p, options)
    return fc ? [fc] : []
  })
  if (inputs.length === 0) return undefined
  const confidence = derivedConfidence(inputs.map((f) => f.confidence))
  if (!confidence) return undefined
  const sources = [...new Map(inputs.flatMap((f) => f.sources).map((s) => [s, s])).values()]
  const reasons = [...new Set(inputs.flatMap((f) => f.reasons))]
  return {
    confidence,
    base: confidence,
    sources,
    ...(reasons.length > 0 && { reasons }),
    ...(basis && { basis }),
  }
}

/** Builds a presentation confidence entry from a known derived class and basis. */
function valueConfidence(
  confidence: ConfidenceClass,
  basis: MessageDescriptor,
  options: {
    sources?: readonly Source[] | undefined
    reasons?: readonly string[] | undefined
    sourceLabel?: string | undefined
    detail?: string | undefined
  } = {},
): ValueConfidence {
  return {
    confidence,
    sources: options.sources ?? [],
    basis,
    ...(options.reasons?.length && { reasons: options.reasons }),
    ...(options.sourceLabel && { sourceLabel: options.sourceLabel }),
    ...(options.detail && { detail: options.detail }),
  }
}

/** Derives confidence for a bullet dimension from a photograph; caliper scale-basis diameter or length is high, all photo-estimated dimensions are low. */
export function photoFieldConfidence(
  key: string,
  scaleBasis: string | undefined,
  detail?: string,
): ValueConfidence {
  const caliper =
    (key === 'diameter' && (scaleBasis === 'diameter' || scaleBasis === 'diameter+length')) ||
    (key === 'length' && (scaleBasis === 'length' || scaleBasis === 'diameter+length'))
  if (caliper) {
    return valueConfidence(
      'high',
      /*i18n*/ {
        id: 'confidence.basis.caliperScale',
        message: 'Measured with a caliper as the photograph scale basis.',
      },
      { detail },
    )
  }
  return valueConfidence(
    'low',
    /*i18n*/ {
      id: 'confidence.basis.photograph',
      message: 'Measured from a photograph.',
    },
    { detail },
  )
}

/** Confidence for a user-typed value with no stated measurement method. */
export function enteredConfidence(detail?: string): ValueConfidence {
  return valueConfidence(
    'low',
    /*i18n*/ {
      id: 'confidence.basis.entered',
      message: 'Entered without a stated measurement method.',
    },
    { detail },
  )
}

/** Confidence for an assumed designer value. */
export function assumedConfidence(detail?: string): ValueConfidence {
  return valueConfidence(
    'low',
    /*i18n*/ {
      id: 'confidence.basis.assumed',
      message: 'Assumed value.',
    },
    { detail },
  )
}

/** Confidence for a direct measurement with a stated method. */
export function measuredConfidence(method: MeasurementMethod, detail?: string): ValueConfidence {
  const confidence = sourceBaseConfidence({ method }, 'measured') ?? 'low'
  return {
    confidence,
    base: confidence,
    sources: [{ title: '', method }],
    basis:
      method === 'photo'
        ? /*i18n*/ {
            id: 'confidence.basis.photograph',
            message: 'Measured from a photograph.',
          }
        : /*i18n*/ {
            id: 'confidence.basis.measuredMethod',
            message: 'Direct measurement.',
          },
    ...(detail && { detail }),
  }
}

/** Confidence for a value derived from inputs of known confidence classes (never above medium or the lowest input). */
export function derivedInputConfidence(
  inputs: readonly ConfidenceClass[],
  detail?: string,
): ValueConfidence | undefined {
  const confidence = derivedConfidence(inputs)
  if (!confidence) return undefined
  return valueConfidence(
    confidence,
    /*i18n*/ {
      id: 'confidence.basis.derived',
      message: 'Derived from other values in the design.',
    },
    { detail },
  )
}

/** Lines shown in the hover/focus/tap tooltip for a value's confidence indicator. */
export function confidenceTooltipLines(info: ValueConfidence, i18n: I18n): string[] {
  const lines: string[] = [
    i18n._({
      id: 'confidence.heading',
      message: 'Confidence: {level}',
      values: { level: confidenceLabel(info.confidence, i18n) },
    }),
  ]
  if (info.basis) lines.push(i18n._(info.basis))
  if (info.sourceLabel) {
    lines.push(
      i18n._({
        id: 'confidence.sourceLine',
        message: 'Source: {source}',
        values: { source: info.sourceLabel },
      }),
    )
  }
  const cited = info.sources
    .map((s) => {
      const name = sourceName(s, i18n)
      const tags = [
        s.origin ? i18n._(originLabels[s.origin]) : undefined,
        s.method ? i18n._(methodLabels[s.method]) : undefined,
      ].filter(Boolean)
      return tags.length > 0 ? (name ? `${name} (${tags.join(', ')})` : tags.join(', ')) : name
    })
    .filter(Boolean)
  if (cited.length > 0) {
    lines.push(
      i18n._({
        id: 'confidence.sourceLine',
        message: 'Source: {source}',
        values: { source: [...new Set(cited)].join('; ') },
      }),
    )
  }
  if (info.reasons && info.reasons.length > 0) {
    lines.push(
      i18n._({
        id: 'confidence.loweredLine',
        message: 'Lowered: {reason}',
        values: { reason: info.reasons.join('; ') },
      }),
    )
  }
  if (info.detail) lines.push(info.detail)
  return lines
}

type ConfidenceDriverKey = 'capacity' | 'bulletSeating' | 'powder'

interface ConfidenceDriver {
  key: ConfidenceDriverKey
  label: string
  confidence: ConfidenceClass
  reason: string
  sources: readonly Source[]
}

/** Overall derived confidence of a simulation's peak pressure. */
export interface SimulationConfidence {
  confidence: ConfidenceClass
  drivers: readonly ConfidenceDriver[]
  lowDrivers: readonly ConfidenceDriver[]
}

/** Run-level provenance inputs carried on an Outcome so ladder steps recompute confidence accurately. */
export interface PressureConfidenceInputs {
  capacity: {
    volumeMeasured: boolean
    waterFrom?: 'measured' | 'capacity' | 'case' | undefined
    waterProvenance?: Provenance | undefined
    makerOptions?: ConfidenceOptions | undefined
    cartridgeDesignName?: string | undefined
  }
  bulletSeating: {
    bulletProvenance?: Provenance | undefined
    makerOptions?: ConfidenceOptions | undefined
    cartridgeProvenance?: Provenance | undefined
    cartridgeUserEdited?: boolean | undefined
    bulletLengthOverridden?: boolean | undefined
    bulletPhoto?: { scaleBasis?: string | undefined; hasLength: boolean } | undefined
    bulletDesignOverrideLength?: boolean | undefined
    hasBulletLength: boolean
    unseatedEstimated?: boolean | undefined
    assumedCavityDepth?: boolean | undefined
  }
  powder: {
    powderProvenance?: Provenance | undefined
    makerOptions?: ConfidenceOptions | undefined
    powderChosen: boolean
    powderUnchanged?: boolean | undefined
    userFitChargeRange?: readonly [number, number] | undefined
    unlistedCartridge?: string | undefined
    resistanceMissing?: boolean | undefined
    noCoefficientReference?: number | undefined
    sensitivityDefault?: boolean | undefined
    sensitivityReference?: number | undefined
  }
}

/** Step-specific state evaluated alongside run-level inputs. */
export interface StepConfidenceState {
  charge: number
  propellantTemperature: number
  warningCodes: readonly string[]
  solidFill: boolean
}

const sameTemperature = 0.01

function capacityRecordReason(
  waterFrom: 'capacity' | 'case',
  confidence: ConfidenceClass,
  reasons: readonly string[],
  i18n: I18n,
): string {
  if (reasons.length > 0) return reasons.join('; ')
  if (waterFrom === 'case') {
    return confidence === 'high'
      ? i18n._({
          id: 'confidence.reason.caseStatedCapacity',
          message: 'stated capacity of the brass record',
        })
      : confidence === 'medium'
        ? i18n._({
            id: 'confidence.reason.caseThirdPartyCapacity',
            message: 'stated capacity of the brass record (third-party)',
          })
        : i18n._({
            id: 'confidence.reason.caseLowCapacity',
            message: 'estimated capacity of the brass record',
          })
  }
  return confidence === 'high'
    ? i18n._({ id: 'confidence.reason.makerCapacity', message: 'published capacity record' })
    : confidence === 'medium'
      ? i18n._({
          id: 'confidence.reason.thirdPartyCapacity',
          message: 'published capacity record (third-party)',
        })
      : i18n._({ id: 'confidence.reason.estimatedCapacity', message: 'estimated capacity record' })
}

function capacityDriver(c: PressureConfidenceInputs['capacity'], i18n: I18n): ConfidenceDriver {
  const label = i18n._({ id: 'confidence.driver.capacity', message: 'Case capacity' })
  if (c.volumeMeasured) {
    return {
      key: 'capacity',
      label,
      confidence: 'high',
      reason: i18n._({
        id: 'confidence.reason.measuredCapacity',
        message: 'measured water capacity',
      }),
      sources: [],
    }
  }
  if (c.waterFrom === 'capacity' || c.waterFrom === 'case') {
    const fc = fieldConfidence(c.waterProvenance, 'waterCapacity', c.makerOptions)
    if (fc) {
      return {
        key: 'capacity',
        label,
        confidence: fc.confidence,
        reason: capacityRecordReason(c.waterFrom, fc.confidence, fc.reasons, i18n),
        sources: fc.sources,
      }
    }
    return {
      key: 'capacity',
      label,
      confidence: 'low',
      reason: i18n._({
        id: 'confidence.reason.capacityNoSource',
        message: 'case capacity record source not stated',
      }),
      sources: [],
    }
  }
  return {
    key: 'capacity',
    label,
    confidence: 'low',
    reason: c.cartridgeDesignName
      ? i18n._({
          id: 'confidence.reason.outlineCapacity',
          message: 'approximate volume from cartridge design outline',
        })
      : i18n._({
          id: 'confidence.reason.unmeasuredVolume',
          message: 'chamber volume entered without a measured capacity',
        }),
    sources: [],
  }
}

function bulletLengthConfidence(
  b: PressureConfidenceInputs['bulletSeating'],
  i18n: I18n,
): { confidence: ConfidenceClass; reasons: string[]; sources: Source[] } {
  if (!b.hasBulletLength) {
    return {
      confidence: 'low',
      reasons: [
        i18n._({ id: 'confidence.reason.noBulletLength', message: 'bullet length not given' }),
      ],
      sources: [],
    }
  }
  if (b.bulletLengthOverridden) {
    return {
      confidence: 'low',
      reasons: [
        i18n._({
          id: 'confidence.reason.bulletLengthTyped',
          message: 'bullet length edited without a stated measurement method',
        }),
      ],
      sources: [],
    }
  }
  if (b.bulletPhoto?.hasLength) {
    const caliper =
      b.bulletPhoto.scaleBasis === 'length' || b.bulletPhoto.scaleBasis === 'diameter+length'
    return {
      confidence: caliper ? 'high' : 'low',
      reasons: [
        caliper
          ? i18n._({
              id: 'confidence.reason.bulletLengthCaliper',
              message: 'bullet length measured with a caliper',
            })
          : i18n._({
              id: 'confidence.reason.bulletLengthPhoto',
              message: 'bullet length estimated from a photograph',
            }),
      ],
      sources: [],
    }
  }
  if (b.bulletDesignOverrideLength) {
    return {
      confidence: 'low',
      reasons: [
        i18n._({
          id: 'confidence.reason.bulletDesignLength',
          message: 'user bullet length without a stated measurement method',
        }),
      ],
      sources: [],
    }
  }
  const fc = fieldConfidence(b.bulletProvenance, 'length', b.makerOptions)
  if (!fc) {
    return {
      confidence: 'low',
      reasons: [
        i18n._({ id: 'confidence.reason.bulletNoSource', message: 'bullet source not stated' }),
      ],
      sources: [],
    }
  }
  const reasons = [...fc.reasons]
  if (reasons.length === 0 && fc.confidence === 'low') {
    reasons.push(
      i18n._({
        id: 'confidence.reason.bulletLengthEstimated',
        message: 'bullet length estimated in record',
      }),
    )
  } else if (reasons.length === 0 && fc.confidence === 'medium') {
    reasons.push(
      i18n._({
        id: 'confidence.reason.bulletLengthThirdParty',
        message: 'third-party or derived bullet length',
      }),
    )
  }
  return { confidence: fc.confidence, reasons, sources: fc.sources }
}

function cartridgeSeatingConfidence(
  b: PressureConfidenceInputs['bulletSeating'],
  i18n: I18n,
): { confidence: ConfidenceClass; reasons: string[]; sources: Source[] } {
  if (b.cartridgeUserEdited) {
    return {
      confidence: 'low',
      reasons: [
        i18n._({
          id: 'confidence.reason.cartridgeEdited',
          message: 'cartridge dimensions edited without a catalogue standard',
        }),
      ],
      sources: [],
    }
  }
  if (!b.cartridgeProvenance) {
    return {
      confidence: 'low',
      reasons: [
        i18n._({
          id: 'confidence.reason.cartridgeNoSource',
          message: 'cartridge dimensions not from a catalogue record',
        }),
      ],
      sources: [],
    }
  }
  const cartFc = fieldConfidence(b.cartridgeProvenance, 'values')
  if (!cartFc) {
    return {
      confidence: 'low',
      reasons: [
        i18n._({
          id: 'confidence.reason.cartridgeSourceMissing',
          message: 'cartridge source not stated',
        }),
      ],
      sources: [],
    }
  }
  const reasons = [...cartFc.reasons]
  if (reasons.length === 0 && cartFc.confidence === 'low') {
    reasons.push(
      i18n._({
        id: 'confidence.reason.cartridgeLow',
        message: 'cartridge dimensions have low confidence',
      }),
    )
  } else if (reasons.length === 0 && cartFc.confidence === 'medium') {
    reasons.push(
      i18n._({
        id: 'confidence.reason.cartridgeMedium',
        message: 'third-party or derived cartridge dimensions',
      }),
    )
  }
  return { confidence: cartFc.confidence, reasons, sources: cartFc.sources }
}

function bulletSeatingDriver(
  b: PressureConfidenceInputs['bulletSeating'],
  i18n: I18n,
): ConfidenceDriver {
  const label = i18n._({
    id: 'confidence.driver.bulletSeating',
    message: 'Bullet length and seating',
  })
  const length = bulletLengthConfidence(b, i18n)
  const cart = cartridgeSeatingConfidence(b, i18n)
  const classes: ConfidenceClass[] = [length.confidence, cart.confidence]
  const reasons: string[] = [...length.reasons, ...cart.reasons]
  const sources: Source[] = [...length.sources, ...cart.sources]

  if (b.unseatedEstimated) {
    classes.push('low')
    reasons.push(
      i18n._({
        id: 'confidence.reason.unseatedEstimated',
        message: 'bullet volume below case mouth is estimated',
      }),
    )
  }
  if (b.assumedCavityDepth) {
    classes.push('low')
    reasons.push(
      i18n._({
        id: 'confidence.reason.cavityAssumed',
        message: 'hollow-base cavity depth is assumed',
      }),
    )
  }

  const confidence = lowestConfidence(classes) ?? 'low'
  const reason =
    reasons.length > 0
      ? reasons.join('; ')
      : i18n._({
          id: 'confidence.reason.publishedBulletSeating',
          message: 'published bullet and cartridge dimensions',
        })
  return { key: 'bulletSeating', label, confidence, reason, sources }
}

function powderOutOfRangeReasons(
  p: PressureConfidenceInputs['powder'],
  step: StepConfidenceState,
  i18n: I18n,
): string[] {
  const reasons: string[] = []
  if (p.unlistedCartridge) {
    reasons.push(
      i18n._({
        id: 'confidence.reason.powderUnlisted',
        message: 'cartridge is not listed by the powder maker',
      }),
    )
  }
  if (p.userFitChargeRange) {
    const [minCharge, maxCharge] = p.userFitChargeRange
    if (step.charge < minCharge - 1e-7 || step.charge > maxCharge + 1e-7) {
      reasons.push(
        i18n._({
          id: 'confidence.reason.outsideFitRange',
          message: 'charge is outside the fitted range',
        }),
      )
    }
  }
  if (p.resistanceMissing) {
    reasons.push(
      i18n._({
        id: 'confidence.reason.resistanceMissing',
        message: 'fitted bore-resistance law is not applied',
      }),
    )
  }
  const awayFrom = (ref: number | undefined) =>
    ref !== undefined && Math.abs(step.propellantTemperature - ref) > sameTemperature
  if (awayFrom(p.noCoefficientReference)) {
    reasons.push(
      i18n._({
        id: 'confidence.reason.noTempCoeff',
        message: 'temperature differs from fit reference without a temperature coefficient',
      }),
    )
  }
  if (p.sensitivityDefault && awayFrom(p.sensitivityReference)) {
    reasons.push(
      i18n._({
        id: 'confidence.reason.defaultTempCoeff',
        message: 'assumed grain-form temperature coefficient away from fit reference',
      }),
    )
  }
  if (step.solidFill || step.warningCodes.includes('chargeTooSmall')) {
    reasons.push(
      i18n._({
        id: 'confidence.reason.outsideModelRegime',
        message: 'load is outside the fitted model regime',
      }),
    )
  }
  return reasons
}

function powderDriver(
  p: PressureConfidenceInputs['powder'],
  step: StepConfidenceState,
  i18n: I18n,
): ConfidenceDriver {
  const label = i18n._({ id: 'confidence.driver.powder', message: 'Powder' })
  if (!p.powderChosen) {
    return {
      key: 'powder',
      label,
      confidence: 'low',
      reason: i18n._({
        id: 'confidence.reason.powderTyped',
        message: 'model parameters entered without a powder record',
      }),
      sources: [],
    }
  }
  if (p.powderUnchanged === false) {
    return {
      key: 'powder',
      label,
      confidence: 'low',
      reason: i18n._({
        id: 'confidence.reason.powderEdited',
        message: 'powder model parameters edited by hand',
      }),
      sources: [],
    }
  }
  const fc = fieldConfidence(p.powderProvenance, 'interior', p.makerOptions)
  const sources = fc?.sources ?? []
  const classes: ConfidenceClass[] = [fc?.confidence ?? 'low']
  const lowReasons: string[] = [...(fc?.reasons ?? [])]
  if (!fc) {
    lowReasons.push(
      i18n._({ id: 'confidence.reason.powderNoSource', message: 'powder fit source not stated' }),
    )
  } else if (fc.confidence === 'low' && lowReasons.length === 0) {
    lowReasons.push(
      i18n._({
        id: 'confidence.reason.powderLowFit',
        message: 'powder fitted to third-party or community data',
      }),
    )
  }
  const extra = powderOutOfRangeReasons(p, step, i18n)
  if (extra.length > 0) {
    classes.push('low')
    lowReasons.push(...extra)
  }
  const confidence = lowestConfidence(classes) ?? 'low'
  const reason =
    confidence === 'low'
      ? lowReasons.join('; ')
      : i18n._({
          id: 'confidence.reason.fittedWithinRange',
          message: 'fitted burn model within its range',
        })
  return { key: 'powder', label, confidence, reason, sources }
}

/** Derives peak-pressure simulation confidence across case capacity, bullet length and seating, and powder. */
export function simulationPressureConfidence(
  inputs: PressureConfidenceInputs,
  step: StepConfidenceState,
  i18n: I18n,
): SimulationConfidence {
  const drivers: ConfidenceDriver[] = [
    capacityDriver(inputs.capacity, i18n),
    bulletSeatingDriver(inputs.bulletSeating, i18n),
    powderDriver(inputs.powder, step, i18n),
  ]
  const confidence = lowestConfidence(drivers.map((d) => d.confidence)) ?? 'low'
  const lowDrivers = drivers.filter((d) => d.confidence === 'low')
  return { confidence, drivers, lowDrivers }
}

/** One-line warning heading shown in ResultNotes when peak-pressure confidence is low. */
export function lowConfidenceWarningLine(sim: SimulationConfidence, i18n: I18n): string {
  const names = sim.lowDrivers
    .map((d) => (i18n.locale === 'en' ? d.label.toLowerCase() : d.label))
    .join(', ')
  return i18n._({
    id: 'confidence.sim.lowWarningLine',
    message: 'Low confidence in peak pressure ({drivers}).',
    values: { drivers: names },
  })
}

/** Detailed reason text shown when opening the low-confidence warning in ResultNotes. */
export function lowConfidenceWarningDetail(sim: SimulationConfidence, i18n: I18n): string {
  return sim.lowDrivers
    .map((d) =>
      i18n._({
        id: 'confidence.sim.driverDetail',
        message: '{driver}: {reason}.',
        values: { driver: d.label, reason: d.reason },
      }),
    )
    .join(' ')
}

/** Tooltip lines showing peak-pressure confidence and every driver's class and basis. */
export function simulationConfidenceTooltip(sim: SimulationConfidence, i18n: I18n): string[] {
  return [
    i18n._({
      id: 'confidence.sim.tooltipHead',
      message: 'Peak pressure confidence: {level} (lowest of the driving inputs)',
      values: { level: confidenceLabel(sim.confidence, i18n) },
    }),
    ...sim.drivers.map((d) =>
      i18n._({
        id: 'confidence.sim.driverLine',
        message: '{driver}: {level} ({reason})',
        values: {
          driver: d.label,
          level: confidenceLabel(d.confidence, i18n),
          reason: d.reason,
        },
      }),
    ),
  ]
}
