import { expect, it } from 'vitest'
import { parseOnSets } from '../src/lib/data-set-choice.ts'
import { linkedOffSets } from '../src/lib/data-sets.ts'

const listed = [
  { id: 'demo', title: 'Demo project database', label: 'DEMO', idPrefix: 'demo', excluded: [] },
  { id: 'other', title: 'Other database', label: 'OTH', idPrefix: 'oth', excluded: [] },
]

it('reads the stored set ids: sorted, each once, invalid ones and invalid text left out', () => {
  expect(parseOnSets('["other","demo","demo","../x","",3]')).toEqual(['demo', 'other'])
  expect(parseOnSets('{"demo":true}')).toEqual([])
  expect(parseOnSets('not json')).toEqual([])
  expect(parseOnSets(null)).toEqual([])
})

it('names the listed sets a link asks for that are off', () => {
  expect(linkedOffSets('rangefoundry,demo,gone', listed, ['other']).map((s) => s.id)).toEqual([
    'demo',
  ])
  expect(linkedOffSets('demo', listed, ['demo'])).toEqual([])
  expect(linkedOffSets(undefined, listed, [])).toEqual([])
})
