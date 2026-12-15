/** ChamberSim Reloaded's own database (`ChamberSimReloaded.db`) read with sql.js; loaded by its format's parse only, so no route carries sql.js or its WebAssembly. */
import { readCsrTables } from '@rangefoundry/importers'
import initSqlJs, { type Database } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'
import { parseWith } from './grt-load-file.ts'
import { type ParsedUserFile, sqliteNotLoadedMessage } from './user-data.ts'

/** The tables of the program's database whose rows are not imported, counted in the report: cartridges, powder photos, guns. */
const notImported = ['caliber', 'image', 'gun'] as const

/** The clause that leaves out the rows the program deleted; none for a table without its `geloescht` column, so a count never refuses a file. */
const live = (db: Database, table: string) =>
  db.exec(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = 'geloescht'`).length > 0
    ? ' WHERE geloescht = 0'
    : ''

/** The rows of `table` the program has not deleted, each as its record export writes it: without `id` and `geloescht`. */
function rowsOf(db: Database, table: string): Record<string, unknown>[] {
  const [result] = db.exec(`SELECT * FROM ${table}${live(db, table)}`)
  if (!result) return []
  return result.values.map((values) =>
    Object.fromEntries(result.columns.flatMap((c, i) => (c === 'id' || c === 'geloescht' ? [] : [[c, values[i]]]))),
  )
}

/** The bullets and powders of an open database, and the row counts of the tables not imported; only tables are read, never a view. */
export function readCsrDatabase(db: Database) {
  const tables = new Set(db.exec(`SELECT name FROM sqlite_master WHERE type = 'table'`)[0]?.values.flat())
  const rows = (table: string) => (tables.has(table) ? rowsOf(db, table) : [])
  const count = (table: string) =>
    tables.has(table) ? Number(db.exec(`SELECT count(*) FROM ${table}${live(db, table)}`)[0]?.values[0]?.[0]) : 0
  return readCsrTables(
    { projectile: rows('projectile'), propellant: rows('propellant') },
    Object.fromEntries(notImported.map((table) => [table, count(table)])),
  )
}

/** A ChamberSim Reloaded database's records, each checked with the user record schema. */
export async function parseCsrDatabase(bytes: Uint8Array): Promise<ParsedUserFile> {
  let SQL: Awaited<ReturnType<typeof initSqlJs>>
  try {
    SQL = await initSqlJs({ locateFile: () => wasmUrl })
  } catch {
    return { ok: false, reason: sqliteNotLoadedMessage }
  }
  return parseWith(() => {
    const db = new SQL.Database(bytes)
    try {
      return readCsrDatabase(db)
    } finally {
      db.close()
    }
  }, 'ChamberSim Reloaded database')
}
