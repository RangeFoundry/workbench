import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Bundle } from '@rangefoundry/catalog'
import { readRecords } from '@rangefoundry/catalog-files'
import { sheetId } from '@rangefoundry/schema'
import type { CartridgeDetail } from '../src/lib/api-types.ts'
import { readRecord } from './read-record.ts'

/** A cartridge record file as stored (provenance as a reference), by cartridge id. */
export const cartridgeRecord = (id: string) => readRecord<CartridgeDetail>(`cartridges/${id}.json`)

/** The record of a C.I.P. sheet id (`cip-<id>-<date>`, as figure ids and golden files name it). */
export function sheetRecord(sheet: string) {
  const c = cartridgeRecord(sheet.replace(/^cip-/, '').replace(/-\d{4}-\d{2}-\d{2}$/, ''))
  if (sheetId(c) !== sheet) throw new Error(`${c.id} is sheet ${sheetId(c)}, not ${sheet}`)
  return c
}

/** The catalog records, as the build of `@rangefoundry/catalog` writes them to its `bundle.json`. */
export const catalogBundle = (): Bundle =>
  JSON.parse(
    readFileSync(fileURLToPath(import.meta.resolve('@rangefoundry/catalog/bundle.json')), 'utf8'),
  )

/** The invented test records of `@rangefoundry/test-kit`, the makers, bullets, powders and cartridge the tests name. */
const fixtureRoot = fileURLToPath(new URL('../../../tooling/test-kit/records/', import.meta.url))

/** The catalog records with the test fixtures added, as the e2e build writes its bundle. */
export function testBundle(): Bundle {
  const { bundle, errors } = readRecords(fixtureRoot, catalogBundle())
  if (errors.length > 0) throw new Error(errors.join('\n'))
  return bundle
}
