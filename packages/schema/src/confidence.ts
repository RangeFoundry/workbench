import type { Provenance, Source } from './provenance.ts'

/** How far a value can be trusted, from where it comes from: `high`, `medium` or `low`. */
export type ConfidenceClass = 'high' | 'medium' | 'low'

const rank: Record<ConfidenceClass, number> = { low: 0, medium: 1, high: 2 }

/** The lowest of `classes`; none for an empty list. A value derived from others takes at most the lowest of its inputs. */
export function lowestConfidence(classes: readonly ConfidenceClass[]): ConfidenceClass | undefined {
  return classes.reduce<ConfidenceClass | undefined>(
    (low, c) => (low === undefined || rank[c] < rank[low] ? c : low),
    undefined,
  )
}

/** Whether `a` is below `b`. */
export const isBelow = (a: ConfidenceClass, b: ConfidenceClass): boolean => rank[a] < rank[b]

/** Whether a `manufacturer` source is the maker of the record's component: its publisher is the maker's name `maker` or starts with it as a whole word, ignoring case. */
function byMaker(source: Pick<Source, 'origin' | 'publisher'>, maker: string | undefined) {
  const publisher = source.publisher?.toLowerCase()
  const name = maker?.toLowerCase()
  if (source.origin !== 'manufacturer' || !publisher || !name || !publisher.startsWith(name)) return false
  const next = publisher.charAt(name.length)
  return next === '' || !/[\p{L}\p{N}]/u.test(next)
}

/**
 * The class a source's kind and origin give, before its `lowered`: published or measured by the
 * maker of the component or by a standards body is `high`; published or measured by anyone else (a
 * maker's source on another maker's component too), or with no origin stated, is `medium`;
 * derived, computed and fitted values are `medium`, never above a published input. `recordKind` is
 * the provenance kind of the record, the kind of a source without its own; `maker` is the name of
 * the record's manufacturer.
 */
export function statedConfidence(
  source: Pick<Source, 'kind' | 'origin' | 'publisher'>,
  recordKind: Provenance['kind'],
  maker?: string,
): ConfidenceClass {
  const kind = source.kind ?? recordKind
  if (kind !== 'published' && kind !== 'measured') return 'medium'
  return source.origin === 'standard' || byMaker(source, maker) ? 'high' : 'medium'
}

/** The class of the values `source` supports: {@link statedConfidence}, lowered by its `lowered`. */
export function sourceConfidence(
  source: Pick<Source, 'kind' | 'origin' | 'publisher' | 'lowered'>,
  recordKind: Provenance['kind'],
  maker?: string,
): ConfidenceClass {
  const stated = statedConfidence(source, recordKind, maker)
  return source.lowered && isBelow(source.lowered.class, stated) ? source.lowered.class : stated
}

/** The sources that support the value at the dot path `path`: those whose `fields` name it, a path above it or, for a group of values, a path below it, and those without `fields`, which support every value. */
export function supportingSources(provenance: Provenance, path: string): Source[] {
  return provenance.sources.filter(
    (s) => !s.fields || s.fields.some((f) => path === f || path.startsWith(`${f}.`) || f.startsWith(`${path}.`)),
  )
}

/** A value's class and the sources it rests on, the lowest first. */
export interface ValueConfidence {
  class: ConfidenceClass
  sources: Source[]
}

/** The class of the value at `path`: the lowest of its supporting sources; none where no source supports it, so its class cannot be derived. `maker` is the name of the record's manufacturer. */
export function valueConfidence(
  record: { provenance?: Provenance | undefined },
  path: string,
  maker?: string,
): ValueConfidence | undefined {
  const { provenance } = record
  if (!provenance) return undefined
  const classed = supportingSources(provenance, path).map((s) => ({
    s,
    c: sourceConfidence(s, provenance.kind, maker),
  }))
  const lowest = lowestConfidence(classed.map(({ c }) => c))
  if (lowest === undefined) return undefined
  return {
    class: lowest,
    sources: classed.toSorted((a, b) => rank[a.c] - rank[b.c]).map(({ s }) => s),
  }
}

/** Keys that name a record or describe its source rather than hold a value. */
const notValues = new Set(['id', 'origin', 'provenance', 'basedOn', 'basedOnRevision'])

const hasNumber = (v: unknown): boolean =>
  typeof v === 'number' || (typeof v === 'object' && v !== null && Object.values(v).some(hasNumber))

function collect(value: unknown, path: string, out: string[]) {
  const isQuantity = typeof value === 'object' && value !== null && !Array.isArray(value) && 'value' in value
  if (typeof value !== 'object' || value === null || Array.isArray(value) || isQuantity) {
    if (hasNumber(value)) out.push(path)
    return
  }
  for (const [key, child] of Object.entries(value)) collect(child, `${path}.${key}`, out)
}

/** Dot paths of the values of a bullet, powder, cartridge or case capacity record: each leaf that holds a number, a quantity (`{ value }`) or an array counting as one. */
export function valuePaths(record: object): string[] {
  const out: string[] = []
  for (const [key, value] of Object.entries(record)) if (!notValues.has(key)) collect(value, key, out)
  return out
}

/** The source that marks a record's length as an estimate (kind computed, naming the length and not the mass), if one does. */
export const lengthEstimate = (record: { provenance?: Provenance | undefined }): Source | undefined =>
  record.provenance?.sources.find(
    // one covering the mass, or the whole record, computes the record rather than estimating the length from it
    (s) =>
      (s.kind ?? record.provenance?.kind) === 'computed' && s.fields?.includes('length') && !s.fields.includes('mass'),
  )

/**
 * The class of a whole record: the lowest class of its values, `low` where its length is an
 * estimate, and for a record without number values the lowest class of its sources; none without
 * provenance. `maker` is the name of the record's manufacturer.
 */
export function recordClass(
  record: { provenance?: Provenance | undefined },
  maker?: string,
): ConfidenceClass | undefined {
  const { provenance } = record
  if (!provenance) return undefined
  const classes = valuePaths(record).map((path) =>
    path === 'length' && lengthEstimate(record) ? 'low' : valueConfidence(record, path, maker)?.class,
  )
  const values = classes.filter((c): c is ConfidenceClass => c !== undefined)
  // sources decide only a record with no number value to classify; numbers without a class leave it unclassed
  return lowestConfidence(
    classes.length === 0 ? provenance.sources.map((s) => sourceConfidence(s, provenance.kind, maker)) : values,
  )
}
