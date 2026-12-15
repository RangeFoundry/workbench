/** The load-file format entry of ChamberSim Reloaded's own database; its reader `csr-database.ts` loads, with sql.js, at the first read. */
import type { LoadFileFormat } from './load-file-formats.ts'
import { sqliteNotLoadedMessage } from './user-data.ts'

/** The first 16 bytes of every SQLite 3 database file (https://sqlite.org/fileformat.html#the_database_header). */
const sqliteHeader = new TextEncoder().encode('SQLite format 3\0')

export const csrDatabaseFormat: LoadFileFormat = {
  name: 'ChamberSim Reloaded database',
  accept: { 'application/vnd.sqlite3': ['.db'] },
  collection: true,
  reads: 'bytes',
  detect: (bytes) => sqliteHeader.every((b, i) => bytes[i] === b),
  // a plain import(): the reader and sql.js are part of the chunk of a read, not of every route; offline before a first read it is not cached
  parse: async (bytes) => {
    const reader = await import('./csr-database.ts').catch(() => undefined)
    return reader ? reader.parseCsrDatabase(bytes) : { ok: false, reason: sqliteNotLoadedMessage }
  },
}
