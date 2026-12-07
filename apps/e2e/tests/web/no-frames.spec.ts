import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openSavedLoad } from './workbench.ts'

// the app never shows its own pages in a frame: a frame is a second app with its own state, focus and history
test.beforeEach(({ page }) => storeUnits(page))

/** The frames of the page beside its own document. */
const frames = (page: Page) => page.frames().filter((f) => f !== page.mainFrame())

for (const width of [1920, 1280])
  test(`at ${width} px the frame and the workbench hold no frame, and a record opened from the load shows in the side pane, in the same document`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    for (const path of ['/', '/cartridges', '/cartridges/308-win', '/session', '/groups']) {
      await gotoHydrated(page, path)
      expect(frames(page), path).toEqual([])
    }
    await page.goto('./workbench')
    await openSavedLoad(page)
    await loadForm(page).getByRole('link', { name: 'Bullet', exact: true }).click()
    await expect(page).toHaveURL(/\/workbench\/?$/)
    await expect(
      page.getByRole('complementary', { name: 'Side pane' }).getByRole('heading', { level: 1 }),
    ).toBeVisible()
    expect(frames(page)).toEqual([])
    await expect(page.locator('iframe')).toHaveCount(0)
  })
