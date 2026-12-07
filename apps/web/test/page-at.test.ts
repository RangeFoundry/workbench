import { expect, it } from 'vitest'
import { pageAt } from '../src/routes/-pages.tsx'

it('draws a record, list, session or groups page in place, and leaves the other pages to the window', () => {
  for (const href of [
    '/bullets/fixture-bullet-168/',
    '/powders?q=n140',
    '/firearms/log',
    '/session',
    '/groups/',
  ])
    expect(pageAt(href), href).toBeTypeOf('function')
  for (const href of [
    '/powders/tune?session=1',
    '/bullets/compare',
    '/cases/editor',
    '/workbench',
    '/bullets/x/y',
  ])
    expect(pageAt(href), href).toBeUndefined()
})
