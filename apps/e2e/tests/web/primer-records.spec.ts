import { expect, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { openMore } from './workbench.ts'

test('without a chosen primer the Cartridge card names the generic primer of the cartridge by its size', async ({
  page,
}) => {
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  await openMore(page, 'cartridge')
  await expect(page.getByRole('combobox', { name: 'Primer' })).toHaveAttribute(
    'placeholder',
    'Large rifle',
  )
})
