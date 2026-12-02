import { expect, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'

test('the overlay draws a powder of the address, named as the powder list names it', async ({
  page,
}) => {
  await gotoHydrated(page, '/powders/burn-rates?add=fixture-powder-fp40')
  const overlay = page.getByRole('region', { name: 'Overlay' })
  await expect(overlay.getByText('Fixture Powder Co. FP40')).toBeVisible()
  await expect(
    page.getByRole('img', { name: /Dynamic vivacity of the chosen powders/ }),
  ).toBeVisible()
})
