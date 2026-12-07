import {
  fieldConfidence,
  type Manufacturer,
  type Provenance,
  publisherMatchesCompany,
  recordConfidenceOptions,
  sourceConfidence,
  validateProvenanceConfidence,
} from '@rangefoundry/schema'
import { isObject } from './json-object.ts'
import type { LocatedPublishedLoads } from './published-loads.ts'
import type { Bundle } from './records.ts'

export { publisherMatchesCompany, recordConfidenceOptions }

/** Value counts per derived confidence class for one record kind or a bundle. */
export interface ConfidenceCounts {
  high: number
  medium: number
  low: number
  total: number
}

/** Non-data identity, reference and internal metadata keys excluded from confidence checks. */
const nonDataKeys = new Set([
  'id',
  'origin',
  'manufacturer',
  'productNumber',
  'headstamp',
  'name',
  'productLine',
  'caliber',
  'cartridge',
  'note',
  'nameOnly',
  'provenance',
  'federation',
  'photoSearch',
  'retired',
  'verification',
  'exceptions',
])

const missing = Symbol('missing')

/** Value at dot path `path` of `record`, or `missing` when any segment is absent. */
function valueAt(record: unknown, path: string): unknown {
  let node: unknown = record
  for (const key of path.split('.')) {
    if (!isObject(node) || !Object.hasOwn(node, key) || node[key] === undefined) return missing
    node = node[key]
  }
  return node
}

/** Walks leaf data paths: quantity objects (`{ value, raw }`) and arrays count as one leaf. */
function leaves(value: unknown, path: string, out: string[]) {
  if (!isObject(value) || Array.isArray(value) || 'value' in value) {
    out.push(path)
    return
  }
  for (const [key, child] of Object.entries(value)) {
    if (child !== undefined) leaves(child, path ? `${path}.${key}` : key, out)
  }
}

function targetFaceEventPaths(events: unknown[]): string[] {
  const seen = new Set<string>()
  for (const entry of events) {
    if (!isObject(entry)) continue
    for (const [ek, ev] of Object.entries(entry)) {
      if (ev !== undefined && ek !== 'id' && ek !== 'federation') seen.add(`events.${ek}`)
    }
  }
  return [...seen]
}

/**
 * Data field dot paths of `record` of record directory kind `kind` that must derive a confidence
 * class. On `target-faces`, `events[]` item properties are walked as `events.<prop>` (excluding
 * `events.id` and `events.federation`).
 */
export function recordDataPaths(kind: string, record: object): string[] {
  const paths: string[] = []
  for (const [key, value] of Object.entries(record)) {
    if (value === undefined || nonDataKeys.has(key)) continue
    if (kind === 'target-faces' && key === 'events' && Array.isArray(value)) {
      paths.push(...targetFaceEventPaths(value))
      continue
    }
    leaves(value, key, paths)
  }
  return paths
}

// Counts each cartridge values[] entry separately so per-kind totals match individual numbers.
function recordValuePaths(kind: string, record: object): string[] {
  const paths = recordDataPaths(kind, record)
  if (kind !== 'cartridges') return paths
  const values = (record as { values?: unknown[] }).values
  if (!Array.isArray(values)) return paths
  const expanded: string[] = []
  for (const p of paths) {
    if (p === 'values') {
      for (const _ of values) expanded.push('values')
    } else {
      expanded.push(p)
    }
  }
  return expanded
}

type Sourced = { id: string; provenance?: Provenance | undefined }

const bundleEntries = (bundle: Bundle): readonly (readonly [string, readonly Sourced[]])[] => [
  ['cartridges', bundle.cartridges],
  ['caliber-classes', bundle.caliberClasses],
  ['manufacturers', bundle.manufacturers],
  ['powders', bundle.powders],
  ['primers', bundle.primers],
  ['bullets', bundle.bullets],
  ['cases', bundle.cases],
  ['capacities', bundle.capacities],
  ['loads', bundle.loads],
  ['chrono', bundle.chronoSessions],
  ['firings', bundle.firings],
  ['range', bundle.rangeFirings],
  ['target-faces', bundle.targetFaces],
  ['federations', bundle.federations],
  ['disciplines', bundle.disciplines],
  ['target-mappings', bundle.targetMappings],
  ['event-types', bundle.eventTypes ?? []],
]

function checkDerivedFromPaths(
  where: string,
  record: Sourced,
  provenance: Provenance,
  errors: string[],
) {
  for (const source of provenance.sources) {
    const label = source.title ?? source.entry ?? ''
    for (const dep of source.derivedFrom ?? []) {
      if (valueAt(record, dep) === missing) {
        errors.push(`${where}: source "${label}" derivedFrom missing field ${dep}`)
      }
    }
  }
}

/** Checks one record's provenance confidence derivation, `derivedFrom` field existence and every data field. */
function checkRecordConfidence(
  dir: string,
  record: Sourced,
  manufacturers: ReadonlyMap<string, Manufacturer>,
  errors: string[],
) {
  const where = `${dir}/${record.id}.json`
  const paths = recordDataPaths(dir, record)
  const { provenance } = record
  if (!provenance) {
    if (paths.length > 0)
      errors.push(`${where}: field ${paths[0]} has no derivable confidence class`)
    return
  }
  const issues = validateProvenanceConfidence(provenance)
  for (const issue of issues) {
    errors.push(`${where}: provenance.${issue.path.join('.')}: ${issue.message}`)
  }
  checkDerivedFromPaths(where, record, provenance, errors)
  if (issues.length > 0) return
  const options = recordConfidenceOptions(dir, record, manufacturers)
  for (const path of paths) {
    if (!fieldConfidence(provenance, path, options)) {
      errors.push(`${where}: field ${path} has no derivable confidence class`)
    }
  }
}

function checkPublishedFileConfidence(
  { folder, file }: LocatedPublishedLoads,
  manufacturers: ReadonlyMap<string, Manufacturer>,
  errors: string[],
) {
  const where = `loads/${folder}/${file.id}.json`
  const { provenance } = file
  if (!provenance) {
    if (file.loads.length > 0) errors.push(`${where}: missing provenance`)
    return
  }
  const issues = validateProvenanceConfidence(provenance)
  for (const issue of issues) {
    errors.push(`${where}: provenance.${issue.path.join('.')}: ${issue.message}`)
  }
  if (issues.length > 0) return
  const options = recordConfidenceOptions('publishedLoads', file, manufacturers)
  for (const load of file.loads) {
    const source = provenance.sources[load.source ?? 0]
    if (!source || !sourceConfidence(source, provenance.kind, undefined, options)) {
      errors.push(`${where}: load ${load.id}: no derivable confidence class`)
    }
  }
}

/**
 * Checks that every data field of every record in `bundle` and every load in `published` derives
 * a confidence class (`high`, `medium` or `low`), that `derivedFrom` paths exist on their record,
 * and that no source attempts to raise its class.
 */
export function checkConfidence(
  bundle: Bundle,
  published: readonly LocatedPublishedLoads[] = [],
): string[] {
  const errors: string[] = []
  const manufacturers = new Map(bundle.manufacturers.map((m) => [m.id, m]))
  for (const [dir, records] of bundleEntries(bundle)) {
    for (const record of records) checkRecordConfidence(dir, record, manufacturers, errors)
  }
  for (const entry of published) checkPublishedFileConfidence(entry, manufacturers, errors)
  return errors
}

const emptyCounts = (): ConfidenceCounts => ({ high: 0, medium: 0, low: 0, total: 0 })

function countRecordConfidence(
  dir: string,
  record: Sourced,
  manufacturers: ReadonlyMap<string, Manufacturer>,
  counts: ConfidenceCounts,
) {
  const options = recordConfidenceOptions(dir, record, manufacturers)
  for (const path of recordValuePaths(dir, record)) {
    const derived = fieldConfidence(record.provenance, path, options)
    if (!derived) continue
    counts[derived.confidence] += 1
    counts.total += 1
  }
}

/** Counts derived values per confidence class for each record kind in `bundle`. */
export function countConfidenceByKind(bundle: Bundle): Record<string, ConfidenceCounts> {
  const byKind: Record<string, ConfidenceCounts> = {}
  const manufacturers = new Map(bundle.manufacturers.map((m) => [m.id, m]))
  for (const [dir, records] of bundleEntries(bundle)) {
    if (records.length === 0) continue
    const counts = emptyCounts()
    for (const record of records) countRecordConfidence(dir, record, manufacturers, counts)
    byKind[dir] = counts
  }
  return byKind
}
