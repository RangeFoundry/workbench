import { join } from 'node:path'
import type { Bundle } from '@rangefoundry/catalog'
import * as reader from '../../../packages/catalog-files/src/records.ts'

/** Directory `records/` of the catalog package, the root these read without one. */
export const recordsDir = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'packages',
  'catalog',
  'records',
)
/** Directory `sets/` of the catalog package: the data sets and their switch `sets.json`. */
const setsDir = join(recordsDir, '..', 'sets')

/** `readRecords` of `@rangefoundry/catalog-files`, by source path as the catalog build runs before that package is built. */
export const readRecords = (root: string | readonly string[] = recordsDir) =>
  reader.readRecords(root)

/** `validateRecords` of `@rangefoundry/catalog-files`, what `data:validate` checks. */
export const validateRecords = (root: string | readonly string[] = recordsDir) =>
  reader.validateRecords(root)

/** `testDataFindings` of `@rangefoundry/catalog-files`: a line per record that cites the test data source. */
export const testDataFindings = reader.testDataFindings

/** `validateSets` of `@rangefoundry/catalog-files` against the built-in records `base`, what `data:validate` checks of the data sets. */
export const validateSets = (base: Bundle, dir = setsDir) => reader.validateSets(dir, base)
