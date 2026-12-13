import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openSavedLoad } from './workbench.ts'
import { autoRunOff } from './workbench-run.ts'

test.beforeEach(async ({ page }) => {
  await storeUnits(page)
  await autoRunOff(page)
})

const run = (page: Page) => page.getByRole('button', { name: 'Run simulation' })

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
}

test('a barrel length of 0 is wrong on its own field: Run refuses and focuses it, and the travel names the barrel', async ({
  page,
}) => {
  await open(page)
  const barrel = loadForm(page).getByRole('textbox', { name: /^Barrel length/ })
  await barrel.fill('0')
  await run(page).click()
  await expect(barrel).toBeFocused()
  await expect(barrel).toHaveAttribute('aria-invalid', 'true')
  // the travel that follows the seated bullet names its cause
  await expect(loadForm(page).getByRole('textbox', { name: /^Bullet travel/ })).toHaveAccessibleDescription(/barrel/)
})

test('under German a barrel length that is no number blocks Run, which focuses it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.addInitScript((store) => localStorage.setItem(store, 'de'), 'language')
  await gotoHydrated(page, '/workbench')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await openSavedLoad(page, 'de')
  const barrel = loadForm(page, 'Laborierung').getByRole('textbox', { name: /^Lauflänge/ })
  await barrel.fill('abc')
  await page.getByRole('button', { name: 'Simulation starten' }).click()
  await expect(barrel).toBeFocused()
  await expect(barrel).toHaveAttribute('aria-invalid', 'true')
})

test('ladder steps out of 1 to 21 stay as typed with their message and block Run', async ({ page }) => {
  await open(page)
  const steps = loadForm(page).getByRole('textbox', { name: /^Ladder steps/ })
  await steps.fill('0')
  await steps.blur()
  await expect(steps).toHaveValue('0')
  await expect(steps).toHaveAttribute('aria-invalid', 'true')
  await run(page).click()
  await expect(steps).toBeFocused()
})

test('a powder temperature of 999 °C is wrong on its field and Run focuses it', async ({ page }) => {
  await open(page)
  const temperature = loadForm(page).getByRole('textbox', { name: /^Powder temperature/ })
  await temperature.fill('999')
  await temperature.blur()
  await run(page).click()
  await expect(temperature).toBeFocused()
  await expect(temperature).toHaveAttribute('aria-invalid', 'true')
})

test('a workbench field takes a 2 px focus outline', async ({ page }) => {
  await open(page)
  const charge = loadForm(page).getByLabel(/^Charge mass/)
  await charge.focus()
  await expect(charge).toHaveCSS('outline-width', '2px')
})
