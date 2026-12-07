import {
  type ConfidenceOptions,
  type ConfidenceSourceLike,
  fieldConfidence,
  fold,
  type Manufacturer,
  type Provenance,
  parseRef,
  validateProvenanceConfidence,
} from '@rangefoundry/schema'
import { isObject } from './json-object.ts'
import type { LocatedPublishedLoads } from './published-loads.ts'
import type { Bundle } from './records.ts'

const legalSuffixes = new Set([
  'co',
  'company',
  'inc',
  'llc',
  'ltd',
  'limited',
  'gmbh',
  'ag',
  'sa',
  'as',
  'ab',
  'oy',
  'se',
  'corp',
  'corporation',
  'jsc',
])

const industrySuffixes = new Set([
  'powder',
  'powders',
  'bullets',
  'bullet',
  'ammunition',
  'manufacturing',
  'precision',
  'world class powders',
  'group',
])

// Normalizes a company or publisher name and strips trailing legal-entity suffixes.
function stripLegalForm(name: string): string {
  const tokens = fold(name)
    .toLowerCase()
    .replaceAll(/[®™]/g, '')
    .replaceAll(/[^a-z0-9&]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  while (tokens.length > 1) {
    const last = tokens.at(-1)
    const prev = tokens.at(-2)
    if (!last) break
    if (tokens.length > 2 && ((prev === 'a' && last === 's') || (prev === 's' && last === 'a'))) {
      tokens.splice(-2, 2)
      continue
    }
    if (legalSuffixes.has(last)) {
      tokens.pop()
      continue
    }
    break
  }
  return tokens.join(' ')
}

function hasIndustrySuffix(longer: string, shorter: string): boolean {
  return longer.startsWith(`${shorter} `) && industrySuffixes.has(longer.slice(shorter.length + 1))
}

/** Whether `publisher` names the same company as `company` (ignoring legal forms and industry suffixes). */
export function publisherMatchesCompany(publisher: string, company: string): boolean {
  const p = stripLegalForm(publisher)
  const c = stripLegalForm(company)
  if (!p || !c) return false
  return p === c || hasIndustrySuffix(p, c) || hasIndustrySuffix(c, p)
}

function manufacturerCompanies(maker: Manufacturer): string[] {
  return [
    maker.name,
    ...(maker.aliases ?? []),
    ...(maker.owner ? [maker.owner] : []),
    ...(maker.formerOwners ?? []),
  ]
}

function publisherMatchesManufacturer(publisher: string, maker: Manufacturer): boolean {
  return manufacturerCompanies(maker).some((company) => publisherMatchesCompany(publisher, company))
}

function stringField(record: object, key: string): string | undefined {
  if (!isObject(record) || !Object.hasOwn(record, key)) return undefined
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

const refId = (value: string | undefined) => (value ? (parseRef(value)?.id ?? value) : undefined)

const makerIdByDir: Record<string, (record: object) => string | undefined> = {
  manufacturers: (r) => stringField(r, 'id'),
  powders: (r) => stringField(r, 'manufacturer'),
  bullets: (r) => stringField(r, 'manufacturer'),
  primers: (r) => stringField(r, 'manufacturer'),
  cases: (r) => refId(stringField(r, 'manufacturer')),
  capacities: (r) => refId(stringField(r, 'caseManufacturer')),
}

function recordMakerId(dir: string, record: object): string | undefined {
  return Object.hasOwn(makerIdByDir, dir) ? makerIdByDir[dir]?.(record) : undefined
}

function burnRateChartMakers(
  record: object,
  manufacturers: ReadonlyMap<string, Manufacturer>,
): Manufacturer[] {
  const charts = (record as { burnRateCharts?: readonly { chart: { manufacturer: string } }[] })
    .burnRateCharts
  if (!charts) return []
  const out: Manufacturer[] = []
  for (const entry of charts) {
    const maker = manufacturers.get(entry.chart.manufacturer)
    if (maker) out.push(maker)
  }
  return out
}

function aliasMakers(
  record: object,
  manufacturers: ReadonlyMap<string, Manufacturer>,
): Manufacturer[] {
  const aliases = (record as { aliases?: readonly string[] }).aliases
  if (!aliases || aliases.length === 0) return []
  const foldedAliases = aliases.map((a) => fold(a).toLowerCase())
  const out: Manufacturer[] = []
  for (const maker of manufacturers.values()) {
    const prefix = `${fold(maker.name).toLowerCase()} `
    if (foldedAliases.some((a) => a.startsWith(prefix))) out.push(maker)
  }
  return out
}

function isPowderMakerSource(
  source: ConfidenceSourceLike,
  record: object,
  maker: Manufacturer,
  manufacturers: ReadonlyMap<string, Manufacturer>,
): boolean {
  const publisher = source.publisher
  if (!publisher) return false
  if (source.fields?.length === 1 && source.fields[0] === 'burnRateCharts') {
    return burnRateChartMakers(record, manufacturers).some((m) =>
      publisherMatchesManufacturer(publisher, m),
    )
  }
  if (source.fields?.length === 1 && source.fields[0] === 'aliases') {
    if (aliasMakers(record, manufacturers).some((m) => publisherMatchesManufacturer(publisher, m)))
      return true
  }
  return publisherMatchesManufacturer(publisher, maker)
}

/**
 * Builds `ConfidenceOptions` verifying that `origin: 'manufacturer'` sources on `record`
 * come from the record's own manufacturer or its confirmed owning/former owning company.
 */
export function recordConfidenceOptions(
  dir: string,
  record: object,
  manufacturers: ReadonlyMap<string, Manufacturer>,
): ConfidenceOptions | undefined {
  const makerId = recordMakerId(dir, record)
  if (!makerId) return dir === 'capacities' ? { isMakerSource: () => false } : undefined
  const maker = manufacturers.get(makerId)
  if (!maker) return { isMakerSource: () => false }
  return {
    isMakerSource: (source) => {
      if (dir === 'powders') return isPowderMakerSource(source, record, maker, manufacturers)
      return source.publisher ? publisherMatchesManufacturer(source.publisher, maker) : false
    },
  }
}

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

function checkPublishedFileConfidence({ folder, file }: LocatedPublishedLoads, errors: string[]) {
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
  for (const load of file.loads) {
    const source = provenance.sources[load.source ?? 0]
    if (!source) {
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
  for (const entry of published) checkPublishedFileConfidence(entry, errors)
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
