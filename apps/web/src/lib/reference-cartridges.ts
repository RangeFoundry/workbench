/** Resolves catalogue cartridges matching the active caliber chip into dimensions for reference-object detection. */
import { fromSi, parseRef } from '@rangefoundry/schema'
import type { ReferenceCartridge } from '@rangefoundry/target-recognition'
import { storedRecord } from '@/platform/user-store.ts'
import { fetchRecord } from './api-fetch.ts'
import type { CartridgeDetail } from './api-types.ts'
import { ownCartridges } from './caliber-candidates.ts'
import { fetchCartridgeCatalogue } from './record-choosers.ts'

/** Maximum cartridge records fetched for one photo scale search. */
const MAX_CARTRIDGES = 12

/** Inputs from the shot-group editor used to select candidate catalogue cartridges. */
export type ReferenceCartridgeInput = {
  /** Active hole or bullet diameter, m; ignored when `isGuess` is true. */
  diameterM?: number | undefined
  /** True when `diameterM` is only the unconfigured fallback guess. */
  isGuess?: boolean | undefined
  /** Catalogue cartridge ids of the active caliber class, when known. */
  classCartridges?: readonly string[] | undefined
  /** Saved load record id when the sheet belongs to a workbench load. */
  loadId?: string | undefined
}

/** Extracts `L3`, `L6`, `R1`, `P1`, `G1` (mm) from a C.I.P. cartridge detail record. */
export function cartridgeDimensions(
  c: Pick<CartridgeDetail, 'id' | 'name' | 'values'>,
): ReferenceCartridge | undefined {
  const get = (symbol: string) =>
    c.values.find((v) => v.side === 'cartridge' && v.symbol === symbol)?.value
  const caseLengthMm = get('L3')
  const rimDiameterMm = get('R1')
  const baseDiameterMm = get('P1')
  if (!(caseLengthMm && caseLengthMm > 0) || !(rimDiameterMm || baseDiameterMm)) return undefined
  return {
    id: c.id,
    name: c.name,
    caseLengthMm,
    cartridgeLengthMm: get('L6'),
    rimDiameterMm,
    baseDiameterMm,
    bulletDiameterMm: get('G1'),
  }
}

/** Resolves candidate catalogue cartridges matching the active caliber chip, load or user's own cartridges. */
export async function referenceCartridgesFor(
  input: ReferenceCartridgeInput,
): Promise<ReferenceCartridge[]> {
  const [loadCartridge, mine] = await Promise.all([
    loadCartridgeId(input.loadId),
    ownCartridges().catch(() => new Set<string>()),
  ])
  const ids = await candidateIds(input, loadCartridge, mine)
  if (!ids.length) return []
  const records = await Promise.all(
    ids
      .slice(0, MAX_CARTRIDGES)
      .map((id) => fetchRecord<CartridgeDetail>('cartridges', id).catch(() => undefined)),
  )
  return records.flatMap((r) => {
    const dims = r ? cartridgeDimensions(r) : undefined
    return dims ? [dims] : []
  })
}

async function loadCartridgeId(loadId: string | undefined): Promise<string | undefined> {
  if (!loadId) return undefined
  const record = await storedRecord(loadId).catch(() => undefined)
  const raw = record?.kind === 'load' ? record.data.cartridge : undefined
  const ref = raw ? parseRef(raw) : undefined
  return ref?.scope === 'catalogue' ? ref.id : undefined
}

async function candidateIds(
  input: ReferenceCartridgeInput,
  loadCartridge: string | undefined,
  mine: ReadonlySet<string>,
): Promise<string[]> {
  const ordered: string[] = []
  const add = (id: string | undefined) => {
    if (id && !ordered.includes(id)) ordered.push(id)
  }
  add(loadCartridge)
  if (input.classCartridges?.length) {
    for (const id of input.classCartridges) if (mine.has(id)) add(id)
    for (const id of input.classCartridges) add(id)
    return ordered
  }
  if (!input.diameterM || input.isGuess) {
    for (const id of mine) add(id)
    return ordered
  }
  const mm = fromSi('length', input.diameterM)
  const all = await fetchCartridgeCatalogue().catch(() => [])
  const near = all
    .filter((c) => c.maxBulletDiameter !== undefined && Math.abs(c.maxBulletDiameter - mm) <= 0.45)
    .toSorted(
      (a, b) =>
        (mine.has(a.id) ? 0 : 1) - (mine.has(b.id) ? 0 : 1) ||
        Math.abs((a.maxBulletDiameter ?? 0) - mm) - Math.abs((b.maxBulletDiameter ?? 0) - mm),
    )
  for (const c of near) add(c.id)
  return ordered
}
