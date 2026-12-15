import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import type { Cartridge, CatalogueCaseCapacity, SourceRecord, SourceReference } from '@rangefoundry/schema'
import { parseRef } from '@rangefoundry/schema'
import { z } from 'zod'
import { recordText } from '../data-sets/record-text.ts'
import { recordsDir as defaultRecordsDir } from './catalog-records.ts'

export const sourceId = 'chambersim-reloaded-calibers'
export const defaultCommit = '721b2d55e03eb46077e19fc033bc4a30ec683c04'
export const defaultCommitted = '2026-12-14'
export const grainGrams = 0.06479891
const recordSuffix = '-chambersim-reloaded'

const csrCaliberSchema = z.looseObject({
  cipname: z.string().optional(),
  altname: z.string().optional(),
  origin: z.string().optional(),
  descr: z.string().optional(),
  V: z.number().optional(),
})

export type CsrCaliber = z.infer<typeof csrCaliberSchema>

export interface CapacityComparison {
  cartridgeId: string
  csrId: string
  directSlug: boolean
  catalogGrams: number
  csrGrams: number
  csrGrains: number
  relativeError: number
  fromDrawing: boolean
}

export interface ComparisonSummary {
  count: number
  meanRelativeError: number
  sdRelativeError: number
  rmsRelativeError: number
  medianAbsRelativeError: number
  maxAbsRelativeError: number
}

type FileCapacity = Omit<CatalogueCaseCapacity, 'provenance'> & {
  provenance: { kind: 'published'; sources: SourceReference[] }
}

/** Builds the CC BY-SA 4.0 source record for ChamberSim Reloaded caliber volumes. */
export const caliberSourceRecord = (commit = defaultCommit, committed = defaultCommitted): SourceRecord => ({
  id: sourceId,
  title: 'ChamberSim Reloaded project database, caliber records (data/calibers/)',
  publisher: 'ChamberSim Reloaded project database contributors',
  edition: `commit ${commit.slice(0, 8)} (${committed})`,
  url: `https://github.com/Schildkroet/ChamberSim-Reloaded/tree/${commit}/data/calibers`,
  license: 'CC-BY-SA-4.0',
  origin: 'community',
  note: 'ChamberSim Reloaded project database, licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Water capacities converted from data/calibers/*.json V (grains H2O to grams at 0.06479891 g/gr); values computed from drawings carry fromDrawing: true.',
})

const publishedOverridePattern = /case capacity (?:from Wikipedia \([0-9.]+ gr H2O\)|[0-9.]+ gr H2O \(published)/i
const drawingEstimatePattern =
  /V estimated from the (?:sheet |drawing )?geometry|case capacity estimated from the outline|V from the drawing|case capacity of the (?:parent )?/i

/** True when ChamberSim Reloaded computed V from a C.I.P., SAAMI or wildcat drawing rather than citing a published capacity. */
export function isFromDrawing(caliber: Pick<CsrCaliber, 'origin' | 'descr'>): boolean {
  const descr = caliber.descr ?? ''
  if (publishedOverridePattern.test(descr)) return false
  if (drawingEstimatePattern.test(descr)) return true
  return caliber.origin === 'cip-bobp.org'
}

const normalizeKey = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')

function buildCartridgeLookup(cartridges: readonly Pick<Cartridge, 'id' | 'name' | 'aliases'>[]) {
  const byId = new Set(cartridges.map((c) => c.id))
  const byNorm = new Map<string, string[]>()
  for (const c of cartridges) {
    for (const label of [c.id, c.name, ...(c.aliases ?? [])]) {
      const key = normalizeKey(label)
      const list = byNorm.get(key) ?? []
      if (!list.includes(c.id)) byNorm.set(key, [...list, c.id])
    }
  }
  return { byId, byNorm }
}

function resolveCartridgeId(
  csrId: string,
  caliber: CsrCaliber,
  lookup: ReturnType<typeof buildCartridgeLookup>,
): string | undefined {
  if (lookup.byId.has(csrId)) return csrId
  const alt = caliber.altname ? caliber.altname.split(/[;,]/).map((s) => s.trim()) : []
  const candidates = [csrId, (caliber.cipname ?? '').trim(), ...alt].filter((s) => s.length > 0)
  const hits = [...new Set(candidates.flatMap((c) => lookup.byNorm.get(normalizeKey(c)) ?? []))]
  return hits.length === 1 ? hits[0] : undefined
}

const gramsOf = (grains: number) => Number((grains * grainGrams).toFixed(4))

function noteForCaliber(csrId: string, caliber: CsrCaliber): string {
  const origin = caliber.origin ? ` (origin: ${caliber.origin})` : ''
  const detail = caliber.descr && caliber.descr.length > 0 ? `: ${caliber.descr}` : ''
  return `Caliber record ${csrId}.json${origin}${detail}`.slice(0, 360)
}

/** Summarizes relative differences between ChamberSim Reloaded V and existing catalog capacities. */
export function summarizeComparisons(items: readonly CapacityComparison[]): ComparisonSummary {
  if (items.length === 0) {
    return {
      count: 0,
      meanRelativeError: 0,
      sdRelativeError: 0,
      rmsRelativeError: 0,
      medianAbsRelativeError: 0,
      maxAbsRelativeError: 0,
    }
  }
  const errors = items.map((i) => i.relativeError)
  const mean = errors.reduce((s, e) => s + e, 0) / errors.length
  const variance = errors.length > 1 ? errors.reduce((s, e) => s + (e - mean) ** 2, 0) / (errors.length - 1) : 0
  const rms = Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / errors.length)
  const absSorted = errors.map((e) => Math.abs(e)).toSorted((a, b) => a - b)
  const mid = Math.floor(absSorted.length / 2)
  const median =
    absSorted.length % 2 === 1 ? (absSorted[mid] ?? 0) : ((absSorted[mid - 1] ?? 0) + (absSorted[mid] ?? 0)) / 2
  return {
    count: items.length,
    meanRelativeError: mean,
    sdRelativeError: Math.sqrt(variance),
    rmsRelativeError: rms,
    medianAbsRelativeError: median,
    maxAbsRelativeError: absSorted.at(-1) ?? 0,
  }
}

function buildCapacityRecord(
  cartridgeId: string,
  csrId: string,
  caliber: CsrCaliber & { V: number },
  committed: string,
): FileCapacity {
  const drawing = isFromDrawing(caliber)
  return {
    id: `${cartridgeId}${recordSuffix}`,
    origin: 'catalogue',
    cartridge: `catalogue:${cartridgeId}`,
    waterCapacity: { value: gramsOf(caliber.V), raw: `${caliber.V} gr H2O` },
    ...(drawing && { fromDrawing: true as const }),
    provenance: {
      kind: 'published',
      sources: [
        {
          source: sourceId,
          retrieved: committed,
          fields: ['waterCapacity'],
          ...(drawing && {
            kind: 'computed' as const,
            lowered: { class: 'low' as const, reason: 'computed from cartridge drawing geometry' },
          }),
          note: noteForCaliber(csrId, caliber),
        },
      ],
    },
  }
}

/** Matches CSR calibers to catalog cartridges, compares against existing catalog capacities, and builds new capacity records. */
export function convertChamberSimCapacities(
  calibers: ReadonlyMap<string, CsrCaliber>,
  catalog: {
    cartridges: readonly Pick<Cartridge, 'id' | 'name' | 'aliases'>[]
    existingCapacities: ReadonlyMap<string, number>
  },
  options: { includeDrawing?: boolean; commit?: string; committed?: string } = {},
) {
  const includeDrawing = options.includeDrawing ?? true
  const commit = options.commit ?? defaultCommit
  const committed = options.committed ?? defaultCommitted
  const lookup = buildCartridgeLookup(catalog.cartridges)
  const comparisons: CapacityComparison[] = []
  const records: FileCapacity[] = []
  const seen = new Set<string>()
  for (const [csrId, caliber] of [...calibers.entries()].toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!(typeof caliber.V === 'number' && caliber.V > 0)) continue
    const cartridgeId = resolveCartridgeId(csrId, caliber, lookup)
    if (!cartridgeId || seen.has(cartridgeId)) continue
    seen.add(cartridgeId)
    const existingGrams = catalog.existingCapacities.get(cartridgeId)
    if (existingGrams !== undefined) {
      const csrGrams = gramsOf(caliber.V)
      comparisons.push({
        cartridgeId,
        csrId,
        directSlug: csrId === cartridgeId,
        catalogGrams: existingGrams,
        csrGrams,
        csrGrains: caliber.V,
        relativeError: csrGrams / existingGrams - 1,
        fromDrawing: isFromDrawing(caliber),
      })
      continue
    }
    if (!includeDrawing && isFromDrawing(caliber)) continue
    records.push(buildCapacityRecord(cartridgeId, csrId, { ...caliber, V: caliber.V }, committed))
  }
  return {
    source: caliberSourceRecord(commit, committed),
    records: records.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    comparisons: comparisons.toSorted((a, b) => (a.cartridgeId < b.cartridgeId ? -1 : 1)),
    summaryAll: summarizeComparisons(comparisons),
    summaryDirectSlug: summarizeComparisons(comparisons.filter((c) => c.directSlug)),
  }
}

function readCaliberFolder(calibersDir: string): Map<string, CsrCaliber> {
  const out = new Map<string, CsrCaliber>()
  for (const file of readdirSync(calibersDir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const parsed = csrCaliberSchema.parse(JSON.parse(readFileSync(join(calibersDir, file), 'utf8')))
    out.set(file.slice(0, -5), parsed)
  }
  return out
}

function readExistingCatalog(recordsDir: string) {
  const cartridgesDir = join(recordsDir, 'cartridges')
  const capacitiesDir = join(recordsDir, 'capacities')
  const cartridges = readdirSync(cartridgesDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(cartridgesDir, f), 'utf8')) as Cartridge)
  const existingCapacities = new Map<string, number>()
  for (const file of readdirSync(capacitiesDir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    if (file.endsWith(`${recordSuffix}.json`)) continue
    const cap = JSON.parse(readFileSync(join(capacitiesDir, file), 'utf8')) as CatalogueCaseCapacity
    const cid = parseRef(cap.cartridge)?.id ?? cap.cartridge
    existingCapacities.set(cid, cap.waterCapacity.value)
  }
  return { cartridges, existingCapacities }
}

function syncCartridgeDefaults(recordsDir: string, writtenIds: ReadonlySet<string>) {
  const cartridgesDir = join(recordsDir, 'cartridges')
  for (const file of readdirSync(cartridgesDir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const path = join(cartridgesDir, file)
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown> & {
      id: string
      defaults?: Record<string, unknown>
    }
    const targetId = `${raw.id}${recordSuffix}`
    const current = typeof raw.defaults?.['capacity'] === 'string' ? raw.defaults['capacity'] : undefined
    if (writtenIds.has(targetId) && current === undefined) {
      const defaults = { capacity: `catalogue:${targetId}`, ...(raw.defaults ?? {}) }
      const updated = replaceOrInsertDefaults(raw, defaults)
      writeFileSync(path, recordText(updated))
    } else if (!writtenIds.has(targetId) && current === `catalogue:${targetId}`) {
      const rest = Object.fromEntries(Object.entries(raw.defaults ?? {}).filter(([k]) => k !== 'capacity'))
      const updated = replaceOrInsertDefaults(raw, Object.keys(rest).length > 0 ? rest : undefined)
      writeFileSync(path, recordText(updated))
    }
  }
}

function replaceOrInsertDefaults(
  raw: Record<string, unknown>,
  defaults: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const entries: [string, unknown][] = []
  let placed = false
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'defaults') continue
    if (k === 'provenance' && !placed && defaults !== undefined) {
      entries.push(['defaults', defaults])
      placed = true
    }
    entries.push([k, v])
  }
  if (!placed && defaults !== undefined) entries.push(['defaults', defaults])
  return Object.fromEntries(entries)
}

/** Writes or updates CSR capacity records, their source record, and cartridge default pointers in `recordsDir`. */
export function applyToRecordsDir(
  calibersDir: string,
  recordsDir: string,
  options: { includeDrawing?: boolean; commit?: string; committed?: string } = {},
) {
  const calibers = readCaliberFolder(calibersDir)
  const catalog = readExistingCatalog(recordsDir)
  const converted = convertChamberSimCapacities(calibers, catalog, options)
  if (converted.summaryAll.rmsRelativeError > 0.05 || converted.summaryAll.maxAbsRelativeError > 0.1) {
    throw new Error(`CSR capacity overlap check exceeded tolerance: rms=${converted.summaryAll.rmsRelativeError}`)
  }
  const capacitiesDir = join(recordsDir, 'capacities')
  const sourcesDir = join(recordsDir, 'sources')
  const writtenIds = new Set(converted.records.map((r) => r.id))
  for (const file of readdirSync(capacitiesDir).filter((f) => f.endsWith(`${recordSuffix}.json`))) {
    if (!writtenIds.has(file.slice(0, -5))) rmSync(join(capacitiesDir, file))
  }
  const sourcePath = join(sourcesDir, `${converted.source.id}.json`)
  if (converted.records.length > 0) writeFileSync(sourcePath, recordText(converted.source))
  else if (existsSync(sourcePath)) rmSync(sourcePath)
  for (const record of converted.records) {
    writeFileSync(join(capacitiesDir, `${record.id}.json`), recordText(record))
  }
  syncCartridgeDefaults(recordsDir, writtenIds)
  return converted
}

/** CLI entry point for converting and checking ChamberSim Reloaded case capacities. */
export function main(args: readonly string[], cwd = process.cwd()): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      from: { type: 'string' },
      records: { type: 'string' },
      'without-drawing': { type: 'boolean', default: false },
      commit: { type: 'string' },
      committed: { type: 'string' },
    },
  })
  if (!values.from) {
    console.error(
      'usage: catalog:chambersim-capacities --from <csr calibers dir> [--records <dir>] [--without-drawing]',
    )
    return 2
  }
  const result = applyToRecordsDir(
    resolve(cwd, values.from),
    values.records ? resolve(cwd, values.records) : defaultRecordsDir,
    {
      includeDrawing: !values['without-drawing'],
      ...(values.commit && { commit: values.commit }),
      ...(values.committed && { committed: values.committed }),
    },
  )
  const drawn = result.records.filter((r) => r.fromDrawing).length
  const pct = (x: number) => `${(100 * x).toFixed(2)}%`
  const s23 = result.summaryDirectSlug
  const s24 = result.summaryAll
  console.log(
    `wrote ${result.records.length} capacities (${result.records.length - drawn} published, ${drawn} fromDrawing)`,
  )
  console.log(
    `overlap direct (${s23.count}): mean ${pct(s23.meanRelativeError)}, sd ${pct(s23.sdRelativeError)}, rms ${pct(s23.rmsRelativeError)}, max ${pct(s23.maxAbsRelativeError)}`,
  )
  console.log(
    `overlap all (${s24.count}): mean ${pct(s24.meanRelativeError)}, sd ${pct(s24.sdRelativeError)}, rms ${pct(s24.rmsRelativeError)}, max ${pct(s24.maxAbsRelativeError)}`,
  )
  return 0
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), process.env['INIT_CWD'] ?? process.cwd())
