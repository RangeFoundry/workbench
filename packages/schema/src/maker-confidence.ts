import type { ConfidenceOptions, ConfidenceSourceLike } from './confidence.ts'
import { parseRef } from './ids.ts'
import { fold } from './search.ts'

/** Minimal manufacturer fields needed to verify whether a source publisher belongs to a brand. */
export interface ManufacturerIdentity {
  id: string
  name: string
  aliases?: readonly string[] | undefined
  owner?: string | undefined
  formerOwners?: readonly string[] | undefined
  licensees?:
    | {
        powders?: string | undefined
        bullets?: string | undefined
        primers?: string | undefined
        cases?: string | undefined
      }
    | undefined
}

type LicensedDir = 'powders' | 'bullets' | 'primers' | 'cases'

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
  'int',
])

const industrySuffixes = new Set([
  'powder',
  'powders',
  'bullets',
  'manufacturing',
  'precision',
  'world class powders',
])

const isDottedLegalPair = (prev: string | undefined, last: string) =>
  (prev === 'a' && last === 's') || (prev === 's' && (last === 'a' || last === 'e'))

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
    if (tokens.length > 2 && isDottedLegalPair(prev, last)) {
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

const hasIndustrySuffix = (longer: string, shorter: string): boolean =>
  longer.startsWith(`${shorter} `) && industrySuffixes.has(longer.slice(shorter.length + 1))

/** Whether `publisher` names the same company as `company` (ignoring legal forms, spacing variants and industry suffixes). */
export function publisherMatchesCompany(publisher: string, company: string): boolean {
  const p = stripLegalForm(publisher)
  const c = stripLegalForm(company)
  if (!p || !c) return false
  if (p === c || p.replaceAll(' ', '') === c.replaceAll(' ', '')) return true
  return hasIndustrySuffix(p, c) || hasIndustrySuffix(c, p)
}

function licensedCompanies(maker: ManufacturerIdentity, dir: string): string[] {
  const { licensees } = maker
  if (!licensees) return []
  if (dir === 'manufacturers')
    return Object.values(licensees).filter((v): v is string => v !== undefined)
  if (dir === 'publishedLoads') {
    return [licensees.powders, licensees.bullets].filter((v): v is string => v !== undefined)
  }
  if (dir === 'powders' || dir === 'bullets' || dir === 'primers' || dir === 'cases') {
    const licensed = licensees[dir as LicensedDir]
    return licensed ? [licensed] : []
  }
  return []
}

function collectOwnerChain(
  maker: ManufacturerIdentity,
  ctx: {
    dir: string
    manufacturers: ReadonlyMap<string, ManufacturerIdentity>
    visited: Set<string>
    out: string[]
  },
) {
  if (ctx.visited.has(maker.id)) return
  const isRoot = ctx.visited.size === 0
  ctx.visited.add(maker.id)
  ctx.out.push(maker.name, ...(maker.aliases ?? []))
  if (maker.owner) ctx.out.push(maker.owner)
  if (isRoot) {
    if (maker.formerOwners) ctx.out.push(...maker.formerOwners)
    ctx.out.push(...licensedCompanies(maker, ctx.dir))
  }
  if (!maker.owner) return
  for (const candidate of ctx.manufacturers.values()) {
    if (!ctx.visited.has(candidate.id) && publisherMatchesCompany(maker.owner, candidate.name)) {
      collectOwnerChain(candidate, ctx)
    }
  }
}

function publisherMatchesManufacturer(
  publisher: string,
  maker: ManufacturerIdentity,
  dir: string,
  manufacturers: ReadonlyMap<string, ManufacturerIdentity>,
): boolean {
  const out: string[] = []
  collectOwnerChain(maker, { dir, manufacturers, visited: new Set(), out })
  return out.some((company) => publisherMatchesCompany(publisher, company))
}

function stringField(record: object, key: string): string | undefined {
  for (const [k, value] of Object.entries(record)) {
    if (k === key) return typeof value === 'string' ? value : undefined
  }
  return undefined
}

function refId(value: string | undefined): string | undefined {
  if (!value) return value
  const parsed = parseRef(value)
  if (!parsed) return value
  return parsed.scope === 'catalogue' ? parsed.id : undefined
}

const makerIdByDir: Record<string, (record: object) => string | undefined> = {
  manufacturers: (r) => stringField(r, 'id'),
  powders: (r) => refId(stringField(r, 'manufacturer')),
  bullets: (r) => refId(stringField(r, 'manufacturer')),
  primers: (r) => refId(stringField(r, 'manufacturer')),
  cases: (r) => refId(stringField(r, 'manufacturer')),
  capacities: (r) => refId(stringField(r, 'caseManufacturer')),
  publishedLoads: (r) => stringField(r, 'maker'),
}

function recordMakerId(dir: string, record: object): string | undefined {
  return Object.hasOwn(makerIdByDir, dir) ? makerIdByDir[dir]?.(record) : undefined
}

function chartMakerId(entry: unknown): string | undefined {
  const chart = entry && typeof entry === 'object' && 'chart' in entry ? entry.chart : null
  const maker =
    chart && typeof chart === 'object' && 'manufacturer' in chart ? chart.manufacturer : null
  return typeof maker === 'string' ? maker : undefined
}

function burnRateChartMakers(
  record: object,
  manufacturers: ReadonlyMap<string, ManufacturerIdentity>,
): ManufacturerIdentity[] {
  const charts = 'burnRateCharts' in record ? record.burnRateCharts : undefined
  if (!Array.isArray(charts)) return []
  const out: ManufacturerIdentity[] = []
  for (const entry of charts) {
    const id = chartMakerId(entry)
    const maker = id ? manufacturers.get(id) : undefined
    if (maker) out.push(maker)
  }
  return out
}

function aliasPrefixMatch(alias: string, name: string): boolean {
  const foldedAlias = fold(alias).toLowerCase()
  const foldedName = fold(name).toLowerCase()
  if (!foldedName || !foldedAlias.startsWith(foldedName)) return false
  const next = foldedAlias[foldedName.length]
  return next === ' ' || next === '-'
}

function aliasMakers(
  record: object,
  manufacturers: ReadonlyMap<string, ManufacturerIdentity>,
): ManufacturerIdentity[] {
  const raw = 'aliases' in record ? record.aliases : undefined
  if (!Array.isArray(raw) || raw.length === 0) return []
  const aliases = raw.filter((v): v is string => typeof v === 'string')
  const out: ManufacturerIdentity[] = []
  for (const maker of manufacturers.values()) {
    const names = [maker.name, ...(maker.aliases ?? [])]
    if (aliases.some((a) => names.some((n) => aliasPrefixMatch(a, n)))) out.push(maker)
  }
  return out
}

function isPowderMakerSource(
  source: ConfidenceSourceLike,
  record: object,
  maker: ManufacturerIdentity,
  manufacturers: ReadonlyMap<string, ManufacturerIdentity>,
): boolean {
  const publisher = source.publisher
  if (!publisher) return false
  if (source.fields?.length === 1 && source.fields[0] === 'burnRateCharts') {
    return burnRateChartMakers(record, manufacturers).some((m) =>
      publisherMatchesManufacturer(publisher, m, 'powders', manufacturers),
    )
  }
  if (source.fields?.length === 1 && source.fields[0] === 'aliases') {
    if (
      aliasMakers(record, manufacturers).some((m) =>
        publisherMatchesManufacturer(publisher, m, 'powders', manufacturers),
      )
    ) {
      return true
    }
  }
  return publisherMatchesManufacturer(publisher, maker, 'powders', manufacturers)
}

/**
 * Builds `ConfidenceOptions` verifying that `origin: 'manufacturer'` sources on `record` come from
 * the record's own manufacturer or its confirmed owning, former owning or licensed company. Fails
 * closed when a record has no known manufacturer id.
 */
export function recordConfidenceOptions(
  dir: string,
  record: object,
  manufacturers: ReadonlyMap<string, ManufacturerIdentity>,
): ConfidenceOptions {
  const makerId = recordMakerId(dir, record)
  if (!makerId) return { isMakerSource: () => false }
  const maker = manufacturers.get(makerId)
  if (!maker) return { isMakerSource: () => false }
  return {
    isMakerSource: (source) => {
      if (dir === 'powders') return isPowderMakerSource(source, record, maker, manufacturers)
      return source.publisher
        ? publisherMatchesManufacturer(source.publisher, maker, dir, manufacturers)
        : false
    },
  }
}
