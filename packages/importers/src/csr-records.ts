// ChamberSim Reloaded bullet files (`.csrbullets`) and database record exports (`.json`) as record candidates; mapping and reasons in `apps/docs/docs/data/grt-load-files.md`, written from the program's `docs/BULLET_FILE.md` and `data/README.md`

import type { Bullet } from '@rangefoundry/schema'
import { conversions } from '@rangefoundry/units'
import { type Candidate, refuseFile } from './diagnostics.ts'
import { clip, type GrtLoadRead, type LoadDiagnostic, makerOf, named } from './grtload.ts'

/** The `format` of a bullet file and the `version` the reader was written for. */
const bulletFileFormat = 'ChamberSimReloaded bullets'
const bulletFileVersion = 1
const grain = conversions.gr.factor / conversions.g.factor

/** Rounds a converted value to 9 decimals: the factors and the source values are exact well within them, so this only drops binary noise. */
const exact = (x: number) => Number(x.toFixed(9))

/** The columns of a projectile record that map to a bullet: lengths in mm, the mass in grain. */
export interface ChamberSimProjectile {
  caliber?: string | undefined
  gdia: number
  glen: number
  gmass: number
  gtailtype?: number | undefined
  gtaildiaB?: number | undefined
  gtailh?: number | undefined
  gmaterial?: string | undefined
  g1bc?: number | undefined
  g7bc?: number | undefined
  descr?: string | undefined
}

/**
 * The bullet fields of a ChamberSim Reloaded projectile record, in stored units: a boat tail
 * (`gtailtype` 2) as the base, a hollow base (1) in the note, `gmaterial` `lead` as a lead core,
 * coefficients above 0. The catalog's ChamberSim Reloaded set converts its bullets with it too.
 */
export function chamberSimBulletFields(
  p: ChamberSimProjectile,
): Pick<
  Bullet,
  'caliber' | 'diameter' | 'mass' | 'length' | 'base' | 'construction' | 'ballisticCoefficients' | 'note'
> {
  const base: Bullet['base'] =
    p.gtailtype === 2
      ? {
          type: 'boat-tail',
          ...(p.gtaildiaB && { diameter: { value: p.gtaildiaB } }),
          ...(p.gtailh && { length: { value: p.gtailh } }),
        }
      : undefined
  const coefficients = (['G1', 'G7'] as const).flatMap((dragModel) => {
    const value = dragModel === 'G1' ? p.g1bc : p.g7bc
    return value && value > 0 ? [{ dragModel, value }] : []
  })
  const note = p.gtailtype === 1 ? (p.descr ? `${p.descr}; hollow base` : 'Hollow base') : p.descr
  return {
    ...(p.caliber && { caliber: p.caliber }),
    diameter: { value: p.gdia },
    mass: { value: exact(p.gmass * grain) },
    length: { value: p.glen },
    ...(base && { base }),
    ...(p.gmaterial && { construction: { raw: p.gmaterial, core: { material: 'lead' as const } } }),
    ...(coefficients.length > 0 && { ballisticCoefficients: coefficients }),
    ...(note && { note }),
  }
}

type Table = 'projectile' | 'propellant' | 'caliber'
type Row = Record<string, unknown>

/** The columns each table reads, and those it needs to make a record. Every other column with a value is listed as not read. */
const read: Record<Table, { texts: string[]; numbers: string[]; needed: string[] }> = {
  projectile: {
    texts: ['mname', 'pname', 'lotid', 'caliber', 'gmaterial', 'descr'],
    numbers: ['gdia', 'glen', 'gmass', 'gtailtype', 'gtaildiaB', 'gtailh', 'g1bc', 'g7bc'],
    needed: ['pname', 'gdia', 'glen', 'gmass'],
  },
  propellant: { texts: ['mname', 'pname', 'lotid', 'descr'], numbers: ['pcd'], needed: ['pname'] },
  caliber: { texts: ['cipname'], numbers: ['L3', 'c_Z', 'c_Q', 'Pmax'], needed: ['cipname'] },
}

const isRow = (x: unknown): x is Row => typeof x === 'object' && x !== null && !Array.isArray(x)

/** The table of a record by the columns only it has. */
function tableOf(r: Row): Table | undefined {
  if ('cipname' in r) return 'caliber'
  if ('Ba' in r || 'Qex' in r) return 'propellant'
  if ('gdia' in r || 'gmass' in r) return 'projectile'
  return undefined
}

/** A column that holds nothing: absent, empty text, or 0, which the program writes for an empty number. */
const empty = (v: unknown) => v === undefined || v === null || v === '' || v === 0

/** The values of `r` its table reads, each of the right type; undefined, with a warning, when a needed one is missing or not above 0. */
function valuesOf(r: Row, table: Table, at: string, unmapped: Set<string>, warnings: LoadDiagnostic[]) {
  const { texts, numbers, needed } = read[table]
  const values: Record<string, string | number> = {}
  for (const [column, v] of Object.entries(r)) {
    const isText = texts.includes(column) && typeof v === 'string' && v.trim() !== ''
    const isNumber = numbers.includes(column) && typeof v === 'number' && Number.isFinite(v) && v > 0
    if (isText) values[column] = v.trim()
    else if (isNumber) values[column] = v
    else if (!empty(v)) unmapped.add(`${table}.${column}`)
  }
  const missing = needed.find((column) => values[column] === undefined)
  if (missing === undefined) return values
  const label = typeof values['pname'] === 'string' ? values['pname'] : (values['cipname'] ?? '')
  warnings.push({ code: 'recordNotRead', params: { at, label: String(label).slice(0, 200), field: missing } })
  return undefined
}

const text = (v: Record<string, string | number>, column: string) =>
  typeof v[column] === 'string' ? clip(v[column]) : undefined
const number = (v: Record<string, string | number>, column: string) =>
  typeof v[column] === 'number' ? v[column] : undefined

/** The name and lot of a record, the lot in brackets: maker, name and lot tell records apart in the program. */
const withLot = (name: string, v: Record<string, string | number>) => {
  const lot = text(v, 'lotid')
  return clip(lot ? `${name} (${lot})` : name) ?? ''
}

/** The bullet of a projectile record, after its maker's candidate when the record or the file names one. */
function bulletOf(v: Record<string, string | number>, maker: string | undefined): Candidate[] {
  const name = withLot(text(v, 'pname') ?? '', v)
  const makerName = text(v, 'mname') ?? maker
  const m = makerName ? makerOf(makerName) : undefined
  const fields = chamberSimBulletFields({
    caliber: text(v, 'caliber'),
    gdia: number(v, 'gdia') ?? 0,
    glen: number(v, 'glen') ?? 0,
    gmass: number(v, 'gmass') ?? 0,
    gtailtype: number(v, 'gtailtype'),
    gtaildiaB: number(v, 'gtaildiaB'),
    gtailh: number(v, 'gtailh'),
    gmaterial: text(v, 'gmaterial'),
    g1bc: number(v, 'g1bc'),
    g7bc: number(v, 'g7bc'),
    descr: clip(text(v, 'descr'), 2000),
  })
  const data = { origin: 'user' as const, ...(m && { manufacturer: m.ref }), overrides: { name, ...fields } }
  const bullet: Candidate = { kind: 'bullet', ...named('bullet', name, data) }
  return m ? [m.candidate, bullet] : [bullet]
}

/** The powder of a propellant record: maker, name and lot in its name, the bulk density from kg/m3 to g/cm3. */
function powderOf(v: Record<string, string | number>): Candidate {
  const name = withLot([text(v, 'mname'), text(v, 'pname')].filter(Boolean).join(' '), v)
  const pcd = number(v, 'pcd')
  const note = clip(text(v, 'descr'), 2000)
  const draft = { ...(pcd && { bulkDensity: { value: exact(pcd / 1000) } }), ...(note && { note }) }
  return { kind: 'powder', ...named('powder', name, { origin: 'user' as const, draft }) }
}

/** The cartridge of a caliber record with the values the load reader also takes: case length, groove diameter, bore area, maximum pressure. */
function cartridgeOf(v: Record<string, string | number>): Candidate {
  const name = text(v, 'cipname') ?? ''
  const spec = (
    column: string,
    symbol: string,
    quantity: 'length' | 'area' | 'pressure',
    side?: 'cartridge' | 'chamber',
  ) => {
    const value = number(v, column)
    return value === undefined ? [] : [{ ...(side && { side }), symbol, quantity, value }]
  }
  const values = [
    ...spec('L3', 'L3', 'length', 'cartridge'),
    ...spec('c_Z', 'Z', 'length', 'chamber'),
    ...spec('c_Q', 'Q', 'area', 'chamber'),
    ...spec('Pmax', 'Pmax', 'pressure'),
  ]
  const data = { origin: 'user' as const, overrides: { name, ...(values.length > 0 && { values }) } }
  return { kind: 'cartridge', ...named('cartridge', name, data) }
}

/** The records of the file and the maker its header names: a bullet file's `bullets`, or the record or array of records itself. */
function rowsOf(json: unknown, warnings: LoadDiagnostic[], unmapped: Set<string>) {
  if (isRow(json) && json['format'] === bulletFileFormat) {
    const { format, version, manufacturer, bullets, source, date, ...rest } = json
    if (version !== bulletFileVersion)
      warnings.push({
        code: 'otherFormat',
        params: { format: String(version).slice(0, 20), expected: String(bulletFileVersion) },
      })
    for (const [key, v] of Object.entries({ source, date, ...rest })) if (!empty(v)) unmapped.add(key)
    if (!Array.isArray(bullets)) refuseFile('noRecords')
    const maker = typeof manufacturer === 'string' ? clip(manufacturer.trim()) : undefined
    return { rows: bullets, prefix: 'bullets', maker }
  }
  if (Array.isArray(json)) return { rows: json, prefix: 'records', maker: undefined }
  if (isRow(json)) return { rows: [json], prefix: 'records', maker: undefined }
  return refuseFile('noRecords')
}

/**
 * The record candidates of a ChamberSim Reloaded bullet file (`format` `ChamberSimReloaded bullets`,
 * `version` 1, a `manufacturer` and the `bullets`) or of its database export (one record, or an array
 * of records, of the projectiles, propellants or calibers table): a user bullet after its maker, a
 * powder or a cartridge per record. Values are converted from the database units to the stored ones;
 * an empty text or a 0 holds nothing. A record of no known table, or without its name or, for a bullet,
 * a diameter, length and mass above 0, is not read, with a warning; every other column with a value is
 * listed as not read. Ids come from the content, so a file read again gives the same ids. Throws with
 * the reason on a file that is no JSON or holds no record. The caller makes each candidate a record
 * and checks it with the user record schema.
 */
export function readCsrRecords(json: string): GrtLoadRead {
  let parsed: unknown
  try {
    parsed = JSON.parse(json.replace(/^﻿/, ''))
  } catch {
    refuseFile('noRecords')
  }
  const warnings: LoadDiagnostic[] = []
  const unmapped = new Set<string>()
  const { rows, prefix, maker } = rowsOf(parsed, warnings, unmapped)
  const candidates: Candidate[] = []
  const seen = new Set<string>()
  rows.forEach((row: unknown, index) => {
    const at = `${prefix}.${index}`
    const table = isRow(row) ? (prefix === 'bullets' ? 'projectile' : tableOf(row)) : undefined
    if (!isRow(row) || !table) {
      warnings.push({ code: 'recordNotRead', params: { at, label: '', field: 'table' } })
      return
    }
    const v = valuesOf(row, table, at, unmapped, warnings)
    if (!v) return
    const made = table === 'projectile' ? bulletOf(v, maker) : [table === 'propellant' ? powderOf(v) : cartridgeOf(v)]
    for (const c of made) {
      if (seen.has(c.key)) continue
      seen.add(c.key)
      candidates.push(c)
    }
  })
  if (candidates.length === 0 && rows.length === 0) refuseFile('noRecords')
  return { candidates, unmapped: [...unmapped], warnings }
}
