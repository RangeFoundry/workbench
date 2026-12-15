import { expect, it } from 'vitest'
import { recordPaths } from '../scripts/prerender-list.mts'

const byId = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, {}]))
const records = {
  bullet: byId('fixture-bullet-168'),
  cartridge: byId('308-win', 'not-in-the-sample'),
  case: byId('example-case-308'),
  discipline: byId('bds-2102'),
  federation: byId('dsb'),
  powder: byId('fixture-powder-fp40'),
  primer: byId('example-primer-lr'),
  targetFace: byId('bdmp-nr6'),
}

it('lists every record at its page path, the target faces under targets', () => {
  expect(recordPaths(records, {})).toEqual([
    '/bullets/fixture-bullet-168/',
    '/cartridges/308-win/',
    '/cartridges/not-in-the-sample/',
    '/cases/example-case-308/',
    '/disciplines/bds-2102/',
    '/federations/dsb/',
    '/powders/fixture-powder-fp40/',
    '/primers/example-primer-lr/',
    '/targets/bdmp-nr6/',
  ])
})

it("leaves out what today's export leaves out of a sample build", () => {
  const paths = recordPaths(records, { PRERENDER: 'sample' })
  expect(paths).toContain('/cartridges/308-win/')
  expect(paths).not.toContain('/cartridges/not-in-the-sample/')
})
