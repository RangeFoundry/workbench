import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { moduleSource } from '../scripts/generate.ts'

it('commits what the tokens of @rangefoundry/brand generate', () => {
  expect(moduleSource()).toBe(readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8'))
})
