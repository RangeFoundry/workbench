/** The load-file format entry of ChamberSim Reloaded bullet files and database record exports; its reader `grt-load-file.ts` loads with the first read. */
import type { LoadFileFormat } from './load-file-formats.ts'

const isRow = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** A bullet file by its `format`, or a record or array of records by the columns only that program's tables have. */
export function isCsrRecords(text: string) {
  if (!/^\s*[[{]/.test(text) || !/"(?:pname|cipname)"|"ChamberSimReloaded bullets"/.test(text)) return false
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return false
  }
  if (isRow(json) && json['format'] === 'ChamberSimReloaded bullets') return true
  const rows = Array.isArray(json) ? json : [json]
  return (
    rows.length > 0 && rows.every((r) => isRow(r) && ('cipname' in r || ('pname' in r && ('gdia' in r || 'Ba' in r))))
  )
}

export const csrRecordsFormat: LoadFileFormat = {
  name: 'ChamberSim Reloaded records',
  accept: { 'application/json': ['.csrbullets', '.json'] },
  detect: (bytes) => isCsrRecords(new TextDecoder().decode(bytes)),
  // a plain import(): the reader is part of the chunk of a read, not of every route
  parse: async (bytes) => (await import('./grt-load-file.ts')).parseCsrRecords(new TextDecoder().decode(bytes)),
}
