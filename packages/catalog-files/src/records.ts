import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import {
  type Bundle,
  checkDataSet,
  checkRecords,
  checkSources,
  dataSetKinds,
  dataSetRule,
  type LocatedPublishedLoads,
  makerRows,
  type SourceIndex,
  sourceIndex,
} from '@rangefoundry/catalog'
import {
  bullet,
  caliberClass,
  cartridge,
  catalogueCase,
  catalogueCaseCapacity,
  catalogueLoad,
  catalogueSession,
  compareKeys,
  type DataSet,
  dataSet,
  discipline,
  eventType,
  federation,
  firingSeries,
  type LoadTables,
  loadTable,
  manufacturer,
  type PublishedLoads,
  powder,
  primer,
  publishedLoads,
  rangeFirings,
  recordId,
  type SourceRecord,
  sourceRecord,
  targetFace,
  targetMapping,
} from '@rangefoundry/schema'
import { z } from 'zod'
import { addIssues, readJsonFile, readKind } from './read-kind.ts'

/** Parses one entry of `load-tables.json` into `tables`, or adds its issues to `found`. */
function readLoadTable(file: string, entry: unknown, tables: LoadTables, found: string[]) {
  const parsed = loadTable.safeParse(entry)
  if (parsed.success) tables[file] = parsed.data
  else
    for (const issue of parsed.error.issues)
      found.push(`load-tables.json: ${[file, ...issue.path].join('.')}: ${issue.message}`)
}

/** Listed in `load-tables.json` of a records folder (none without it); an entry that breaks `loadTable` is left out and adds its issues to `errors`, and without `errors` it throws. */
export function readLoadTables(dir: string, errors?: string[]): LoadTables {
  const path = join(dir, 'load-tables.json')
  if (!existsSync(path)) return {}
  let json: unknown
  try {
    json = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    throw new Error(`${path}: invalid JSON: ${(e as Error).message}`)
  }
  const listed = z.record(z.string(), z.unknown()).safeParse(json)
  const found: string[] = errors ?? []
  const tables: LoadTables = {}
  if (!listed.success) found.push('load-tables.json: not an object of tables by row file')
  else for (const [file, entry] of Object.entries(listed.data)) readLoadTable(file, entry, tables, found)
  if (!errors && found.length) throw new Error(found.join('\n'))
  return tables
}

/** The load tables of every root, none when no root has a `load-tables.json`; a file two roots list is an error, the first entry stays. */
function readRootsLoadTables(roots: readonly string[], errors: string[]): LoadTables | undefined {
  if (!roots.some((r) => existsSync(join(r, 'load-tables.json')))) return undefined
  const tables: LoadTables = {}
  for (const r of roots)
    for (const [file, table] of Object.entries(readLoadTables(r, errors))) {
      if (file in tables) errors.push(`load-tables.json: ${file} is listed by more than one root`)
      else tables[file] = table
    }
  return tables
}

/** Of every root's `loads/<cartridge id>/` folder, source references resolved; a missing `loads/` folder is no error, as the plain `Load` records in `loads/` itself are another kind. */
export function readPublishedLoads(roots: string[], sources: SourceIndex, errors: string[]): LocatedPublishedLoads[] {
  const folders = new Set<string>()
  for (const root of roots) {
    const path = join(root, 'loads')
    if (!existsSync(path)) continue
    for (const entry of readdirSync(path, { withFileTypes: true })) if (entry.isDirectory()) folders.add(entry.name)
  }
  return [...folders].sort(compareKeys).flatMap((folder) =>
    readKind(roots, `loads/${folder}`, publishedLoads, { errors, sources, optional: true }).map((file) => ({
      folder,
      file,
    })),
  )
}

/** What {@link readRecords} returns; valid data has no errors, and the published loads stay out of the bundle, as they are too many for it and the API serves them by cartridge. */
export type ReadRecordsResult = {
  bundle: Bundle
  publishedLoads: PublishedLoads[]
  errors: string[]
  /** Plausibility findings that do not fail validation: a published load stays as printed. */
  warnings: string[]
  /** By record file (`bullets/<id>.json`), the source record id of each provenance source, undefined for an embedded one. */
  citations: SourceIndex['citations']
  /** The `load-tables.json` entries of every root by row file; undefined when no root has the file. */
  loadTables?: LoadTables | undefined
}

/** The kind directories every full records root holds; `firings`, `range` and `event-types` may be missing. */
const kindDirectories = [
  'sources',
  'cartridges',
  'caliber-classes',
  'manufacturers',
  'powders',
  'primers',
  'bullets',
  'cases',
  'capacities',
  'loads',
  'chrono',
  'target-faces',
  'federations',
  'disciplines',
  'target-mappings',
] as const

/** Whether `root` holds every kind directory of a records root, which {@link readRecords} needs of its first root without a base bundle. */
export const holdsEveryKind = (root: string) =>
  kindDirectories.every((dir) => statSync(join(root, dir), { throwIfNoEntry: false })?.isDirectory())

/** Reads every kind directory of `roots`, in this order, the source records first, each kind after the records of `base`. */
function readBundle(
  roots: string[],
  errors: string[],
  base: Bundle | undefined,
): { bundle: Bundle; published: LocatedPublishedLoads[]; citations: SourceIndex['citations'] } {
  const sources = sourceIndex(readKind(roots, 'sources', sourceRecord, { errors, base: base && [] }))
  const read = <T extends { id: string }>(
    dir: string,
    schema: z.ZodType<T>,
    records: readonly T[] | undefined,
    optional = false,
  ) => readKind(roots, dir, schema, { errors, sources, optional, base: base && (records ?? []) })
  const bundle = {
    cartridges: read('cartridges', cartridge, base?.cartridges),
    caliberClasses: read('caliber-classes', caliberClass, base?.caliberClasses),
    manufacturers: read('manufacturers', manufacturer, base?.manufacturers),
    powders: read('powders', powder, base?.powders),
    primers: read('primers', primer, base?.primers),
    bullets: read('bullets', bullet, base?.bullets),
    cases: read('cases', catalogueCase, base?.cases),
    capacities: read('capacities', catalogueCaseCapacity, base?.capacities),
    loads: read('loads', catalogueLoad, base?.loads),
    chronoSessions: read('chrono', catalogueSession, base?.chronoSessions),
    firings: read('firings', firingSeries, base?.firings, true),
    rangeFirings: read('range', rangeFirings, base?.rangeFirings, true),
    targetFaces: read('target-faces', targetFace, base?.targetFaces),
    federations: read('federations', federation, base?.federations),
    disciplines: read('disciplines', discipline, base?.disciplines),
    targetMappings: read('target-mappings', targetMapping, base?.targetMappings),
    eventTypes: read('event-types', eventType, base?.eventTypes, true),
  }
  const published = readPublishedLoads(roots, sources, errors)
  checkSources(sources, errors)
  return { bundle, published, citations: sources.citations }
}

/** {@link readRecords} without its refusal of a data set root, which {@link checkSet} reads with its own checks. */
function readRoots(roots: string[], base: Bundle | undefined, dataSet = false): ReadRecordsResult {
  const errors: string[] = []
  const { bundle, published, citations } = readBundle(roots, errors, base)
  const loadTables = readRootsLoadTables(roots, errors)
  const singleRoot = roots.length === 1 && !base
  const checked = checkRecords({ bundle, published, loadTables, singleRoot, dataSet })
  return {
    bundle,
    publishedLoads: published.map((p) => p.file),
    errors: [...errors, ...checked.errors],
    warnings: checked.warnings,
    citations,
    ...(loadTables && { loadTables }),
  }
}

/** Under `root`, or under several roots read as one set (the first holds every kind directory, the `load-tables.json` of every root lists tables); with `base`, a bundle such as `@rangefoundry/catalog/bundle.json`, the roots add their records to it and none needs every kind directory. A root that holds `set.json` is an error: {@link checkSet} reads a data set. */
export function readRecords(root: string | readonly string[], base?: Bundle): ReadRecordsResult {
  const roots = typeof root === 'string' ? [root] : [...root]
  if (roots.length === 0) throw new Error('readRecords needs at least one records root')
  const result = readRoots(roots, base)
  const sets = roots
    .filter((r) => existsSync(join(r, 'set.json')))
    .map((r) => `${join(r, 'set.json')}: a data set root, which only checkSet reads`)
  return { ...result, errors: [...sets, ...result.errors] }
}

/** The folder of a `makerRows` kind: the bundle key in kebab case, but for the three keys below. */
const folders: Record<string, string> = {
  publishedLoads: 'loads',
  chronoSessions: 'chrono',
  rangeFirings: 'range',
}
const folderOf = (kind: string) => folders[kind] ?? kind.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/** The findings of the maker-source rule of the public catalog (`makerRows`), one line per finding with its record file. */
const makerFindings = (bundle: Bundle, citations: SourceIndex['citations']) =>
  Object.entries(makerRows(bundle, citations)).flatMap(([kind, rows]) =>
    rows.flatMap(({ id, findings }) => findings.map((f) => `${folderOf(kind)}/${id}.json: ${f}`)),
  )

/** A line per bullet or powder of `bundle` that carries `retired`, which only a data set record may. */
const retiredFindings = (bundle: Bundle) =>
  [...bundle.bullets.map((r) => ({ kind: 'bullets', r })), ...bundle.powders.map((r) => ({ kind: 'powders', r }))]
    .filter(({ r }) => r.retired !== undefined)
    .map(({ kind, r }) => `${kind}/${r.id}.json: retired, which only a data set record carries`)

/** The source record every invented test fixture cites, which marks it as test data. */
const testDataSource = 'synthetic-test-data'

/** A line per record file of `citations` that cites the source `synthetic-test-data`: test data stays in the test fixture roots, out of the public catalog. */
export const testDataFindings = (citations: SourceIndex['citations']) =>
  [...citations]
    .filter(([, ids]) => ids.includes(testDataSource))
    .map(([file]) => `${file}: cites "${testDataSource}", test data the public catalog refuses`)

/** {@link readRecords} with the maker-source rule of the public catalog (`makerRows`) and the refusals of `retired` and of test data as errors: what `data:validate` checks. Not part of `readRecords`, which also reads private records and test fixtures. */
export function validateRecords(root: string | readonly string[]): ReadRecordsResult {
  const result = readRecords(root)
  return {
    ...result,
    errors: [
      ...result.errors,
      ...makerFindings(result.bundle, result.citations),
      ...retiredFindings(result.bundle),
      ...testDataFindings(result.citations),
    ],
  }
}

/** What {@link checkSet} returns: the merged bundle and the errors of {@link readRecords} and the set rule, the set's manifest and its own records. */
export type CheckSetResult = ReadRecordsResult & {
  /** The manifest `set.json`; undefined when it is missing or invalid. */
  set: DataSet | undefined
  /** The set's own records of the kinds of `dataSetKinds`, without those of the bundle it was read against. */
  records: Pick<Bundle, (typeof dataSetKinds)[number]>
}

/** The folders a data set root may hold: its source records and the kinds of {@link dataSetKinds}. */
const setFolders = new Set<string>(['sources', ...dataSetKinds])

/** The manifest `set.json` of the data set root `root`, or undefined with its errors. */
function readManifest(root: string, errors: string[]): DataSet | undefined {
  const path = join(root, 'set.json')
  if (!existsSync(path)) {
    errors.push('set.json: missing')
    return undefined
  }
  const read = readJsonFile(path, 'set.json', errors)
  if (!read) return undefined
  const parsed = dataSet.safeParse(read.json)
  if (!parsed.success) {
    addIssues('set.json', parsed.error, errors)
    return undefined
  }
  if (parsed.data.id !== basename(resolve(root)))
    errors.push(`set.json: id "${parsed.data.id}" does not match the folder name`)
  return parsed.data
}

/** The record files of a data set's own records, such as `bullets/<id>.json`. */
const setFiles = (records: CheckSetResult['records']) =>
  dataSetKinds.flatMap((kind) => records[kind].map(({ id }) => `${kind}/${id}.json`))

/** The source record `id` of the data set root `root`, or undefined when it is missing or invalid, which the read of the root reports. */
function readSetSource(root: string, id: string): SourceRecord | undefined {
  const path = join(root, 'sources', `${id}.json`)
  const read = existsSync(path) ? readJsonFile(path, path, []) : undefined
  return read && sourceRecord.safeParse(read.json).data
}

/**
 * Reads the data set root `root` (a manifest `set.json`, its source records, and manufacturers,
 * bullets and powders) against `base`, the built-in catalog bundle: its records join the bundle,
 * an id that is also in `base` is an error, and every check of {@link readRecords} runs on the
 * whole, but names are compared within the set and bullet and powder plausibility findings are
 * warnings (`checkRecords` with `dataSet`). Adds the checks of the set itself (`checkDataSet`)
 * and, in place of the maker-source rule of the public catalog (`makerRows`), the publication rule
 * of a data set (`dataSetRule`).
 */
export function checkSet(root: string, base: Bundle): CheckSetResult {
  const errors: string[] = []
  const set = readManifest(root, errors)
  for (const entry of readdirSync(root, { withFileTypes: true }))
    if (entry.isDirectory() && !setFolders.has(entry.name)) errors.push(`${entry.name}/: not a folder of a data set`)
  const result = readRoots([root], base, true)
  const inBase = new Set<unknown>(Object.values(base).flat())
  const own = <T>(records: T[]): T[] => records.filter((r) => !inBase.has(r))
  const records = {
    manufacturers: own(result.bundle.manufacturers),
    bullets: own(result.bundle.bullets),
    powders: own(result.bundle.powders),
  }
  const ruled = set
    ? [
        ...checkDataSet(set, records, result.citations),
        ...dataSetRule(set, readSetSource(root, set.source), setFiles(records), result.citations),
      ]
    : []
  return { ...result, errors: [...errors, ...result.errors, ...ruled], set, records }
}

/** The committed switch `sets.json`: the data sets that ship, and the sets removed on request, whose id prefixes no set may take again. */
const setSwitch = z
  .object({
    shipped: z.array(recordId),
    removed: z.array(
      z
        .object({
          id: recordId,
          idPrefix: recordId,
          title: z.string().min(1),
          request: z.url({ protocol: /^https$/ }),
          date: z.iso.date(),
        })
        .strict(),
    ),
  })
  .strict()

/** The committed switch `sets.json` of the data sets folder. */
export interface SetSwitch extends z.infer<typeof setSwitch> {}

/** Whether one id prefix starts the ids of the other, so that one id could carry both. */
export const idPrefixesOverlap = (a: string, b: string) => a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`)

/** The switch `sets.json` of the data sets folder `dir`, which lists no set when it is missing or invalid and then adds its errors. */
export function readSwitch(dir: string, errors: string[]): SetSwitch {
  const path = join(dir, 'sets.json')
  if (!existsSync(path)) {
    errors.push('sets/sets.json: missing')
    return { shipped: [], removed: [] }
  }
  const read = readJsonFile(path, 'sets/sets.json', errors)
  const parsed = read && setSwitch.safeParse(read.json)
  if (parsed && !parsed.success) addIssues('sets/sets.json', parsed.error, errors)
  return parsed?.data ?? { shipped: [], removed: [] }
}

/** The errors between the shipped sets `sets` in switch order: an id prefix that another set or a set in `removed` has, and a record file another set holds. */
function crossSetErrors(sets: (readonly [string, CheckSetResult])[], removed: SetSwitch['removed']): string[] {
  const errors: string[] = []
  const owner = new Map<string, string>()
  for (const [i, [id, { set, records }]] of sets.entries()) {
    if (!set) continue
    for (const [, other] of sets.slice(0, i))
      if (other.set && idPrefixesOverlap(set.idPrefix, other.set.idPrefix))
        errors.push(`sets/sets.json: sets "${other.set.id}" and "${id}" share the id prefix "${set.idPrefix}"`)
    for (const gone of removed)
      if (idPrefixesOverlap(set.idPrefix, gone.idPrefix))
        errors.push(
          `sets/sets.json: set "${id}" takes the id prefix "${gone.idPrefix}" of the removed set "${gone.id}"`,
        )
    for (const file of setFiles(records)) {
      const first = owner.get(file)
      if (first) errors.push(`sets/${id}/${file}: also in the set "${first}"`)
      else owner.set(file, id)
    }
  }
  return errors
}

/** What {@link validateSets} returns: each set the switch ships, read by {@link checkSet}, and the errors of all of them with the switch's own. */
export type ValidateSetsResult = { sets: Map<string, CheckSetResult>; errors: string[] }

/**
 * Checks the data sets folder `dir` against `base`, the built-in catalog bundle: its switch
 * `sets.json` lists every folder (and no other), every listed set passes {@link checkSet}, no two
 * listed sets share an id prefix or a record id, and no listed set takes the id prefix of a removed
 * set. Each error names its file relative to the catalog package (`sets/...`).
 */
export function validateSets(dir: string, base: Bundle): ValidateSetsResult {
  const errors: string[] = []
  const { shipped, removed } = readSwitch(dir, errors)
  const folders = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
  for (const folder of folders)
    if (!shipped.includes(folder)) errors.push(`sets/${folder}/: not listed in shipped of sets/sets.json`)
  for (const id of shipped) if (!folders.includes(id)) errors.push(`sets/sets.json: shipped set "${id}" has no folder`)
  const listed = shipped.filter((id) => folders.includes(id))
  const sets = listed.map((id) => [id, checkSet(join(dir, id), base)] as const)
  for (const [id, { errors: found }] of sets) errors.push(...found.map((e) => `sets/${id}/${e}`))
  errors.push(...crossSetErrors(sets, removed))
  return { sets: new Map(sets), errors }
}

const ledgerEntries = z.array(z.object({ id: recordId, excluded: z.unknown().optional() }))

/** The ledger `ids.json` of a data set, as far as the build reads it: the id of each source key, and `excluded` on a key removed on request, by kind as the importer writes it or as one list. */
const setLedger = z.union([
  ledgerEntries,
  z.record(z.string(), ledgerEntries).transform((kinds) => Object.values(kinds).flat()),
])

/** The ids of the data set root `root` that its ledger `ids.json` marks `excluded`, in id order; none without a ledger. */
function excludedIds(root: string, errors: string[]): string[] {
  const path = join(root, 'ids.json')
  if (!existsSync(path)) return []
  const read = readJsonFile(path, 'ids.json', errors)
  const parsed = read && setLedger.safeParse(read.json)
  if (parsed && !parsed.success) addIssues('ids.json', parsed.error, errors)
  return (parsed?.data ?? [])
    .filter((e) => e.excluded !== undefined)
    .map((e) => e.id)
    .toSorted(compareKeys)
}

/** A data set the switch ships, as {@link readDataSets} reads it. */
export type ShippedSet = Pick<CheckSetResult, 'records'> & {
  /** The manifest `set.json`. */
  set: DataSet
  /** The set's source record, which every record of the set cites. */
  source: SourceRecord
  /** The ids its ledger marks as removed on request; their records are gone. */
  excluded: string[]
}

/** What {@link readDataSets} returns: the shipped sets, the sets removed on request, and the errors. */
export type ReadDataSetsResult = {
  /** The shipped sets, in switch order. */
  sets: ShippedSet[]
  /** The sets removed on request, as the switch lists them. */
  removed: SetSwitch['removed']
  /** The errors of the switch, the sets and their ledgers. */
  errors: string[]
}

/**
 * Reads the data sets that the switch `sets.json` of the data sets folder `dir` ships, in switch
 * order, against `base`, the built-in catalog bundle: what the static build publishes. A folder
 * the switch does not ship is not read. The errors are those of the switch, of {@link checkSet}
 * and of the ledgers, each naming its file as {@link validateSets} does.
 */
export function readDataSets(dir: string, base: Bundle): ReadDataSetsResult {
  const errors: string[] = []
  const { shipped, removed } = readSwitch(dir, errors)
  const sets: ShippedSet[] = []
  for (const id of shipped) {
    const root = join(dir, id)
    if (!existsSync(root)) {
      errors.push(`sets/sets.json: shipped set "${id}" has no folder`)
      continue
    }
    const checked = checkSet(root, base)
    const found = [...checked.errors]
    const excluded = excludedIds(root, found)
    const own = new Set(dataSetKinds.flatMap((kind) => checked.records[kind].map((r) => r.id)))
    for (const gone of excluded) if (own.has(gone)) found.push(`ids.json: excluded id "${gone}" still has a record`)
    errors.push(...found.map((e) => `sets/${id}/${e}`))
    const source = checked.set && readSetSource(root, checked.set.source)
    if (checked.set && source) sets.push({ set: checked.set, source, excluded, records: checked.records })
  }
  return { sets, removed, errors }
}
