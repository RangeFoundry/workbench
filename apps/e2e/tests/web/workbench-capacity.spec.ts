import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm } from './workbench.ts'
import { autoRunOff } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

const result = (page: Page) => page.locator('.result').getByText(/^Simulation done\. /)
const charge = (page: Page) => loadForm(page).getByLabel(/^Charge mass/)
const run = (page: Page) => page.getByRole('button', { name: 'Run simulation' })
const capacity = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Case capacity/ })

/** Opens the fixture cartridge without a capacity, as the catalogue cartridges without one are, with the fixture bullet and FP40, and types a charge of 2.4 g. */
async function openLoad(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(
    page,
    '/workbench?cartridge=fixture-cartridge-30-no-capacity&bullet=fixture-bullet-168&powder=fixture-powder-fp40',
  )
  await expect(capacity(page)).toBeVisible()
  await expect(capacity(page)).toHaveValue('')
  // the Cartridge step is next once the seating reports the missing capacity; a Run before refuses the empty volume instead
  await expect(loadForm(page).locator('section[data-panel="cartridge"]')).toHaveAttribute('data-next')
  await charge(page).fill('2.4')
}

/** The capacity entry marked needed, with its message as description, and no result. */
async function capacityNeeded(page: Page) {
  await expect(capacity(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(capacity(page)).not.toHaveAccessibleDescription('')
  await expect(result(page)).toHaveCount(0)
}

test('Run with a cartridge without a capacity marks its capacity entry, and a measured capacity runs', async ({
  page,
}) => {
  await autoRunOff(page)
  await openLoad(page)
  await run(page).click()
  await capacityNeeded(page)
  // the capacity the user measured: the usable case volume follows it
  await capacity(page).fill('3.6')
  // a Run before the seating's report of volume and travel is stopped by that report
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2)
  await run(page).click()
  await expect(result(page)).toBeAttached({ timeout: 15_000 })
})

test("a switch to a cartridge without a capacity drops the earlier cartridge's seated volume and refuses the run", async ({
  page,
}) => {
  await autoRunOff(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/workbench?cartridge=308-win&bullet=fixture-bullet-168&powder=fixture-powder-fp40')
  const volume = loadForm(page).getByRole('textbox', { name: /^Usable case volume/ })
  await expect(volume).not.toHaveValue('')
  await loadForm(page).getByRole('combobox', { name: 'Search cartridges by name' }).fill('No Capacity')
  await page.getByRole('option', { name: /^Fixture Rifle 30 No Capacity/ }).click()
  await expect(capacity(page)).toHaveValue('')
  await expect(volume).toHaveValue('')
  // the Cartridge step is next once the seating reports the missing capacity; a Run before refuses the empty volume instead
  await expect(loadForm(page).locator('section[data-panel="cartridge"]')).toHaveAttribute('data-next')
  await charge(page).fill('2.4')
  await run(page).click()
  await capacityNeeded(page)
})

test("a switch that drops the bullet empties the earlier cartridge's seated volume and refuses the run", async ({
  page,
}) => {
  await autoRunOff(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(
    page,
    '/workbench?cartridge=338-lapua-mag&bullet=cutting-edge-fb-338-300-ss&powder=fixture-powder-fp40',
  )
  const volume = loadForm(page).getByRole('textbox', { name: /^Usable case volume/ })
  await expect(volume).not.toHaveValue('')
  // the .338 bullet does not fit the .30 cartridge: nothing seats after the switch
  await loadForm(page).getByRole('combobox', { name: 'Search cartridges by name' }).fill('No Capacity')
  await page.getByRole('option', { name: /^Fixture Rifle 30 No Capacity/ }).click()
  await expect(volume).toHaveValue('')
  // the Cartridge step is next once the seating reports the missing capacity; a Run before refuses the empty volume instead
  await expect(loadForm(page).locator('section[data-panel="cartridge"]')).toHaveAttribute('data-next')
  await charge(page).fill('2.4')
  await run(page).click()
  await capacityNeeded(page)
})

test('auto-run with a cartridge without a capacity marks its capacity entry', async ({ page }) => {
  await openLoad(page)
  await page.clock.install()
  await charge(page).fill('2.5')
  // past the wait of 600 ms: auto-run has looked at the load
  await page.clock.runFor(1500)
  await capacityNeeded(page)
})
