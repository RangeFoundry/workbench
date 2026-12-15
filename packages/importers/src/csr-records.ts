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

const baseOf = (p: ChamberSimProjectile): Bullet['base'] =>
  p.gtailtype === 2
    ? {
        type: 'boat-tail',
        ...(p.gtaildiaB && { diameter: { value: p.gtaildiaB } }),
        ...(p.gtailh && { length: { value: p.gtailh } }),
      }
    : undefined

const coefficientsOf = (p: ChamberSimProjectile) =>
  (['G1', 'G7'] as const).flatMap((dragModel) => {
    const value = dragModel === 'G1' ? p.g1bc : p.g7bc
    return value && value > 0 ? [{ dragModel, value }] : []
  })

function noteOf(p: ChamberSimProjectile) {
  if (p.gtailtype !== 1) return p.descr
  return p.descr ? `${p.descr}; hollow base` : 'Hollow base'
}

/** The bullet fields {@link chamberSimBulletFields} fills. */
export type ChamberSimBulletFields = Pick<
  Bullet,
  'caliber' | 'diameter' | 'mass' | 'length' | 'base' | 'construction' | 'ballisticCoefficients' | 'note'
>

/**
 * The bullet fields of a ChamberSim Reloaded projectile record, in stored units: a boat tail
 * (`gtailtype` 2) as the base, a hollow base (1) in the note, `gmaterial` `lead` as a lead core,
 * coefficients above 0. The catalog's ChamberSim Reloaded set converts its bullets with it too.
 */
export function chamberSimBulletFields(p: ChamberSimProjectile): ChamberSimBulletFields {
  const base = baseOf(p)
  const coefficients = coefficientsOf(p)
  const note = noteOf(p)
  return {
    ...(p.caliber && { caliber: p.caliber }),
    diameter: { value: p.gdia },
    mass: { value: exact(p.gmass * grain) },
    length: { value: p.glen },
    ...(base && { base }),
    ...(p.gmaterial === 'lead' && { construction: { raw: p.gmaterial, core: { material: 'lead' as const } } }),
    ...(coefficients.length > 0 && { ballisticCoefficients: coefficients }),
    ...(note && { note }),
  }
}

type Table = 'projectile' | 'propellant' | 'caliber'
type Row = Record<string, unknown>
type Values = Record<string, string | number>
/** Where a read lists the columns it does not read and its warnings. */
type Sink = { unmapped: Set<string>; warnings: LoadDiagnostic[] }

const isText = (v: unknown) => typeof v === 'string' && v.trim() !== ''
const isPositive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0
const isBoatTail = (_: unknown, r: Row) => r['gtailtype'] === 2

/** The test each column a table reads must pass; a column without one, or with a value that fails it, is listed as not read. */
const columns: Record<Table, Record<string, (v: unknown, r: Row) => boolean>> = {
  projectile: {
    mname: isText,
    pname: isText,
    lotid: isText,
    caliber: isText,
    descr: isText,
    gmaterial: (v) => v === 'lead',
    gdia: isPositive,
    glen: isPositive,
    gmass: isPositive,
    g1bc: isPositive,
    g7bc: isPositive,
    gtailtype: (v) => v === 1 || v === 2,
    gtaildiaB: (v, r) => isBoatTail(v, r) && isPositive(v),
    gtailh: (v, r) => isBoatTail(v, r) && isPositive(v),
  },
  propellant: { mname: isText, pname: isText, lotid: isText, descr: isText, pcd: isPositive },
  caliber: { cipname: isText, L3: isPositive, c_Z: isPositive, c_Q: isPositive, Pmax: isPositive },
}
/** The columns a table needs to make a record. */
const needed: Record<Table, string[]> = {
  projectile: ['pname', 'gdia', 'glen', 'gmass'],
  propellant: ['pname'],
  caliber: ['cipname'],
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

/** The value of a column its table reads and its test passes, a text trimmed; undefined otherwise. */
function columnValue(r: Row, table: Table, column: string, v: unknown) {
  const tests = columns[table]
  const passes = Object.hasOwn(tests, column) && tests[column]?.(v, r) === true
  if (passes && typeof v === 'string') return v.trim()
  return passes && typeof v === 'number' ? v : undefined
}

/** The values of `r` its table reads; undefined, with a warning, when a needed one is missing. */
function valuesOf(r: Row, table: Table, at: string, { unmapped, warnings }: Sink): Values | undefined {
  const values: Values = {}
  for (const [column, v] of Object.entries(r)) {
    const value = columnValue(r, table, column, v)
    if (value !== undefined) values[column] = value
    else if (!empty(v)) unmapped.add(`${table}.${column}`)
  }
  const missing = needed[table].find((column) => values[column] === undefined)
  const label = String(values['pname'] ?? values['cipname'] ?? '').slice(0, 200)
  if (missing !== undefined) warnings.push({ code: 'recordNotRead', params: { at, label, field: missing } })
  return missing === undefined ? values : undefined
}

const text = (v: Values, column: string, max?: number) =>
  typeof v[column] === 'string' ? clip(v[column], max) : undefined
const number = (v: Values, column: string) => (typeof v[column] === 'number' ? v[column] : undefined)

/** The name and lot of a record, the lot in brackets: maker, name and lot tell records apart in the program. */
const withLot = (name: string, v: Values) => {
  const lot = text(v, 'lotid')
  return clip(lot ? `${name} (${lot})` : name) ?? ''
}

/** The bullet of a projectile record, after its maker's candidate when the record or the file names one. */
function bulletOf(v: Values, maker: string | undefined): Candidate[] {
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
    descr: text(v, 'descr', 2000),
  })
  const data = { origin: 'user' as const, ...(m && { manufacturer: m.ref }), overrides: { name, ...fields } }
  const bullet: Candidate = { kind: 'bullet', ...named('bullet', name, data) }
  return m ? [m.candidate, bullet] : [bullet]
}

/** The powder of a propellant record: maker, name and lot in its name, the bulk density from kg/m3 to g/cm3. */
function powderOf(v: Values): Candidate {
  const name = withLot([text(v, 'mname'), text(v, 'pname')].filter(Boolean).join(' '), v)
  const pcd = number(v, 'pcd')
  const note = text(v, 'descr', 2000)
  const draft = { ...(pcd && { bulkDensity: { value: exact(pcd / 1000) } }), ...(note && { note }) }
  return { kind: 'powder', ...named('powder', name, { origin: 'user' as const, draft }) }
}

/** The cartridge of a caliber record with the values the load reader also takes: case length, groove diameter, bore area, maximum pressure. */
function cartridgeOf(v: Values): Candidate {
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

/** The bullets of a bullet file and the maker its header names; the other header keys with a value are listed as not read. */
function bulletFileRows(file: Row, { unmapped, warnings }: Sink) {
  const { format, version, manufacturer, bullets, ...rest } = file
  if (version !== bulletFileVersion)
    warnings.push({
      code: 'otherFormat',
      params: { format: String(version).slice(0, 20), expected: String(bulletFileVersion) },
    })
  const maker = isText(manufacturer) ? clip(String(manufacturer).trim()) : undefined
  for (const [key, v] of Object.entries({ ...rest, ...(!maker && { manufacturer }) })) if (!empty(v)) unmapped.add(key)
  return { rows: Array.isArray(bullets) ? bullets : [], prefix: 'bullets', maker }
}

/** The records of the file and the maker its header names: a bullet file's `bullets`, or the record or array of records itself. */
function rowsOf(json: unknown, sink: Sink): { rows: unknown[]; prefix: string; maker: string | undefined } {
  if (isRow(json) && json['format'] === bulletFileFormat) return bulletFileRows(json, sink)
  if (Array.isArray(json)) return { rows: json, prefix: 'records', maker: undefined }
  return { rows: isRow(json) ? [json] : [], prefix: 'records', maker: undefined }
}

/** A record of a file and where it sits; `table` undefined when no table this reader knows has it. */
type Located = { at: string; row: unknown; table: Table | undefined }

/** The candidates of `rows`, a user bullet after its maker, a powder or a cartridge per record, each key once. */
function readRows(rows: Located[], maker: string | undefined, sink: Sink): GrtLoadRead {
  const make: Record<Table, (v: Values) => Candidate[]> = {
    projectile: (v) => bulletOf(v, maker),
    propellant: (v) => [powderOf(v)],
    caliber: (v) => [cartridgeOf(v)],
  }
  const candidates: Candidate[] = []
  const seen = new Set<string>()
  for (const { at, row, table } of rows) {
    if (!isRow(row) || !table) {
      sink.warnings.push({ code: 'recordOfNoTable', params: { at } })
      continue
    }
    const v = valuesOf(row, table, at, sink)
    if (!v) continue
    for (const c of make[table](v)) {
      if (seen.has(c.key)) continue
      seen.add(c.key)
      candidates.push(c)
    }
  }
  return { candidates, unmapped: [...sink.unmapped], warnings: sink.warnings }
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
  const sink: Sink = { unmapped: new Set<string>(), warnings: [] }
  const { rows, prefix, maker } = rowsOf(parsed, sink)
  if (rows.length === 0) refuseFile('noRecords')
  const tableOfRow = (row: unknown): Table | undefined => {
    if (!isRow(row)) return undefined
    return prefix === 'bullets' ? 'projectile' : tableOf(row)
  }
  const located = rows.map((row, index) => ({ at: `${prefix}.${index}`, row, table: tableOfRow(row) }))
  return readRows(located, maker, sink)
}

/**
 * The bullets and powders of the projectile and propellant tables of a ChamberSim Reloaded database
 * (`ChamberSimReloaded.db`), each row as the program's record export writes it (no `id`, no
 * `geloescht`), read as {@link readCsrRecords} reads that export. `others` counts the rows of the
 * tables that are not imported, each with a warning. Throws when neither table has a row.
 */
export function readCsrTables(
  tables: Record<'projectile' | 'propellant', unknown[]>,
  others: Record<string, number> = {},
): GrtLoadRead {
  const sink: Sink = { unmapped: new Set<string>(), warnings: [] }
  const located = (['projectile', 'propellant'] as const).flatMap((table) =>
    tables[table].map((row, index) => ({ at: `${table}.${index}`, row, table })),
  )
  if (located.length === 0) refuseFile('noRecords')
  const read = readRows(located, undefined, sink)
  for (const [table, count] of Object.entries(others))
    if (count > 0) read.warnings.push({ code: 'tableNotImported', params: { table, count } })
  return read
}
