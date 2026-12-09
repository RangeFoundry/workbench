import { expect, type Page, test } from '@playwright/test'
import { based, exported, gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openSavedLoad } from './workbench.ts'

// From a load to its records and back: the card head opens the record, the record goes into the open load, and the record page leads back to its list
test.beforeEach(({ page }) => storeUnits(page))

const charge = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Charge mass/ })
const bulletPicker = (page: Page) =>
  loadForm(page).getByRole('combobox', { name: /^Search bullets/ })

const pane = (page: Page) => page.getByRole('complementary', { name: 'Side pane' })

test('the bullet card opens its record beside the load, where another bullet goes into the open load', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  const opener = loadForm(page).getByRole('link', { name: 'Bullet', exact: true })
  await opener.click()
  await expect(pane(page).getByRole('heading', { name: /168 gr HPBT Fixture/ })).toBeVisible()
  await pane(page).getByRole('link', { name: '← Bullets' }).click()
  await pane(page).getByRole('searchbox', { name: 'Search' }).fill('150 gr Flat Base Fixture')
  await pane(page)
    .getByRole('link', { name: /150 gr Flat Base Fixture/ })
    .first()
    .click()
  // until the record loads the pane still shows the list, whose own Page actions would take the click
  await expect(
    pane(page).getByRole('heading', { level: 1, name: /150 gr Flat Base Fixture/ }),
  ).toBeVisible()
  // the pane is as narrow as a phone: the page bar holds its actions behind Page actions
  await pane(page).getByRole('button', { name: 'Page actions' }).click()
  await pane(page).getByRole('button', { name: 'Put this bullet into ‘Club load 308’' }).click()
  await expect(bulletPicker(page)).toHaveAttribute('placeholder', /150 gr Flat Base Fixture/)
  await expect(charge(page)).toHaveValue('2.45')
  await expect(page).toHaveURL(/\/workbench\/?$/)
  await page.keyboard.press('Escape')
  await expect(pane(page)).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('below 95em the pane lies over the load, from 95em beside it', async ({ page }) => {
  await page.goto('./workbench')
  await openSavedLoad(page)
  for (const [width, beside] of [
    [1280, false],
    [1920, true],
  ] as const) {
    await page.setViewportSize({ width, height: 900 })
    await loadForm(page).getByRole('link', { name: 'Bullet', exact: true }).click()
    await expect(pane(page).getByRole('heading', { level: 1 })).toBeVisible()
    const mainEnd = await page
      .locator('main')
      .evaluate(
        (el) =>
          el.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(el).paddingRight),
      )
    const paneStart = await pane(page).evaluate((el) => el.getBoundingClientRect().left)
    expect(mainEnd <= paneStart, `${width} px`).toBe(beside)
    await page.keyboard.press('Escape')
  }
})

test('on a phone the bullet card opens the record page, and Back returns to the load', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await loadForm(page).getByRole('link', { name: 'Bullet', exact: true }).click()
  await expect(page).toHaveURL(/\/bullets\/fixture-bullet-168\/?$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/workbench\/?$/)
  await expect(pane(page)).toHaveCount(0)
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

test('at 820 px Back to load returns from a record page to the same load', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await gotoHydrated(page, '/powders')
  await page.getByRole('link', { name: 'Back to load Club load 308' }).click()
  await expect(page).toHaveURL(/\/workbench\/?$/)
  await expect(charge(page)).toHaveValue('2.45')
})

test('closing the pane asks before it drops the unsaved changes of the page in it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./')
  await page.goto('./workbench')
  await openSavedLoad(page)
  // any app link of the load opens beside it: here the firearm library, whose new firearm is not saved
  await loadForm(page).evaluate((form, href) => {
    const link = document.createElement('a')
    link.href = href
    link.textContent = 'Firearm library'
    form.prepend(link)
  }, based('/firearms'))
  await loadForm(page).getByRole('link', { name: 'Firearm library' }).click()
  await pane(page).getByRole('button', { name: 'Page actions' }).click()
  await pane(page).getByRole('button', { name: 'New firearm' }).click()
  await pane(page).getByRole('textbox', { name: /^Name/ }).first().fill('Test rifle')
  const close = pane(page).getByRole('button', { name: 'Close', exact: true }).first()
  const leave = page.getByRole('dialog', { name: /^Leave this page\?/ })
  // the list's search rewrites the pane's query alone: it keeps the page and asks nothing
  await pane(page).getByRole('searchbox', { name: 'Search', exact: true }).fill('rifle')
  await expect(pane(page).getByRole('textbox', { name: /^Name/ }).first()).toHaveValue('Test rifle')
  await expect(leave).toBeHidden()
  await close.click()
  await leave.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(pane(page).getByRole('heading', { name: 'Firearms' })).toBeVisible()
  // the closing dialog's overlay would take the next click
  await expect(leave).toBeHidden()
  await close.click()
  await leave.getByRole('button', { name: 'Leave', exact: true }).click()
  await expect(pane(page)).toHaveCount(0)
  // the pane's guard entry went with it: one Back leaves the workbench
  await expect.poll(() => page.evaluate(() => window.history.state?.fileGuard)).toBeUndefined()
  await page.goBack()
  await expect.poll(() => new URL(page.url()).pathname).toBe(exported('/'))
})
