import { expect, it } from 'vitest'
import { type ChronoFormatId, chronoFormats, type WorkbookFormatId } from '../src/index.ts'

it('has one entry for each id of ChronoFormatId and WorkbookFormatId, and no other', () => {
  // a Record of the union needs every member and refuses any other: the type check ties these keys to it
  const chrono: Record<ChronoFormatId, true> = {
    'rangefoundry-json': true,
    'shotview-csv': true,
    'shotview-xlsx': true,
    'labradar-csv': true,
    'magnetospeed-csv': true,
    'prochrono-csv': true,
    'rangecraft-csv': true,
    'rangecraft-xlsx': true,
    'shotmarker-csv': true,
    'rangefoundry-csv': true,
    delimited: true,
  }
  const workbook: Record<WorkbookFormatId, true> = { 'shotview-xlsx': true, 'rangecraft-xlsx': true }
  expect(chronoFormats.map((f) => f.id).toSorted()).toEqual(Object.keys(chrono).toSorted())
  expect(chronoFormats.filter((f) => f.reads === 'workbook').map((f) => f.id)).toEqual(Object.keys(workbook))
})
