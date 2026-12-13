import { expect, it } from 'vitest'
import { pagesBase } from '../src/pages-base.ts'

it('serves the project site under /workbench and the build of main under /workbench/next', () => {
  expect(pagesBase({})).toBe('/workbench')
  expect(pagesBase({ SITE_NEXT: 'false' })).toBe('/workbench')
  expect(pagesBase({ SITE_NEXT: 'true' })).toBe('/workbench/next')
  expect(pagesBase({ PAGES_BASE_PATH: '/workbench', SITE_NEXT: 'true' })).toBe('/workbench/next')
})

it('serves under the path PAGES_BASE_PATH sets, a site root included, and rejects a malformed one', () => {
  expect(pagesBase({ PAGES_BASE_PATH: '' })).toBe('')
  expect(pagesBase({ PAGES_BASE_PATH: '', SITE_NEXT: 'true' })).toBe('/next')
  expect(pagesBase({ PAGES_BASE_PATH: '/tools/workbench' })).toBe('/tools/workbench')
  expect(() => pagesBase({ PAGES_BASE_PATH: '/workbench/' })).toThrow('PAGES_BASE_PATH')
  expect(() => pagesBase({ PAGES_BASE_PATH: 'workbench' })).toThrow('PAGES_BASE_PATH')
})
