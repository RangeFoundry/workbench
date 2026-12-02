import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readRecords, recordsDir, testDataFindings } from './catalog-records.ts'

const repository = join(import.meta.dirname, '..', '..', '..')
const shipped = readRecords()
// E2E_RECORDS, relative to the repository: a further records root (the test fixtures), for the e2e build only
const extra = process.env['E2E_RECORDS']
const read = extra ? readRecords([recordsDir, join(repository, extra)]) : shipped
const { bundle } = read
const errors = [...testDataFindings(shipped.citations), ...read.errors]
if (errors.length > 0) {
  for (const error of errors) console.error(error)
  process.exit(1)
}
if (extra)
  console.warn(`catalog bundle with the records of ${extra}: an e2e build, never one to ship`)
// the catalog package ships the bundle as `@rangefoundry/catalog/bundle.json`
const dist = join(repository, 'packages', 'catalog', 'dist')
writeFileSync(join(dist, 'bundle.json'), `${JSON.stringify(bundle)}\n`)
