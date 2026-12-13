import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm } from './workbench.ts'
import { autoRunOff } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

const result = (page: Page) => page.locator('.result').getByText(/^Simulation done\. /)
const charge = (page: Page) => loadForm(page).getByLabel(/^Charge mass/)
const run = (page: Page) => page.getByRole('button', { name: 'Run simulation' })
const length = (page: Page) =>
  loadForm(page)
    .locator('section[data-block="length"]')
    .getByRole('textbox', { name: /^Length/ })

/** The fixture bullet without its length and the dimensions that rest on it, as the catalogue bullets without a length are; left out on purpose, so no data backfill completes it. */
async function withoutLength(page: Page) {
  let served = false
  await page.route('**/api/bullets/fixture-bullet-168.json', async (route) => {
    const {
      length: _,
      noseLength: _n,
      baseToOgive: _b,
      bearingLength: _l,
      ogive: _o,
      meplatDiameter: _m,
      ...record
    } = await (await route.fetch()).json()
    served = true
    await route.fulfill({ json: record })
  })
  return () => served
}

/** Opens 308 Win with the lengthless fixture bullet and FP40, and types a charge of 2.4 g. */
async function openLoad(page: Page) {
  const served = await withoutLength(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/workbench?cartridge=308-win&bullet=fixture-bullet-168&powder=fixture-powder-fp40')
  await expect(length(page)).toBeVisible()
  // the Bullet step is next: its card alone carries the mark
  await expect(loadForm(page).locator('section[data-panel="bullet"]')).toHaveAttribute('data-next')
  await expect(loadForm(page).locator('[data-next]')).toHaveCount(1)
  expect(served()).toBe(true)
  await expect(length(page)).toHaveValue('')
  await charge(page).fill('2.4')
}

/** The Length field marked needed, with its message as description, and no result. */
async function lengthNeeded(page: Page) {
  await expect(length(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(length(page)).not.toHaveAccessibleDescription('')
  await expect(result(page)).toHaveCount(0)
}

test('Run with a bullet without a length marks its Length field, and a typed length runs', async ({ page }) => {
  await autoRunOff(page)
  await openLoad(page)
  await run(page).click()
  await lengthNeeded(page)
  await expect(length(page)).toBeFocused()
  // the length the user measured: the seating, volume and travel follow it
  await length(page).fill('30.5')
  // a Run before the seating's report of volume and travel is stopped by that report
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2)
  await run(page).click()
  await expect(result(page)).toBeAttached({ timeout: 15_000 })
})

test('auto-run with a bullet without a length marks its Length field', async ({ page }) => {
  await openLoad(page)
  await page.clock.install()
  await charge(page).fill('2.5')
  // past the wait of 600 ms: auto-run has looked at the load
  await page.clock.runFor(1500)
  await lengthNeeded(page)
})
