import { detailedFields, isWebLink, makerSourceFields } from '@rangefoundry/schema'
import type { Bundle } from './records.ts'
import type { SourceIndex } from './sources.ts'

/** Dot paths of the bullet and powder fields a listed source may name, a path covering the fields below it, and whether it may stand in a load. */
export interface ListedSourceFields {
  readonly bullet: readonly string[]
  readonly powder: readonly string[]
  /** Dot paths of bullet fields it may name as written only, not the fields below them. */
  readonly bulletExact?: readonly string[]
  readonly load: boolean
}

/**
 * The source records that are not a maker's, by id, each with the fields it may name and whether it
 * may stand in a load: our thermochemistry solver, our map of the makers' construction wording, and
 * the invented data of the test fixtures. Every other source a bullet, powder or load cites counts
 * as a maker's, whatever its `origin` or `publisher` says; only a community list of the bullet
 * length is not asked for a terms URL. An id or a field added here changes the guard of the public
 * catalog, and its pull request is reviewed as one. The solver and the wording map have no source
 * record yet; the importer change that first cites one adds its record under the id listed here.
 * Until then a mismatched id fails closed.
 */
export const nonMakerSources: Readonly<Record<string, ListedSourceFields>> = {
  'rangefoundry-constant-volume-equilibrium-solver': {
    bullet: [],
    powder: ['thermochemistry'],
    load: false,
  },
  'mapping-of-the-maker-wording-tools-src-bullets': {
    bullet: [
      'construction.raw',
      'construction.structure',
      'construction.core',
      'construction.jacket.material',
      'construction.surface',
      'construction.gasCheck',
      'construction.drivingBands',
      'construction.unmapped',
    ],
    powder: [],
    // an empty jacket states only that the bullet has one, which the maker's wording gives
    bulletExact: ['construction.jacket'],
    load: false,
  },
  'synthetic-test-data': {
    bullet: [
      'manufacturer',
      'productNumber',
      'name',
      'country',
      'productLine',
      'caliber',
      'diameter',
      'mass',
      'length',
      'base',
      'ogive',
      'cannelure',
      'tip',
      'meplatDiameter',
      'noseLength',
      'baseToOgive',
      'bearingLength',
      'construction',
      'ballisticCoefficients',
      'recommendedTwist',
      'slowestTwist',
      'note',
      'nameOnly',
    ],
    powder: [
      'manufacturer',
      'name',
      'aliases',
      'country',
      'grainForm',
      'propellantBase',
      'bulkDensity',
      'composition',
      'thermochemistry',
      'interior',
      'temperatureSensitivity',
      'listedCartridges',
      'note',
    ],
    load: true,
  },
}

/** A record the public catalog may not hold, with what keeps it out. */
export interface MakerRow {
  id: string
  findings: string[]
}

/** A cited source as the gate reads it. */
interface CitedSource {
  title?: string | undefined
  publisher?: string | undefined
  kind?: string | undefined
  origin?: string | undefined
  url?: string | undefined
  fields?: string[] | undefined
  terms?: string | undefined
  license?: string | undefined
}

/** What a record carries that decides whether the public catalogue may hold it: its provenance, with the cited sources resolved. */
interface Cited {
  id: string
  provenance?: { kind?: string | undefined; sources?: CitedSource[] } | undefined
}

type Ids = readonly (string | undefined)[] | undefined

// own keys only, so an id such as `constructor` stays a maker's
const isMakerId = (id: string | undefined) => id === undefined || !Object.hasOwn(nonMakerSources, id)

/** The sources of `record` that count as a maker's: an embedded one, or one whose id `ids` gives outside {@link nonMakerSources}. */
const makerSources = (record: Cited, ids: Ids) =>
  (record.provenance?.sources ?? []).filter((_, i) => isMakerId(ids?.[i]))

const overlaps = (path: string, field: string) =>
  path === field || path.startsWith(`${field}.`) || field.startsWith(`${path}.`)

/** True when `source` states the community origin and names only the bullet `length`: a basic field the public catalog holds without a source, so trusting the stated origin admits nothing it would refuse. */
const isCommunityLengthList = (kind: 'bullet' | 'powder', source: CitedSource) =>
  kind === 'bullet' && source.origin === 'community' && source.fields?.every((f) => f === 'length') === true

/** True when the maker source `source` has no terms URL and is not a {@link isCommunityLengthList}. */
const lacksTermsUrl = (kind: 'bullet' | 'powder', source: CitedSource) =>
  (!source.terms || !isWebLink(source.terms)) && !isCommunityLengthList(kind, source)

/** True when `source` is a powder's `fitted` source (its own kind or the record's) that names only `interior`: the fit to a maker's load table. */
const isFittedInterior = (kind: 'bullet' | 'powder', record: Cited, source: CitedSource) =>
  kind === 'powder' &&
  (source.kind ?? record.provenance?.kind) === 'fitted' &&
  !!source.fields?.length &&
  source.fields.every((f) => f === 'interior' || f.startsWith('interior.'))

/** Why the maker source `source` may not stand as published: no URL and no title and publisher of a document cited by title, a missing field list or terms URL (none asked of a community list, {@link isCommunityLengthList}), or a license. */
function publicationFindings(kind: 'bullet' | 'powder', source: CitedSource, name: string) {
  // a source without an address that is no document cited by title is data a maker sent us, which has no rules yet
  if (source.url === undefined && (source.title === undefined || source.publisher === undefined))
    return [
      `source "${source.title}" is not a listed non-maker source and has no URL: it counts as data received directly from a maker, which is not yet supported`,
    ]
  const findings: string[] = []
  if (!source.fields) findings.push(`${name}: names no fields`)
  if (lacksTermsUrl(kind, source)) findings.push(`${name}: needs a terms URL`)
  if (source.license !== undefined) findings.push(`${name}: carries a license`)
  return findings
}

/** Why the maker source `source` may not stand in a bullet or powder record: the {@link publicationFindings}, or a detailed field outside {@link makerSourceFields} and, for a {@link isFittedInterior} source, `interior`. */
function makerSourceFindings(kind: 'bullet' | 'powder', record: Cited, source: CitedSource) {
  const name = `source "${source.title}" (not a listed non-maker source)`
  const findings = publicationFindings(kind, source, name)
  const allowed = isFittedInterior(kind, record, source)
    ? [...makerSourceFields[kind], 'interior']
    : makerSourceFields[kind]
  for (const path of detailedFields(kind, record)) {
    const covered = !source.fields || source.fields.some((f) => overlaps(path, f))
    if (covered && !allowed.some((a) => path === a || path.startsWith(`${a}.`)))
      findings.push(`${name}: covers ${path}, which no maker source may supply`)
  }
  return findings
}

/** Whether the listed source `id` may name `field` of a record of `kind`. */
function listedMayName(id: string, kind: 'bullet' | 'powder', field: string): boolean {
  const entry = nonMakerSources[id]
  if (kind === 'bullet' && entry?.bulletExact?.includes(field)) return true
  return (entry?.[kind] ?? []).some((a) => field === a || field.startsWith(`${a}.`))
}

/** A listed source names only fields of its {@link nonMakerSources} entry, and names them unless it is `synthetic-test-data`. */
function listedSourceFindings(kind: 'bullet' | 'powder', record: Cited, ids: Ids): string[] {
  return (record.provenance?.sources ?? []).flatMap((source, i) => {
    const id = ids?.[i]
    if (id === undefined || isMakerId(id)) return []
    if (!source.fields) return id === 'synthetic-test-data' ? [] : [`listed source "${id}" names no fields`]
    return source.fields
      .filter((f) => !listedMayName(id, kind, f))
      .map((f) => `listed source "${id}" names ${f}, which it may not supply`)
  })
}

/** Why the source `id` may not stand in a load or a published-load file: a maker's, or a listed source without standing for loads. */
const loadFindings = (id: string | undefined) => {
  if (id === undefined) return ["cites an embedded source, which counts as a maker's"]
  if (isMakerId(id)) return [`cites source "${id}", which counts as a maker's`]
  return nonMakerSources[id]?.load ? [] : [`cites listed source "${id}", which supplies no load field`]
}

/** `name` lower-cased in NFKC, its runs of white space one space and none at its ends, so a stray or non-breaking space still matches. */
const nameKey = (name: string) => name.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase()

/** The {@link nameKey}s of the names and aliases of the manufacturer records of `bundle`. */
const makerNames = (bundle: Bundle) =>
  new Set((bundle.manufacturers ?? []).flatMap((m) => [m.name, ...(m.aliases ?? [])].map(nameKey)))

/** True when `s` states no origin and its publisher is a name or alias of `makers` by {@link nameKey}. */
const isMakerPublisher = (s: CitedSource, makers: ReadonlySet<string>) =>
  s.origin === undefined && s.publisher !== undefined && makers.has(nameKey(s.publisher))

/** Why source `i`, `s`, of a record of another kind may hold maker data: a manufacturer origin, a fitted source that states no origin or claims a public one, or {@link isMakerPublisher}. */
function otherKindFinding(record: Cited, s: CitedSource, i: number, makers: ReadonlySet<string>): string[] {
  const name = `source ${i} ("${s.title}")`
  const fitted = (s.kind ?? record.provenance?.kind) === 'fitted'
  if (s.origin === 'manufacturer') return [`cites ${name}, of manufacturer origin`]
  if (fitted && s.origin === 'public') return [`cites ${name}, a fitted source that claims origin public`]
  if (fitted && s.origin === undefined) return [`cites ${name}, a fitted source that states no origin`]
  if (isMakerPublisher(s, makers))
    return [`cites ${name}, which states no origin and whose publisher "${s.publisher}" is a manufacturer`]
  return []
}

/** The findings of one record of `kind`, its file's source ids `ids`. */
function findingsOf(kind: string, record: Cited, ids: Ids, makers: ReadonlySet<string>): string[] {
  if (kind === 'bullets' || kind === 'powders') {
    const fieldKind = kind === 'bullets' ? 'bullet' : 'powder'
    return [
      ...listedSourceFindings(fieldKind, record, ids),
      ...makerSources(record, ids).flatMap((s) => makerSourceFindings(fieldKind, record, s)),
    ]
  }
  if (kind === 'loads') return (record.provenance?.sources ?? []).flatMap((_, i) => loadFindings(ids?.[i]))
  // a case capacity is a measurement the maker may publish, unlike the data of a load
  return (record.provenance?.sources ?? []).flatMap((s, i) =>
    kind === 'capacities' && s.origin === 'manufacturer' ? [] : otherKindFinding(record, s, i, makers),
  )
}

/**
 * The records of `bundle` the public catalog may not hold, by kind, in the order of the bundle;
 * kinds without one are left out. `citations` gives the cited source ids of each record file. A
 * bullet or powder may cite a maker's published source for the fields of `makerSourceFields`
 * only, a powder a fitted maker source for `interior` only, and a listed source for the fields of its {@link nonMakerSources} entry only, named unless
 * it is `synthetic-test-data`; a catalogue load or a published-load file (`publishedLoads`, by
 * `<cartridge>/<id>`) no maker source and only a listed source that may stand in a load, and a
 * record of another kind no source of manufacturer origin (a capacity may cite one), no fitted source that states no origin or
 * claims origin public, and no source that states no origin and names a manufacturer record's name
 * or alias, in any case, as publisher.
 * Manufacturer records are identity records and may cite their maker.
 */
export function makerRows(bundle: Bundle, citations: SourceIndex['citations']): Record<string, MakerRow[]> {
  const out: Record<string, MakerRow[]> = {}
  const makers = makerNames(bundle)
  const add = (kind: string, id: string, findings: string[]) => {
    if (findings.length > 0) (out[kind] ??= []).push({ id, findings })
  }
  for (const [kind, records] of Object.entries(bundle)) {
    if (kind === 'manufacturers' || !Array.isArray(records)) continue
    for (const record of records as Cited[])
      add(kind, record.id, findingsOf(kind, record, citations.get(`${kind}/${record.id}.json`), makers))
  }
  for (const [file, ids] of citations) {
    const published = /^loads\/([^/]+\/[^/]+)\.json$/.exec(file)?.[1]
    if (published) add('publishedLoads', published, ids.flatMap(loadFindings))
  }
  return out
}
