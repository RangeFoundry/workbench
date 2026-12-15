import { expect, type Page } from '@playwright/test'
import { gotoHydrated } from './nav.ts'

/** Opens `/bullets/designer` and returns the Manufacturer field once the catalogue's list is in it, so a typed name commits without a retry. */
export async function readyManufacturerField(page: Page) {
  const listed = page.waitForResponse((r) => r.url().endsWith('/api/catalogue/index.json'))
  await gotoHydrated(page, '/bullets/designer')
  await (await listed).finished()
  const field = page.getByRole('combobox', { name: 'Manufacturer' })
  // the options show once the catalogue's list is in the field
  await field.focus()
  await expect(page.getByRole('listbox', { name: 'Manufacturer' }).getByRole('option').first()).toBeVisible()
  return field
}
