import { z } from 'zod'
import type { Exact } from './exact.ts'

/** The three derived confidence classes in descending order of trust. */
export const confidenceClasses: readonly ConfidenceClass[] = ['high', 'medium', 'low']

const confidenceClassParser = z.enum(['high', 'medium', 'low'])

/**
 * Confidence class derived from provenance: `high`, `medium` or `low`. Never typed in by hand on a
 * record; only derivable from provenance and optionally lowered with a stated reason.
 * Inferred type: {@link ConfidenceClass}.
 */
export const confidenceClass: z.ZodEnum<z.core.util.ToEnum<'high' | 'medium' | 'low'>> =
  confidenceClassParser satisfies Exact<typeof confidenceClass, typeof confidenceClassParser>

/** Confidence class derived from provenance: `high`, `medium` or `low`. */
export type ConfidenceClass = z.infer<typeof confidenceClass>

const provenanceKindParser = z.enum(['published', 'measured', 'derived', 'fitted', 'computed'])

/**
 * How a value came about: read from a publication, measured, derived from other values, fitted to
 * data or computed by a model. A source may state its own kind.
 */
export const provenanceKind: z.ZodEnum<
  z.core.util.ToEnum<'published' | 'measured' | 'derived' | 'fitted' | 'computed'>
> = provenanceKindParser satisfies Exact<typeof provenanceKind, typeof provenanceKindParser>

/** How a value came about: `published`, `measured`, `derived`, `fitted` or `computed`. */
export type ProvenanceKind = z.infer<typeof provenanceKind>

const sourceOriginParser = z.enum([
  'manufacturer',
  'standard',
  'third-party',
  'public',
  'community',
])

/**
 * Who stands behind a source: the `manufacturer` (data it supplied or published; terms it states
 * go in `terms`), a `standard` (C.I.P., SAAMI or a federation rule book), a `third-party`
 * publication (handbook, magazine or equipment maker table), `public` data under an open license
 * or in the public domain, or `community` contributions.
 * Inferred type: {@link SourceOrigin}.
 */
export const sourceOrigin: z.ZodEnum<
  z.core.util.ToEnum<'manufacturer' | 'standard' | 'third-party' | 'public' | 'community'>
> = sourceOriginParser satisfies Exact<typeof sourceOrigin, typeof sourceOriginParser>

/** Who stands behind a source: `manufacturer`, `standard`, `third-party`, `public` or `community`. */
export type SourceOrigin = z.infer<typeof sourceOrigin>

/** Measurement methods a `measured` or `fitted` source can state. */
export const measurementMethods: readonly MeasurementMethod[] = [
  'caliper',
  'micrometer',
  'scale',
  'water-capacity',
  'chronograph',
  'transducer',
  'piezo',
  'spark-range',
  'ruler',
  'photo',
]

const measurementMethodParser = z.enum([
  'caliper',
  'micrometer',
  'scale',
  'water-capacity',
  'chronograph',
  'transducer',
  'piezo',
  'spark-range',
  'ruler',
  'photo',
])

/**
 * How a measurement was taken. A physical method (`caliper`, `water-capacity`, `chronograph`, etc.)
 * supports `high` confidence for user, maker or standard measurements; `photo` always derives `low`.
 * Inferred type: {@link MeasurementMethod}.
 */
export const measurementMethod: z.ZodEnum<
  z.core.util.ToEnum<
    | 'caliper'
    | 'micrometer'
    | 'scale'
    | 'water-capacity'
    | 'chronograph'
    | 'transducer'
    | 'piezo'
    | 'spark-range'
    | 'ruler'
    | 'photo'
  >
> = measurementMethodParser satisfies Exact<
  typeof measurementMethod,
  typeof measurementMethodParser
>

/** How a measurement was taken. */
export type MeasurementMethod = z.infer<typeof measurementMethod>

const confidenceLoweringParser = z.strictObject({
  to: z
    .enum(['medium', 'low'])
    .describe('Lowered confidence class; never raises above what provenance allows.'),
  reason: z.string().min(1).describe('Stated reason why the source lowers the confidence class.'),
})

/**
 * Explicit downgrade of a source's derived confidence class with a stated reason (such as unknown
 * lot or disagreeing sources). Never allows `high` and never raises above the source's base class.
 * Inferred type: {@link ConfidenceLowering}.
 */
export const confidenceLowering: z.ZodObject<
  {
    to: z.ZodEnum<z.core.util.ToEnum<'medium' | 'low'>>
    reason: z.ZodString
  },
  z.core.$strict
> = confidenceLoweringParser satisfies Exact<
  typeof confidenceLowering,
  typeof confidenceLoweringParser
>

/** Explicit downgrade of a source's derived confidence class with a stated reason. */
export interface ConfidenceLowering extends z.infer<typeof confidenceLowering> {}

/** Minimal shape of a provenance source needed to derive confidence. */
export interface ConfidenceSourceLike {
  title?: string | undefined
  entry?: 'range' | 'targetDesigner' | undefined
  publisher?: string | undefined
  fields?: readonly string[] | undefined
  kind?: ProvenanceKind | undefined
  origin?: SourceOrigin | undefined
  method?: MeasurementMethod | undefined
  derivedFrom?: readonly string[] | undefined
  lowerConfidence?: ConfidenceLowering | undefined
}

/** Minimal shape of a provenance block needed to derive field confidence. */
export interface ConfidenceProvenanceLike<S extends ConfidenceSourceLike = ConfidenceSourceLike> {
  kind: ProvenanceKind
  sources: readonly S[]
}

const confidenceRanks: Record<ConfidenceClass, number> = { high: 2, medium: 1, low: 0 }

/** Numeric rank of each confidence class: higher number means higher trust. */
export const confidenceRank = (value: ConfidenceClass): number => confidenceRanks[value]

/** Lowest confidence class among `classes`, or `undefined` when empty. */
export function lowestConfidence(classes: readonly ConfidenceClass[]): ConfidenceClass | undefined {
  let lowest: ConfidenceClass | undefined
  for (const c of classes) {
    if (lowest === undefined || confidenceRank(c) < confidenceRank(lowest)) lowest = c
  }
  return lowest
}

/**
 * Confidence class of a value derived by a stated formula or model from `inputs`: `medium` only
 * when every input is `high`, `low` when any input is `medium` or `low`, and `undefined` when no
 * inputs are given. Never above its lowest input.
 */
export function derivedConfidence(inputs: readonly ConfidenceClass[]): ConfidenceClass | undefined {
  const lowest = lowestConfidence(inputs)
  if (lowest === undefined) return undefined
  return lowest === 'high' ? 'medium' : 'low'
}

const highOrigins: ReadonlySet<SourceOrigin> = new Set(['manufacturer', 'standard'])
const mediumOrigins: ReadonlySet<SourceOrigin> = new Set(['third-party', 'public', 'community'])

function publishedConfidence(origin: SourceOrigin | undefined): ConfidenceClass | undefined {
  if (!origin) return undefined
  if (highOrigins.has(origin)) return 'high'
  return mediumOrigins.has(origin) ? 'medium' : undefined
}

function measuredConfidence(
  origin: SourceOrigin | undefined,
  method: MeasurementMethod | undefined,
): ConfidenceClass | undefined {
  if (!method) return undefined
  if (method === 'photo') return 'low'
  return origin && mediumOrigins.has(origin) ? 'medium' : 'high'
}

function resolvedDerivedInputs(
  derivedFrom: readonly string[],
  resolveInput: ((fieldPath: string) => ConfidenceClass | undefined) | undefined,
): ConfidenceClass[] | undefined {
  if (!resolveInput) return undefined
  const inputs: ConfidenceClass[] = []
  for (const path of derivedFrom) {
    const resolved = resolveInput(path)
    if (!resolved) return undefined
    inputs.push(resolved)
  }
  return inputs
}

function derivedSourceConfidence(
  source: ConfidenceSourceLike,
  resolveInput?: (fieldPath: string) => ConfidenceClass | undefined,
): ConfidenceClass | undefined {
  const inputs = source.derivedFrom ? resolvedDerivedInputs(source.derivedFrom, resolveInput) : []
  if (!inputs) return undefined
  if (source.origin) inputs.push(highOrigins.has(source.origin) ? 'high' : 'medium')
  if (source.method) inputs.push(source.method === 'photo' ? 'low' : 'high')
  return derivedConfidence(inputs)
}

function fittedConfidence(
  origin: SourceOrigin | undefined,
  method: MeasurementMethod | undefined,
): ConfidenceClass | undefined {
  if (method === 'photo') return 'low'
  if (origin && mediumOrigins.has(origin)) return 'low'
  return (origin && highOrigins.has(origin)) || method ? 'medium' : undefined
}

/** Base confidence class of `source` before `lowerConfidence`, or `undefined` when it cannot be derived. */
export function sourceBaseConfidence(
  source: ConfidenceSourceLike,
  recordKind: ProvenanceKind,
  resolveInput?: (fieldPath: string) => ConfidenceClass | undefined,
): ConfidenceClass | undefined {
  const kind = source.kind ?? recordKind
  if (kind === 'published') return publishedConfidence(source.origin)
  if (kind === 'measured') return measuredConfidence(source.origin, source.method)
  if (kind === 'derived' || kind === 'computed') {
    return derivedSourceConfidence(source, resolveInput)
  }
  return fittedConfidence(source.origin, source.method)
}

/** Derived confidence of one source with its base class and any lowering reason. */
export interface SourceConfidenceResult {
  confidence: ConfidenceClass
  base: ConfidenceClass
  reason?: string | undefined
}

/** Derives a single source's final confidence class, returning `undefined` if un-derivable or if `lowerConfidence` raises. */
export function sourceConfidence(
  source: ConfidenceSourceLike,
  recordKind: ProvenanceKind,
  resolveInput?: (fieldPath: string) => ConfidenceClass | undefined,
): SourceConfidenceResult | undefined {
  const base = sourceBaseConfidence(source, recordKind, resolveInput)
  if (!base) return undefined
  const lowering = source.lowerConfidence
  if (!lowering) return { confidence: base, base }
  if (confidenceRank(lowering.to) > confidenceRank(base)) return undefined
  return { confidence: lowering.to, base, reason: lowering.reason }
}

/** Derived confidence of one field of a record, with its supporting sources and any lowering reasons. */
export interface FieldConfidence<S extends ConfidenceSourceLike = ConfidenceSourceLike> {
  confidence: ConfidenceClass
  base: ConfidenceClass
  sources: S[]
  reasons: string[]
  derivedFrom?: string[] | undefined
}

/** Whether source `fields` entry `covered` matches `fieldPath` (exact match or ancestor path). */
const fieldMatches = (fieldPath: string, covered: string) =>
  fieldPath === covered || fieldPath.startsWith(`${covered}.`)

/** Selects the most specific sources covering `fieldPath` (longest matching explicit prefix, else catch-all sources). */
function matchingSources<S extends ConfidenceSourceLike>(
  sources: readonly S[],
  fieldPath: string,
): { source: S; index: number }[] {
  let bestLength = 0
  const explicit: { source: S; index: number; len: number }[] = []
  const catchAll: { source: S; index: number }[] = []
  sources.forEach((source, index) => {
    if (!source.fields) {
      catchAll.push({ source, index })
      return
    }
    let longest = 0
    for (const f of source.fields) {
      if (fieldMatches(fieldPath, f) && f.length > longest) longest = f.length
    }
    if (longest > 0) {
      explicit.push({ source, index, len: longest })
      if (longest > bestLength) bestLength = longest
    }
  })
  if (explicit.length > 0) {
    return explicit
      .filter((e) => e.len === bestLength)
      .map(({ source, index }) => ({ source, index }))
  }
  return catchAll
}

function resolveMatchedSource<S extends ConfidenceSourceLike>(
  provenance: { kind: ProvenanceKind; sources: readonly S[] },
  match: { source: S; index: number },
  visitingSources: ReadonlySet<number>,
): { derived?: SourceConfidenceResult; cycle?: boolean } {
  if (visitingSources.has(match.index)) return { cycle: true }
  const nextVisiting = new Set(visitingSources)
  nextVisiting.add(match.index)
  let cycleHit = false
  const derived = sourceConfidence(match.source, provenance.kind, (dep) => {
    const sub = deriveField(provenance, dep, nextVisiting)
    if (sub.cycle) cycleHit = true
    return sub.result?.confidence
  })
  if (cycleHit) return { cycle: true }
  return derived ? { derived } : {}
}

function appendUnique(list: string[], items: readonly (string | undefined)[]) {
  for (const item of items) {
    if (item && !list.includes(item)) list.push(item)
  }
}

/** Internal resolution state tracking active source indices to detect `derivedFrom` cycles. */
function deriveField<S extends ConfidenceSourceLike>(
  provenance: { kind: ProvenanceKind; sources: readonly S[] },
  fieldPath: string,
  visitingSources: ReadonlySet<number>,
): { result?: FieldConfidence<S>; cycle?: boolean } {
  const matched = matchingSources(provenance.sources, fieldPath)
  if (matched.length === 0) return {}
  const bases: ConfidenceClass[] = []
  const finals: ConfidenceClass[] = []
  const reasons: string[] = []
  const derivedFrom: string[] = []
  for (const match of matched) {
    const resolved = resolveMatchedSource(provenance, match, visitingSources)
    if (resolved.cycle) return { cycle: true }
    if (!resolved.derived) return {}
    bases.push(resolved.derived.base)
    finals.push(resolved.derived.confidence)
    appendUnique(reasons, [resolved.derived.reason])
    appendUnique(derivedFrom, match.source.derivedFrom ?? [])
  }
  const confidence = lowestConfidence(finals)
  const base = lowestConfidence(bases)
  if (!confidence || !base) return {}
  return {
    result: {
      confidence,
      base,
      sources: matched.map((m) => m.source),
      reasons,
      ...(derivedFrom.length > 0 && { derivedFrom }),
    },
  }
}

/**
 * Derives the confidence class for `fieldPath` from `provenance`, returning `undefined` when no
 * source covers the field, when a source lacks the provenance needed to derive a class, when a
 * source attempts to raise its class, or when `derivedFrom` forms a cycle.
 */
export function fieldConfidence<S extends ConfidenceSourceLike>(
  provenance: ConfidenceProvenanceLike<S> | undefined,
  fieldPath: string,
): FieldConfidence<S> | undefined {
  if (!provenance) return undefined
  return deriveField(provenance, fieldPath, new Set()).result
}

/**
 * Derives the confidence class for every path in `paths`, returning a map of derived fields and a
 * list of paths whose confidence could not be derived.
 */
export function recordFieldConfidences<S extends ConfidenceSourceLike>(
  provenance: ConfidenceProvenanceLike<S> | undefined,
  paths: readonly string[],
): { fields: Map<string, FieldConfidence<S>>; unresolved: string[] } {
  const fields = new Map<string, FieldConfidence<S>>()
  const unresolved: string[] = []
  for (const path of paths) {
    const derived = fieldConfidence(provenance, path)
    if (derived) fields.set(path, derived)
    else unresolved.push(path)
  }
  return { fields, unresolved }
}

/** One validation problem found while checking provenance confidence derivation. */
export interface ProvenanceConfidenceIssue {
  path: (string | number)[]
  message: string
}

function derivedBasisIssue(
  source: ConfidenceSourceLike,
  index: number,
): ProvenanceConfidenceIssue | undefined {
  if (source.derivedFrom || source.origin || source.method) return undefined
  return {
    path: ['sources', index],
    message:
      'a derived or computed source needs derivedFrom, origin or method to derive its confidence class',
  }
}

const MISSING_BASIS_BY_KIND: Record<
  ProvenanceKind,
  (source: ConfidenceSourceLike, index: number) => ProvenanceConfidenceIssue | undefined
> = {
  published: (source, index) =>
    source.origin
      ? undefined
      : {
          path: ['sources', index, 'origin'],
          message: 'a published source needs an origin to derive its confidence class',
        },
  measured: (source, index) =>
    source.method
      ? undefined
      : {
          path: ['sources', index, 'method'],
          message: 'a measured source needs a measurement method to derive its confidence class',
        },
  derived: derivedBasisIssue,
  computed: derivedBasisIssue,
  fitted: (source, index) =>
    source.origin || source.method
      ? undefined
      : {
          path: ['sources', index],
          message:
            'a fitted source needs an origin or measurement method to derive its confidence class',
        },
}

function missingBasisIssue(
  source: ConfidenceSourceLike,
  kind: ProvenanceKind,
  index: number,
): ProvenanceConfidenceIssue | undefined {
  return MISSING_BASIS_BY_KIND[kind](source, index)
}

function validateSourceConfidence(
  provenance: ConfidenceProvenanceLike,
  source: ConfidenceSourceLike,
  index: number,
  issues: ProvenanceConfidenceIssue[],
) {
  const basisIssue = missingBasisIssue(source, source.kind ?? provenance.kind, index)
  if (basisIssue) {
    issues.push(basisIssue)
    return
  }
  const visiting = new Set<number>([index])
  let depFailed = false
  const resolveInput = (dep: string): ConfidenceClass | undefined => {
    const sub = deriveField(provenance, dep, visiting)
    if (sub.cycle) {
      depFailed = true
      issues.push({
        path: ['sources', index, 'derivedFrom'],
        message: `circular derivedFrom reference at "${dep}"`,
      })
      return undefined
    }
    if (!sub.result) {
      depFailed = true
      issues.push({
        path: ['sources', index, 'derivedFrom'],
        message: `derivedFrom field "${dep}" has no derivable confidence class`,
      })
      return undefined
    }
    return sub.result.confidence
  }
  const base = sourceBaseConfidence(source, provenance.kind, resolveInput)
  if (!base) {
    if (!depFailed) {
      issues.push({
        path: ['sources', index],
        message: 'confidence class cannot be derived from this source',
      })
    }
    return
  }
  if (source.lowerConfidence && confidenceRank(source.lowerConfidence.to) > confidenceRank(base)) {
    issues.push({
      path: ['sources', index, 'lowerConfidence', 'to'],
      message: `cannot raise confidence class from ${base} to ${source.lowerConfidence.to}`,
    })
  }
}

/**
 * Validates that every source in `provenance` can derive a confidence class (including resolving
 * `derivedFrom` paths with cycle detection) and that no `lowerConfidence` raises above its base.
 */
export function validateProvenanceConfidence(
  provenance: ConfidenceProvenanceLike,
): ProvenanceConfidenceIssue[] {
  const issues: ProvenanceConfidenceIssue[] = []
  provenance.sources.forEach((source, index) => {
    validateSourceConfidence(provenance, source, index, issues)
  })
  return issues
}
