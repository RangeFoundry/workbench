import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { fixtureLoad, loadForm, openSavedLoad } from './workbench.ts'

// "Use in this load" from a record, the compare table and a designer puts the record into the open, changed load: no new load, the load's own values kept
test.beforeEach(({ page }) => storeUnits(page))

const charge = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Charge mass/ })
const bulletPicker = (page: Page) =>
  loadForm(page).getByRole('combobox', { name: /^Search bullets/ })

/** The fixture load open and changed, its draft kept, before the page is left. */
async function openChangedLoad(page: Page) {
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
}

/** Back in the workbench: the bullet `name` in the open load, its charge kept, one load open. */
async function expectIntoOpenLoad(page: Page, name: RegExp) {
  await expect(page).toHaveURL(/\/workbench\/?$/)
  await expect(bulletPicker(page)).toHaveAttribute('placeholder', name)
  await expect(charge(page)).toHaveValue('2.45')
  await expect(page.locator('.load-switch')).toHaveAttribute('aria-label', /\(1 open\)$/)
}

for (const [width, height] of [
  [390, 844],
  [1280, 900],
] as const) {
  test.describe(`at ${width} px`, () => {
    test.beforeEach(({ page }) => page.setViewportSize({ width, height }))

    test('a record puts its bullet into the open load', async ({ page }) => {
      await openChangedLoad(page)
      await gotoHydrated(page, '/bullets/fixture-bullet-150')
      const use = page.getByRole('link', { name: /^Use in this load/ }).filter({ visible: true })
      await expect(use).toContainText(fixtureLoad.name)
      await use.first().click()
      await expectIntoOpenLoad(page, /150 gr Flat Base Fixture/)
    })

    test('the compare table puts a bullet into the open load', async ({ page }) => {
      await openChangedLoad(page)
      await gotoHydrated(page, '/bullets/compare?ids=fixture-bullet-168,fixture-bullet-150')
      await page
        .getByRole('link', {
          name: new RegExp(`^Use .*150 gr Flat Base Fixture in this load ‘${fixtureLoad.name}’`),
        })
        .click()
      await expectIntoOpenLoad(page, /150 gr Flat Base Fixture/)
    })

    test('the bullet designer puts its design into the open load', async ({ page }) => {
      await openChangedLoad(page)
      await gotoHydrated(page, '/bullets/designer?from=fixture-bullet-150')
      const name = page.getByRole('textbox', { name: 'Name', exact: true })
      // the catalogue record has started the design
      await expect(name).toHaveValue(/150 gr Flat Base Fixture/)
      await name.fill('Handoff bullet')
      const use = page.getByRole('link', { name: /^Use in this load/ }).filter({ visible: true })
      // the edited design is the browser's record now, no longer the catalogue's
      await expect(use.first()).toHaveAttribute('href', /bullet=user%3A/)
      await use.first().click()
      await expectIntoOpenLoad(page, /Handoff bullet/)
    })
  })
}
