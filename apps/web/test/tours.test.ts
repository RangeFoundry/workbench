import { expect, it } from 'vitest'
import { parseSeen } from '../src/lib/tours.ts'

it('reads the seen pages one per line, an empty or missing value as none', () => {
  expect([...parseSeen('workbench\nsession\n')]).toEqual(['workbench', 'session'])
  expect(parseSeen('').size).toBe(0)
  expect(parseSeen(null).size).toBe(0)
})
