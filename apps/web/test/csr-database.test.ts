import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { readCsrDatabase } from '../src/lib/csr-database.ts'
import { loadFormatOf, readLoadFile } from '../src/lib/load-file-formats.ts'

/** An invented database in the program's table layout, cut to the columns the test needs. */
async function database(projectile: 'table' | 'view' = 'table') {
  const SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(`CREATE TABLE propellant (id INTEGER PRIMARY KEY, mname TEXT, pname TEXT, lotid TEXT, pcd FLOAT, geloescht INTEGER);
    INSERT INTO propellant VALUES (7, 'Testpowder Co', 'TP 20', '', 905, 0), (8, 'Testpowder Co', 'TP 30', '', 950, 1);
    CREATE TABLE caliber (id INTEGER PRIMARY KEY, cipname TEXT, geloescht INTEGER);
    INSERT INTO caliber VALUES (1, '7.1 x 48 Testcal', 0), (2, '7.2 x 50 Testcal', 0), (3, 'Gone', 1);
    CREATE TABLE image (id INTEGER PRIMARY KEY, uuid TEXT, data TEXT, geloescht INTEGER);
    INSERT INTO image VALUES (1, 'u1', 'AAAA', 0);`)
  db.run(
    projectile === 'table'
      ? `CREATE TABLE projectile (id INTEGER PRIMARY KEY, mname TEXT, pname TEXT, gdia FLOAT, glen FLOAT, gmass FLOAT, geloescht INTEGER);
         INSERT INTO projectile VALUES (4, 'Inventa Arms', 'Match .308 168 gr', 7.82, 31.2, 168, 0), (5, 'Inventa Arms', 'Deleted', 7.82, 30, 150, 1);`
      : `CREATE VIEW projectile AS SELECT 4 AS id, 'Inventa Arms' AS mname, 'From a view' AS pname, 7.82 AS gdia, 31.2 AS glen, 168 AS gmass, 0 AS geloescht;`,
  )
  return db
}

describe('readCsrDatabase', () => {
  it('reads the rows the program has not deleted, without its row ids, and counts the tables not imported', async () => {
    const r = readCsrDatabase(await database())
    expect(r.candidates.map((c) => [c.kind, c.name])).toEqual([
      ['manufacturer', 'Inventa Arms'],
      ['bullet', 'Match .308 168 gr'],
      ['powder', 'Testpowder Co TP 20'],
    ])
    expect(r.unmapped).toEqual([])
    expect(r.warnings).toEqual([
      { code: 'tableNotImported', params: { table: 'caliber', count: 2 } },
      { code: 'tableNotImported', params: { table: 'image', count: 1 } },
    ])
  })

  it('reads no view', async () => {
    const r = readCsrDatabase(await database('view'))
    expect(r.candidates.map((c) => c.name)).toEqual(['Testpowder Co TP 20'])
  })

  it('is told by its SQLite header and read through load-file formats', async () => {
    const dbBytes = (await database()).export()
    expect(loadFormatOf(dbBytes)?.name).toBe('ChamberSim Reloaded database')
    const read = await readLoadFile(dbBytes)
    if (!read.ok) throw new Error(read.reason)
    expect(read.records.map((r) => [r.kind, r.name])).toEqual([
      ['manufacturer', 'Inventa Arms'],
      ['bullet', 'Match .308 168 gr'],
      ['powder', 'Testpowder Co TP 20'],
    ])
  })
})
