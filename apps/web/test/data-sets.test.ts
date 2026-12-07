import { expect, it } from 'vitest'
import { parseOnSets } from '../src/lib/data-set-choice.ts'
import { linkedOffSets, readRecordIn, recordFileIn } from '../src/lib/data-sets.ts'

const listed = [
  { id: 'demo', title: 'Demo project database', label: 'DEMO', idPrefix: 'demo', excluded: [] },
  { id: 'other', title: 'Other database', label: 'OTH', idPrefix: 'oth', excluded: [] },
]

it('reads the stored set ids: sorted, each once, invalid ones and invalid text left out; no choice as the default', () => {
  expect(parseOnSets('["other","demo","demo","../x","",3]')).toEqual(['demo', 'other'])
  expect(parseOnSets('{"demo":true}')).toEqual([])
  expect(parseOnSets('not json')).toEqual([])
  expect(parseOnSets('[]')).toEqual([])
  expect(parseOnSets(null)).toEqual(['chambersim-reloaded'])
})

it('names the listed sets a link asks for that are off', () => {
  expect(linkedOffSets('rangefoundry,demo,gone', listed, ['other']).map((s) => s.id)).toEqual([
    'demo',
  ])
  expect(linkedOffSets('demo', listed, ['demo'])).toEqual([])
  expect(linkedOffSets(undefined, listed, [])).toEqual([])
})

it('reads a bullet or powder of a listed set from its folder, every other record from its list', () => {
  expect(recordFileIn(listed, 'bullets', 'oth-acme-flat')).toBe(
    'catalogue/sets/other/bullets/oth-acme-flat',
  )
  expect(recordFileIn(listed, 'powders', 'demo-x')).toBe('catalogue/sets/demo/powders/demo-x')
  expect(recordFileIn(listed, 'bullets', 'othello-flat')).toBe('bullets/othello-flat')
  expect(recordFileIn(listed, 'cartridges', 'demo-x')).toBe('cartridges/demo-x')
  expect(recordFileIn([], 'bullets', 'demo-x')).toBe('bullets/demo-x')
})

it('reads a built-in record whose id starts with a set prefix from its list', async () => {
  const files = new Map([
    ['bullets/demo-built-in', { id: 'demo-built-in' }],
    ['catalogue/sets/demo/bullets/demo-flat', { id: 'demo-flat' }],
  ])
  const read = async (file: string) => files.get(file)
  const sets = async () => listed
  expect(await readRecordIn(read, sets, 'bullets', 'demo-built-in')).toEqual({
    id: 'demo-built-in',
  })
  expect(await readRecordIn(read, sets, 'bullets', 'demo-flat')).toEqual({ id: 'demo-flat' })
  expect(await readRecordIn(read, sets, 'bullets', 'demo-gone')).toBeUndefined()
})

it('reads a record no set can hold without the set listing', async () => {
  const read = async (file: string) => (file === 'cartridges/demo-x' ? { id: 'demo-x' } : undefined)
  const failed = () => Promise.reject(new Error('Error 503.'))
  expect(await readRecordIn(read, failed, 'cartridges', 'demo-x')).toEqual({ id: 'demo-x' })
  await expect(readRecordIn(read, failed, 'bullets', 'demo-x')).rejects.toThrow('Error 503.')
})
