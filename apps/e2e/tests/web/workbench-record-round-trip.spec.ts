import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openSavedLoad } from './workbench.ts'

// From a load to its records and back: the card head opens the record, the record goes into the open load, and the record page leads back to its list
test.beforeEach(({ page }) => storeUnits(page))

const charge = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Charge mass/ })
const bulletPicker = (page: Page) =>
  loadForm(page).getByRole('combobox', { name: /^Search bullets/ })

test('the bullet card opens its record beside the load, and a record page puts another bullet into the open load', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await loadForm(page).getByRole('link', { name: 'Bullet', exact: true }).click()
  const pane = page.frameLocator('.side-pane-frame')
  await expect(pane.getByRole('link', { name: 'Use in this load' })).toBeVisible()
  await expect(page).toHaveURL(/\/workbench\/?$/)
  await expect(page.locator('.side-pane-frame')).toHaveAttribute(
    'src',
    /\/bullets\/fixture-bullet-168\/?$/,
  )
  await page.getByRole('button', { name: 'Close the pane' }).click()
  await expect(charge(page)).toHaveValue('2.45')
  await gotoHydrated(page, '/bullets/fixture-bullet-150')
  await page.getByRole('link', { name: 'Put this bullet into ‘Club load 308’' }).click()
  await expect(page).toHaveURL(/\/workbench\/?$/)
  await expect(bulletPicker(page)).toHaveAttribute('placeholder', /150 gr Flat Base Fixture/)
  await expect(charge(page)).toHaveValue('2.45')
  await expect(page.locator('.file-state-brief')).toHaveText('Draft in this browser')
})

test('a record page leads back to its list with the search it had', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/bullets?q=fixture')
  await page
    .getByRole('link', { name: /168 gr HPBT Fixture/ })
    .first()
    .click()
  await expect(page).toHaveURL(/\/bullets\/fixture-bullet-168\/?(\?.*)?$/)
  await page.getByRole('link', { name: '← Bullets' }).click()
  await expect(page).toHaveURL(/\/bullets\/?\?q=fixture$/)
})

test('at 820 px the Workbench place returns from a record page to the same load', async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await gotoHydrated(page, '/powders')
  await page.getByRole('banner').getByRole('link', { name: 'Load workbench' }).click()
  await expect(page).toHaveURL(/\/workbench\/?$/)
  await expect(charge(page)).toHaveValue('2.45')
})
