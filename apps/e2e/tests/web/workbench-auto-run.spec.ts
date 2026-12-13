import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { settingsEntry, storeUnits } from './units.ts'
import { fixtureRifle, loadForm, openSavedLoad } from './workbench.ts'
import { runSavedLoad, runSettled } from './workbench-run.ts'

// a change runs the load 600 ms after the last key; Settings > Workbench switches that off

test.beforeEach(({ page }) => storeUnits(page))

const resultLine = (page: Page) => page.locator('.result').getByText(/^Simulation done\. /)
const stale = (page: Page) => page.getByText('Inputs changed', { exact: true }).first()
const charge = (page: Page) => loadForm(page).getByLabel(/^Charge mass/)

/** Writes a charge 5 % below the shown one, as typed. */
async function lowerCharge(page: Page) {
  const shown = Number.parseFloat(await charge(page).inputValue())
  await charge(page).fill((shown * 0.95).toFixed(2))
}

test('a charge change updates the result without Run', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await runSavedLoad(page)
  // the safety wording on every view of a result
  await expect(page.getByText('Simulation, not load data', { exact: true }).filter({ visible: true })).toBeVisible()
  const before = await resultLine(page).textContent()
  await lowerCharge(page)
  await expect(stale(page)).toBeAttached()
  await expect(resultLine(page)).not.toHaveText(before ?? '', { timeout: 15_000 })
  await expect(stale(page)).not.toBeAttached()
})

for (const [what, text] of [
  ['an empty charge', ''],
  ['a charge below 0', '-1'],
] as const)
  test(`${what} never starts a run, the result stays marked`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await runSavedLoad(page)
    const before = await resultLine(page).textContent()
    await page.clock.install()
    await charge(page).fill(text)
    // past the wait of 600 ms: a run would have started
    await page.clock.runFor(1500)
    await expect(stale(page)).toBeAttached()
    await expect(resultLine(page)).toHaveText(before ?? '')
  })

test('with Run automatically on, an opened load runs once complete, and Run shows only after a failed run', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  const run = page.getByRole('button', { name: 'Run simulation' })
  await expect(resultLine(page)).toBeAttached({ timeout: 15_000 })
  await expect(run).toHaveCount(0)
  // 60 g does not fit the chamber: the model refuses the load
  await charge(page).fill('60')
  await expect(run).toHaveCount(1, { timeout: 15_000 })
  await charge(page).fill('2.4')
  await expect(resultLine(page)).toBeAttached({ timeout: 15_000 })
  await expect(run).toHaveCount(0)
})

test('with Run automatically off, only Run runs', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/powders')
  await settingsEntry(page).click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByRole('tab', { name: 'Workbench' }).click()
  const toggle = dialog.getByRole('switch', { name: 'Run automatically' })
  await expect(toggle).toBeChecked()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await page.keyboard.press('Escape')

  await runSavedLoad(page)
  const before = await resultLine(page).textContent()
  await page.clock.install()
  await lowerCharge(page)
  await page.clock.runFor(1500)
  await expect(stale(page)).toBeAttached()
  await expect(resultLine(page)).toHaveText(before ?? '')
  await charge(page).press('Control+Enter')
  await expect(resultLine(page)).not.toHaveText(before ?? '', { timeout: 15_000 })
})

test("clearing a revolver's firearm drops its cylinder gap leak and reruns the load", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  // barrel length from the breech face: clearing the firearm keeps volume, travel and barrel length, only the leak goes
  const revolver = {
    ...fixtureRifle,
    data: { ...fixtureRifle.data, action: 'revolver', cylinderGap: { value: 0.1 } },
  }
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page, 'en', revolver)
  await charge(page).press('Control+Enter')
  await expect(page.getByText(/^Result of \d/)).toBeAttached({ timeout: 15_000 })
  await runSettled(page)
  const before = await resultLine(page).textContent()
  await loadForm(page).getByRole('button', { name: 'Clear the firearm' }).click()
  await expect(stale(page)).toBeAttached()
  await expect(resultLine(page)).not.toHaveText(before ?? '', { timeout: 15_000 })
  await expect(stale(page)).not.toBeAttached()
})
