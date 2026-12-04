import { expect, type Page, test } from '@playwright/test'
import { barButton } from './bar.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'

const notice = (page: Page) =>
  page
    .getByRole('dialog', { name: 'Saved loads' })
    .getByText(/Add the app to the Home Screen/)
    .first()

async function openSavedLoads(page: Page) {
  await (await barButton(page, 'Open')).click()
  await page.getByRole('menuitem', { name: /^Saved loads/ }).click()
  await expect(page.getByRole('dialog', { name: 'Saved loads' })).toBeVisible()
}

test.beforeEach(({ page }) => storeUnits(page))

test('Safari in a tab shows the notice in Saved loads until it is dismissed', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'webkit', 'navigator.standalone exists only in WebKit')
  // Safari on iOS, iPadOS and macOS in a tab; the Playwright WebKit builds lack the property
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'standalone', {
      configurable: true,
      get: () => false,
    }),
  )
  await gotoHydrated(page, '/workbench')
  await openSavedLoads(page)
  await expect(notice(page)).toBeVisible()
  await page
    .getByRole('dialog', { name: 'Saved loads' })
    .getByRole('button', { name: 'Dismiss' })
    .click()
  await expect(notice(page)).toHaveCount(0)
  await page.reload()
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await openSavedLoads(page)
  await expect(page.getByText(/No saved loads yet/)).toBeVisible()
  await expect(notice(page)).toHaveCount(0)
})

test('a browser without navigator.standalone shows no notice', async ({ page, browserName }) => {
  test.skip(
    browserName !== 'chromium',
    'Safari and its macOS WebKit build have navigator.standalone',
  )
  await gotoHydrated(page, '/workbench')
  await openSavedLoads(page)
  await expect(page.getByText(/No saved loads yet/)).toBeVisible()
  await expect(notice(page)).toHaveCount(0)
})
