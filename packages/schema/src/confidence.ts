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
 * publication (handbook, magazine or equipment maker table), `public` publicly available sources
 * (such as open-licensed wikis, public-domain documents or public web pages; any stated license
 * goes in `license`), or `community` contributions.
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
  license?: string | undefined
  terms?: string | undefined
  origin?: SourceOrigin | undefined
  method?: MeasurementMethod | undefined
  derivedFrom?: readonly string[] | undefined
  lowerConfidence?: ConfidenceLowering | undefined
}

/** Context options for confidence derivation, such as checking a maker source against brand ownership. */
export interface ConfidenceOptions {
  /**
   * Returns whether an `origin: 'manufacturer'` source is published by the record's own maker or
   * its confirmed owning company. Returning `false` treats the source as `third-party` (`medium`
   * for published, `low` for fitted) so unmapped cross-company sources never read `high`.
   */
  isMakerSource?: ((source: ConfidenceSourceLike) => boolean) | undefined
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

function effectiveOrigin(
  source: ConfidenceSourceLike,
  options?: ConfidenceOptions,
): SourceOrigin | undefined {
  if (
    source.origin === 'manufacturer' &&
    options?.isMakerSource &&
    !options.isMakerSource(source)
  ) {
    return 'third-party'
  }
  return source.origin
}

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
  for (const path of new Set(derivedFrom)) {
    const resolved = resolveInput(path)
    if (!resolved) return undefined
    inputs.push(resolved)
  }
  return inputs
}

function derivedSourceConfidence(
  source: ConfidenceSourceLike,
  resolveInput?: (fieldPath: string) => ConfidenceClass | undefined,
  options?: ConfidenceOptions,
): ConfidenceClass | undefined {
  const inputs = source.derivedFrom ? resolvedDerivedInputs(source.derivedFrom, resolveInput) : []
  if (!inputs) return undefined
  const origin = effectiveOrigin(source, options)
  if (origin) inputs.push(highOrigins.has(origin) ? 'high' : 'medium')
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
  options?: ConfidenceOptions,
): ConfidenceClass | undefined {
  const kind = source.kind ?? recordKind
  if (kind === 'derived' || kind === 'computed') {
    return derivedSourceConfidence(source, resolveInput, options)
  }
  if (source.derivedFrom) return undefined
  const origin = effectiveOrigin(source, options)
  if (kind === 'published') return publishedConfidence(origin)
  if (kind === 'measured') return measuredConfidence(origin, source.method)
  return fittedConfidence(origin, source.method)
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
  options?: ConfidenceOptions,
): SourceConfidenceResult | undefined {
  return deriveSourceConfidence(source, recordKind, { resolveInput, options })
}

function deriveSourceConfidence(
  source: ConfidenceSourceLike,
  recordKind: ProvenanceKind,
  ctx: {
    resolveInput?: ((fieldPath: string) => ConfidenceClass | undefined) | undefined
    options?: ConfidenceOptions | undefined
    resolveIntrinsic?: ((fieldPath: string) => ConfidenceClass | undefined) | undefined
  },
): SourceConfidenceResult | undefined {
  const base = sourceBaseConfidence(source, recordKind, ctx.resolveInput, ctx.options)
  if (!base) return undefined
  const lowering = source.lowerConfidence
  if (!lowering) return { confidence: base, base }
  if (confidenceRank(lowering.to) > confidenceRank(base)) {
    if (ctx.options?.isMakerSource) {
      const intrinsic = sourceBaseConfidence(
        source,
        recordKind,
        ctx.resolveIntrinsic ?? ctx.resolveInput,
      )
      if (intrinsic && confidenceRank(lowering.to) <= confidenceRank(intrinsic)) {
        return { confidence: base, base, reason: lowering.reason }
      }
    }
    return undefined
  }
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

type SourceOutcome = { derived?: SourceConfidenceResult; cycle?: boolean }
type FieldOutcome<S extends ConfidenceSourceLike> = {
  result?: FieldConfidence<S>
  cycle?: boolean
}
type ResolveMemo<S extends ConfidenceSourceLike> = {
  sources: Map<number, SourceOutcome>
  fields: Map<string, FieldOutcome<S>>
  options?: ConfidenceOptions | undefined
}

const createMemo = <S extends ConfidenceSourceLike>(
  options?: ConfidenceOptions,
): ResolveMemo<S> => ({
  sources: new Map(),
  fields: new Map(),
  options,
})

function resolveMatchedSource<S extends ConfidenceSourceLike>(
  provenance: { kind: ProvenanceKind; sources: readonly S[] },
  match: { source: S; index: number },
  visitingSources: Set<number>,
  memo: ResolveMemo<S>,
): SourceOutcome {
  const cached = memo.sources.get(match.index)
  if (cached) return cached
  if (visitingSources.has(match.index)) return { cycle: true }
  visitingSources.add(match.index)
  let cycleHit = false
  let derived: SourceConfidenceResult | undefined
  try {
    const resolveIntrinsic = memo.options?.isMakerSource
      ? (dep: string) =>
          deriveField(provenance, dep, new Set(visitingSources), createMemo()).result?.confidence
      : undefined
    derived = deriveSourceConfidence(match.source, provenance.kind, {
      resolveInput: (dep) => {
        const sub = deriveField(provenance, dep, visitingSources, memo)
        if (sub.cycle) cycleHit = true
        return sub.result?.confidence
      },
      options: memo.options,
      resolveIntrinsic,
    })
  } finally {
    visitingSources.delete(match.index)
  }
  let outcome: SourceOutcome = {}
  if (cycleHit) outcome = { cycle: true }
  else if (derived) outcome = { derived }
  memo.sources.set(match.index, outcome)
  return outcome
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
  visitingSources: Set<number>,
  memo: ResolveMemo<S>,
): FieldOutcome<S> {
  const cached = memo.fields.get(fieldPath)
  if (cached) return cached
  const matched = matchingSources(provenance.sources, fieldPath)
  if (matched.length === 0) {
    memo.fields.set(fieldPath, {})
    return {}
  }
  const outcome = combineMatchedSources(provenance, matched, visitingSources, memo)
  memo.fields.set(fieldPath, outcome)
  return outcome
}

function combineMatchedSources<S extends ConfidenceSourceLike>(
  provenance: { kind: ProvenanceKind; sources: readonly S[] },
  matched: { source: S; index: number }[],
  visitingSources: Set<number>,
  memo: ResolveMemo<S>,
): FieldOutcome<S> {
  const bases: ConfidenceClass[] = []
  const finals: ConfidenceClass[] = []
  const reasons: string[] = []
  const derivedFrom: string[] = []
  for (const match of matched) {
    const resolved = resolveMatchedSource(provenance, match, visitingSources, memo)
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
  options?: ConfidenceOptions,
): FieldConfidence<S> | undefined {
  if (!provenance) return undefined
  return deriveField(provenance, fieldPath, new Set(), createMemo(options)).result
}

/**
 * Derives the confidence class for every path in `paths`, returning a map of derived fields and a
 * list of paths whose confidence could not be derived.
 */
export function recordFieldConfidences<S extends ConfidenceSourceLike>(
  provenance: ConfidenceProvenanceLike<S> | undefined,
  paths: readonly string[],
  options?: ConfidenceOptions,
): { fields: Map<string, FieldConfidence<S>>; unresolved: string[] } {
  const fields = new Map<string, FieldConfidence<S>>()
  const unresolved: string[] = []
  const memo = createMemo<S>(options)
  for (const path of paths) {
    const derived = provenance ? deriveField(provenance, path, new Set(), memo).result : undefined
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

const licenseRefPattern = /^LicenseRef-[A-Za-z0-9.+-]+$/

/** Refuses any project SPDX license on maker data (`origin: 'manufacturer'`); only `LicenseRef-<name>` with `terms` is allowed. */
export function makerLicenseIssue(
  source: Pick<ConfidenceSourceLike, 'origin' | 'license' | 'terms'>,
  path: (string | number)[],
): ProvenanceConfidenceIssue | undefined {
  if (source.origin !== 'manufacturer' || source.license === undefined) return undefined
  if (licenseRefPattern.test(source.license) && source.terms !== undefined) return undefined
  return {
    path,
    message:
      "maker data has no project license: only the maker's own terms, as LicenseRef-<name> with terms",
  }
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

type ValidationCtx = {
  provenance: ConfidenceProvenanceLike
  memo: ResolveMemo<ConfidenceSourceLike>
  issues: ProvenanceConfidenceIssue[]
}

function makeDepResolver(ctx: ValidationCtx, index: number, onFail: () => void) {
  const visiting = new Set<number>([index])
  return (dep: string): ConfidenceClass | undefined => {
    const sub = deriveField(ctx.provenance, dep, visiting, ctx.memo)
    if (sub.cycle) {
      onFail()
      ctx.issues.push({
        path: ['sources', index, 'derivedFrom'],
        message: `circular derivedFrom reference at "${dep}"`,
      })
      return undefined
    }
    if (!sub.result) {
      onFail()
      ctx.issues.push({
        path: ['sources', index, 'derivedFrom'],
        message: `derivedFrom field "${dep}" has no derivable confidence class`,
      })
      return undefined
    }
    return sub.result.confidence
  }
}

function validateSourceConfidence(ctx: ValidationCtx, source: ConfidenceSourceLike, index: number) {
  const effectiveKind = source.kind ?? ctx.provenance.kind
  if (source.derivedFrom && effectiveKind !== 'derived' && effectiveKind !== 'computed') {
    ctx.issues.push({
      path: ['sources', index, 'derivedFrom'],
      message: 'derivedFrom is only valid on derived or computed sources',
    })
    return
  }
  const basisIssue = missingBasisIssue(source, effectiveKind, index)
  if (basisIssue) {
    ctx.issues.push(basisIssue)
    return
  }
  let depFailed = false
  const base = sourceBaseConfidence(
    source,
    ctx.provenance.kind,
    makeDepResolver(ctx, index, () => {
      depFailed = true
    }),
  )
  if (!base) {
    if (!depFailed) {
      ctx.issues.push({
        path: ['sources', index],
        message: 'confidence class cannot be derived from this source',
      })
    }
    return
  }
  if (source.lowerConfidence && confidenceRank(source.lowerConfidence.to) > confidenceRank(base)) {
    ctx.issues.push({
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
  const ctx: ValidationCtx = { provenance, memo: createMemo(), issues: [] }
  provenance.sources.forEach((source, index) => {
    const licenseIssue = makerLicenseIssue(source, ['sources', index, 'license'])
    if (licenseIssue) ctx.issues.push(licenseIssue)
    validateSourceConfidence(ctx, source, index)
  })
  return ctx.issues
}
