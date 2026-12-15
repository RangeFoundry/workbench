import { type UserRecord, userRecord } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { readCsrRecords, readCsrTables } from '../src/index.ts'
import { recordOf } from './record-of.ts'
import { refusal } from './refusal.ts'

/** The read of `json` with the records the app makes of its candidates. */
function read(json: unknown) {
  const r = readCsrRecords(JSON.stringify(json))
  return { ...r, records: r.candidates.map(recordOf) }
}

const sorted = (xs: string[]) => xs.toSorted((a, b) => a.localeCompare(b))

/** An invented bullet file of an invented maker. */
const bulletFile = {
  format: 'ChamberSimReloaded bullets',
  version: 1,
  manufacturer: 'Inventa Arms',
  source: 'https://bullets.example/data',
  date: '2026-01-15',
  bullets: [
    {
      pname: 'Match BT .284 162 gr',
      caliber: '.284',
      gdia: 7.21,
      glen: 33.4,
      gmass: 162,
      gtailtype: 2,
      gtaildiaA: 7.21,
      gtaildiaB: 6.1,
      gtailh: 4.2,
      g1bc: 0.6,
      g7bc: 0,
      gpressure: 250,
    },
    {
      pname: 'Cast HB .358 158 gr',
      mname: 'Leadworks',
      lotid: 'B2',
      gdia: 9.12,
      glen: 17.5,
      gmass: 158,
      gtailtype: 1,
      gtailh: 3,
      gmaterial: 'lead',
    },
    { pname: 'No length', gdia: 7.21, glen: 0, gmass: 140 },
  ],
}

describe('readCsrRecords: bullet files', () => {
  it('reads each bullet after its maker, in stored units', () => {
    const { records } = read(bulletFile)
    for (const r of records) expect(userRecord.safeParse(r).success, r.kind).toBe(true)
    expect(records.map((r) => [r.kind, r.name])).toEqual([
      ['manufacturer', 'Inventa Arms'],
      ['bullet', 'Match BT .284 162 gr'],
      ['manufacturer', 'Leadworks'],
      ['bullet', 'Cast HB .358 158 gr (B2)'],
    ])
    const [inventa, match] = records as Extract<UserRecord, { kind: 'bullet' }>[]
    expect(match?.data).toEqual({
      origin: 'user',
      manufacturer: `user:${inventa?.id}`,
      overrides: {
        name: 'Match BT .284 162 gr',
        caliber: '.284',
        diameter: { value: 7.21 },
        mass: { value: 10.49742342 },
        length: { value: 33.4 },
        base: { type: 'boat-tail', diameter: { value: 6.1 }, length: { value: 4.2 } },
        ballisticCoefficients: [{ dragModel: 'G1', value: 0.6 }],
      },
    })
  })
})

describe('readCsrRecords: bullet files, columns not read', () => {
  it('reads a hollow-base lead bullet, skips a bullet without a length and lists the columns not read', () => {
    const { records, unmapped, warnings } = read(bulletFile)
    const [, , leadworks, cast] = records as Extract<UserRecord, { kind: 'bullet' }>[]
    expect(cast?.data).toEqual({
      origin: 'user',
      manufacturer: `user:${leadworks?.id}`,
      overrides: {
        name: 'Cast HB .358 158 gr (B2)',
        diameter: { value: 9.12 },
        mass: { value: 10.23822778 },
        length: { value: 17.5 },
        construction: { raw: 'lead', core: { material: 'lead' } },
        note: 'Hollow base',
      },
    })
    expect(warnings).toEqual([
      { code: 'recordNotRead', params: { at: 'bullets.2', label: 'No length', field: 'glen' } },
    ])
    expect(sorted(unmapped)).toEqual([
      'date',
      'projectile.gpressure',
      'projectile.gtaildiaA',
      'projectile.gtailh',
      'source',
    ])
  })

  it('reads only lead as a bullet material and keeps a long description', () => {
    const descr = 'x'.repeat(500)
    const { records, unmapped } = read({
      ...bulletFile,
      bullets: [{ ...bulletFile.bullets[0], gmaterial: 'copper', descr }],
    })
    const bullet = records.find((r): r is Extract<UserRecord, { kind: 'bullet' }> => r.kind === 'bullet')
    expect(bullet?.data.overrides?.construction).toBeUndefined()
    expect(bullet?.data.overrides?.note).toBe(descr)
    expect(unmapped).toContain('projectile.gmaterial')
  })

  it('gives the same ids on a second read and warns on another version', () => {
    expect(read(bulletFile).records.map((r) => r.id)).toEqual(read(bulletFile).records.map((r) => r.id))
    expect(read({ ...bulletFile, version: 2 }).warnings[0]).toEqual({
      code: 'otherFormat',
      params: { format: '2', expected: '1' },
    })
  })
})

/** An invented propellant and caliber record of the program's export. */
const propellant = {
  mname: 'Testpowder Co',
  pname: 'TP 20',
  lotid: '2026-03',
  Ba: 0.61,
  Qex: 3900,
  k: 1.23,
  a0: 1.1,
  z1: 0.4,
  z2: 0.8,
  pc: 1600,
  pcd: 905,
  pt: 21,
  tcc: 0,
  descr: 'Invented for a test',
}
const caliber = { cipname: '7.1 x 48 Testcal', L3: 48, c_Z: 7.24, c_Q: 40.1, Pmax: 4000, V: 52.5, R1: 11.9 }

describe('readCsrRecords: database record exports', () => {
  it('reads a propellant and a caliber record into a powder and a cartridge, listing the columns not read', () => {
    const { records, unmapped, warnings } = read([propellant, caliber, { name: 'other' }])
    for (const r of records) expect(userRecord.safeParse(r).success, r.kind).toBe(true)
    expect(records.map((r) => [r.kind, r.name])).toEqual([
      ['powder', 'Testpowder Co TP 20 (2026-03)'],
      ['cartridge', '7.1 x 48 Testcal'],
    ])
    expect(sorted(unmapped)).toEqual(
      sorted([
        'propellant.Ba',
        'propellant.Qex',
        'propellant.k',
        'propellant.a0',
        'propellant.z1',
        'propellant.z2',
        'propellant.pc',
        'propellant.pt',
        'caliber.V',
        'caliber.R1',
      ]),
    )
    expect(warnings).toEqual([{ code: 'recordOfNoTable', params: { at: 'records.2' } }])
  })
})

describe('readCsrRecords: database record values', () => {
  it('converts the values of a propellant and a caliber record', () => {
    const { records } = read([propellant, caliber])
    expect(records.map((r) => [r.kind, r.name, r.data])).toEqual([
      [
        'powder',
        'Testpowder Co TP 20 (2026-03)',
        { origin: 'user', draft: { bulkDensity: { value: 0.905 }, note: 'Invented for a test' } },
      ],
      [
        'cartridge',
        '7.1 x 48 Testcal',
        {
          origin: 'user',
          overrides: {
            name: '7.1 x 48 Testcal',
            values: [
              { side: 'cartridge', symbol: 'L3', quantity: 'length', value: 48 },
              { side: 'chamber', symbol: 'Z', quantity: 'length', value: 7.24 },
              { side: 'chamber', symbol: 'Q', quantity: 'area', value: 40.1 },
              { symbol: 'Pmax', quantity: 'pressure', value: 4000 },
            ],
          },
        },
      ],
    ])
  })
})

describe('readCsrRecords: single records and refused files', () => {
  it('reads one projectile record as a bullet without a maker record when it names none', () => {
    const { records } = read({ pname: 'Plain .224 55 gr', gdia: 5.69, glen: 18.5, gmass: 55 })
    expect(records.map((r) => r.kind)).toEqual(['bullet'])
  })

  it('refuses a file that is no JSON, an empty array and a bullet file without bullets', () => {
    for (const text of ['<ChamberSimReloaded/>', '[]', JSON.stringify({ ...bulletFile, bullets: 'none' })])
      expect(
        refusal(() => readCsrRecords(text)),
        text,
      ).toEqual({ code: 'noRecords', params: {} })
  })
})

describe('readCsrTables', () => {
  it('reads the rows of the projectile and propellant tables and counts the tables not imported', () => {
    const r = readCsrTables(
      { projectile: [{ pname: 'Plain .308 150 gr', gdia: 7.82, glen: 28.1, gmass: 150 }], propellant: [propellant] },
      { caliber: 3, image: 0 },
    )
    expect(r.candidates.map((c) => [c.kind, c.name])).toEqual([
      ['bullet', 'Plain .308 150 gr'],
      ['powder', 'Testpowder Co TP 20 (2026-03)'],
    ])
    expect(r.warnings).toEqual([{ code: 'tableNotImported', params: { table: 'caliber', count: 3 } }])
  })

  it('refuses tables without a row', () => {
    expect(refusal(() => readCsrTables({ projectile: [], propellant: [] }, { caliber: 3 })).code).toBe('noRecords')
  })
})
