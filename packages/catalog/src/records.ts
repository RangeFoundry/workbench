import type {
  Bullet,
  CaliberClass,
  Cartridge,
  CatalogueCase,
  CatalogueCaseCapacity,
  CatalogueLoad,
  CatalogueSession,
  Discipline,
  EventType,
  Federation,
  FiringSeries,
  LoadTables,
  Manufacturer,
  Powder,
  Primer,
  Provenance,
  RangeFirings,
  TargetFace,
  TargetMapping,
} from '@rangefoundry/schema'
import { compositionBase, parseRef } from '@rangefoundry/schema'
import { checkCaliberClasses } from './caliber-classes.ts'
import { checkConfidence } from './confidence.ts'
import { checkCoverage, type FieldClassKind } from './coverage.ts'
import { checkEventTypes } from './event-types.ts'
import { checkFederations } from './federations.ts'
import { checkFittedSources } from './load-tables.ts'
import { checkNames, type LocatedFinding } from './names.ts'
import { checkBullet, checkCapacity, checkCase, checkChronoSession, checkPowder, checkSpec } from './plausibility.ts'
import { checkPublishedLoadPlausibility, checkPublishedLoads, type LocatedPublishedLoads } from './published-loads.ts'
import {
  checkCartridgeReferences,
  checkDefaultCapacityReferences,
  checkLoadCapacityReferences,
  checkLoadCaseReferences,
  checkLoadComponentReferences,
  checkLoadPrimerReferences,
  checkLoadReferences,
  checkLoadSessionReferences,
  checkManufacturerReferences,
  recordIds,
} from './references.ts'

/** The records of a records root, one array per kind. */
export type Bundle = {
  cartridges: Cartridge[]
  caliberClasses: CaliberClass[]
  manufacturers: Manufacturer[]
  powders: Powder[]
  primers: Primer[]
  bullets: Bullet[]
  cases: CatalogueCase[]
  capacities: CatalogueCaseCapacity[]
  loads: CatalogueLoad[]
  chronoSessions: CatalogueSession[]
  firings: FiringSeries[]
  rangeFirings: RangeFirings[]
  targetFaces: TargetFace[]
  federations: Federation[]
  disciplines: Discipline[]
  targetMappings: TargetMapping[]
  /** Event types of competitions (`records/event-types/`); absent: none. */
  eventTypes?: EventType[] | undefined
}

/** A value may appear once per side, symbol and variant. */
function checkSpecValues(spec: Cartridge, errors: string[]) {
  const seen = new Set<string>()
  for (const value of spec.values) {
    const key = `${value.side ?? '-'} ${value.symbol} ${value.variant ?? '-'}`
    if (seen.has(key)) errors.push(`cartridges/${spec.id}.json: duplicate value ${key}`)
    seen.add(key)
  }
}

/** Every plausibility finding of the sheet is in its `exceptions`, and every exception still occurs. */
function applyExceptions(spec: Cartridge, errors: string[]) {
  const where = `cartridges/${spec.id}.json`
  const findings = checkSpec(spec)
  const acknowledged = new Set(spec.exceptions?.map((e) => e.finding))
  for (const finding of findings) {
    if (!acknowledged.has(finding.finding)) {
      errors.push(`${where}: ${finding.finding}: ${finding.message}`)
    }
  }
  const found = new Set(findings.map((f) => f.finding))
  for (const exception of spec.exceptions ?? []) {
    if (!found.has(exception.finding)) {
      errors.push(`${where}: exception "${exception.finding}" no longer applies; remove it`)
    }
  }
}

/** A record a source may support. */
type Sourced = { id: string; provenance?: Provenance | undefined }

/** Each value of a bullet, powder, cartridge, case and case capacity has a derivable confidence class (`checkConfidence`); a capacity's maker is its case's. */
function checkConfidenceClasses(bundle: Bundle, errors: string[]) {
  const makers = new Map(bundle.manufacturers.map((m) => [m.id, m.name]))
  // a case and a capacity name their maker by reference (`catalogue:<id>`)
  const makerOf = (id: string | undefined) => (id === undefined ? undefined : makers.get(parseRef(id)?.id ?? id))
  for (const [dir, records] of [
    ['bullets', bundle.bullets],
    ['powders', bundle.powders],
    ['cartridges', bundle.cartridges],
    ['cases', bundle.cases],
  ] as const)
    for (const record of records) {
      const maker = makerOf('manufacturer' in record ? record.manufacturer : undefined)
      for (const error of checkConfidence(record, maker)) errors.push(`${dir}/${record.id}.json: ${error}`)
    }
  for (const record of bundle.capacities)
    for (const error of checkConfidence(record, makerOf(record.caseManufacturer)))
      errors.push(`capacities/${record.id}.json: ${error}`)
}

/** Each powder with a composition carries the base the composition gives ({@link compositionBase}). */
function checkPropellantBases(bundle: Bundle, errors: string[]) {
  for (const p of bundle.powders) {
    const base = compositionBase(p)
    if (base !== undefined && p.propellantBase !== base)
      errors.push(
        `powders/${p.id}.json: propellantBase is ${p.propellantBase ?? 'unset'}, its composition makes it ${base} base`,
      )
  }
}

/** Every field of the source-backed kinds that needs a source has one, bullets, powders and manufacturers by their field classes; the third-party kinds have provenance. */
function checkSourceCoverage(bundle: Bundle, errors: string[]) {
  const check = (dir: string, records: readonly Sourced[], kind?: FieldClassKind) => {
    for (const record of records) {
      for (const error of checkCoverage(record, kind)) errors.push(`${dir}/${record.id}.json: ${error}`)
    }
  }
  check('manufacturers', bundle.manufacturers, 'manufacturer')
  check('powders', bundle.powders, 'powder')
  check('bullets', bundle.bullets, 'bullet')
  for (const [dir, records] of [
    ['caliber-classes', bundle.caliberClasses],
    ['primers', bundle.primers],
    ['cases', bundle.cases],
    ['capacities', bundle.capacities],
    ['federations', bundle.federations],
    ['disciplines', bundle.disciplines],
    ['target-mappings', bundle.targetMappings],
    ['event-types', bundle.eventTypes ?? []],
  ] as const)
    check(dir, records)
  // permanent rule: these kinds hold third-party data and need provenance; chrono sessions need provenance too
  for (const [dir, records] of [
    ['cartridges', bundle.cartridges],
    ['loads', bundle.loads],
    ['chrono', bundle.chronoSessions],
    ['firings', bundle.firings],
    ['range', bundle.rangeFirings],
    ['target-faces', bundle.targetFaces],
  ] as const) {
    for (const record of records) if (!record.provenance) errors.push(`${dir}/${record.id}.json: needs provenance`)
  }
}

/** The same round number of the same report (its one source, by sha256) in two range records is a copy error, as a round belongs to one projectile. */
function checkRangeRounds(records: RangeFirings[], errors: string[]) {
  const roundOwner = new Map<string, string>()
  for (const r of records) {
    const report = r.provenance?.sources[0]?.sha256
    if (!report) continue
    for (const { label: round } of r.rounds) {
      // The base round number: a split reduction "(a)" or a yaw-card mark "*" is part of one round.
      const key = `${report} ${round.replace(/\(.\)|\*/g, '')}`
      const owner = roundOwner.get(key)
      if (owner && owner !== r.id) {
        errors.push(`range/${r.id}.json: round ${round} is also in ${owner}`)
      } else roundOwner.set(key, r.id)
    }
  }
}

/** The findings of the record `<dir>/<id>.json`. */
const located = (dir: string, id: string, findings: { finding: string; message: string }[]) =>
  findings.map((f) => ({ file: `${dir}/${id}.json`, ...f }))

/** A finding as one line with its record file. */
const findingLine = (f: LocatedFinding) => `${f.file}: ${f.finding}: ${f.message}`

/** The plausibility findings of the powders. */
const powderFindings = (bundle: Bundle) => bundle.powders.flatMap((p) => located('powders', p.id, checkPowder(p)))

/** The plausibility findings of the bullets. */
const bulletFindings = (bundle: Bundle) => bundle.bullets.flatMap((b) => located('bullets', b.id, checkBullet(b)))

/** The plausibility findings of the published loads, each with its load id. */
const publishedWarnings = (published: LocatedPublishedLoads[], cartridges: Map<string, Cartridge>) =>
  published.flatMap(({ folder, file }) =>
    checkPublishedLoadPlausibility(file, cartridges.get(folder)).map(
      (f) => `loads/${folder}/${file.id}.json: loads ${f.load}: ${f.finding}: ${f.message}`,
    ),
  )

/** The findings of duplicate names, cases, capacities, powders and sessions; each is an error. With `dataSet`, names and powders are left out. */
function collectFindings(bundle: Bundle, cartridges: Map<string, Cartridge>, dataSet: boolean): LocatedFinding[] {
  const cartridgeOf = (ref: string) => cartridges.get(parseRef(ref)?.id ?? ref)
  return [
    ...(dataSet ? [] : checkNames(bundle)),
    ...bundle.capacities.flatMap((c) => located('capacities', c.id, checkCapacity(c, cartridgeOf(c.cartridge)))),
    ...bundle.cases.flatMap((c) => located('cases', c.id, checkCase(c, cartridgeOf(c.cartridge)))),
    ...(dataSet ? [] : powderFindings(bundle)),
    ...bundle.chronoSessions.flatMap((s) => located('chrono', s.id, checkChronoSession(s))),
  ]
}

/** The references between records: cartridges, manufacturers, range rounds, loads and their parts. */
function checkReferences(
  bundle: Bundle,
  ids: ReturnType<typeof recordIds>,
  loadTables: LoadTables | undefined,
  errors: string[],
) {
  checkCartridgeReferences(bundle, ids, errors)
  checkManufacturerReferences(bundle, loadTables, ids, errors)
  checkRangeRounds(bundle.rangeFirings, errors)
  checkLoadReferences(bundle, ids, errors)
  checkLoadComponentReferences(bundle, errors)
  checkLoadPrimerReferences(bundle, errors)
  checkLoadCapacityReferences(bundle, errors)
  checkLoadCaseReferences(bundle, ids, errors)
  checkLoadSessionReferences(bundle, errors)
}

/** What the checks of {@link checkRecords} take: the records, the published load files and the load tables. */
export type RecordsRead = {
  bundle: Bundle
  published: LocatedPublishedLoads[]
  /** Absent when no records root has a `load-tables.json`, as in the public catalog. */
  loadTables: LoadTables | undefined
  /** Whether the records come from one root, so a cartridge with a capacity that is no estimate has to name its default. */
  singleRoot: boolean
  /** Whether the records are a data set joined to the built-in bundle: `checkDataSet` compares names within the set, and the plausibility findings of bullets and powders are warnings, as a set keeps its source's published values. */
  dataSet?: boolean
}

/**
 * Cross-checks records read from a records root. Valid data has no errors; the warnings are
 * plausibility findings that do not fail validation, as a published load stays as printed.
 */
export function checkRecords({ bundle, published, loadTables, singleRoot, dataSet = false }: RecordsRead): {
  errors: string[]
  warnings: string[]
} {
  const errors: string[] = []
  const warnings: string[] = []
  const plausibility = dataSet ? warnings : errors
  const ids = recordIds(bundle)
  for (const c of bundle.cartridges) {
    checkSpecValues(c, errors)
    applyExceptions(c, errors)
  }
  checkSourceCoverage(bundle, errors)
  checkConfidenceClasses(bundle, errors)
  // a data set keeps its source's base
  if (!dataSet) checkPropellantBases(bundle, errors)
  // a published-load file holds third-party data and needs provenance, the permanent rule beside the kinds in checkSourceCoverage
  for (const { folder, file } of published)
    if (!file.provenance) errors.push(`loads/${folder}/${file.id}.json: needs provenance`)
  errors.push(...checkFederations(bundle))
  errors.push(...checkEventTypes(bundle))
  errors.push(...checkCaliberClasses(bundle))
  for (const p of bundle.powders) {
    for (const error of checkFittedSources(p, loadTables)) errors.push(`powders/${p.id}.json: ${error}`)
  }
  plausibility.push(...bulletFindings(bundle).map(findingLine))
  checkReferences(bundle, ids, loadTables, errors)
  checkDefaultCapacityReferences(bundle, singleRoot, errors)
  checkPublishedLoads(
    published,
    {
      cartridges: ids.cartridges,
      manufacturers: ids.manufacturers,
      bullets: bundle.bullets,
      powders: bundle.powders,
      primers: bundle.primers,
    },
    errors,
  )
  const cartridges = new Map(bundle.cartridges.map((c) => [c.id, c]))
  errors.push(...collectFindings(bundle, cartridges, dataSet).map(findingLine))
  if (dataSet) warnings.push(...powderFindings(bundle).map(findingLine))
  warnings.push(...publishedWarnings(published, cartridges))
  return { errors, warnings }
}
