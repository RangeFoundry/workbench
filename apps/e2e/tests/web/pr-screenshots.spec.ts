import { expect, test } from '@playwright/test'
import { storeUnits } from './units.ts'
import { loadForm } from './workbench.ts'
import { runSavedLoad, runSettled } from './workbench-run.ts'

const dir = process.env.SHOT_DIR
const tag = process.env.SHOT_TAG ?? 'after'

test.skip(!dir, 'only the pull request screenshot job sets SHOT_DIR')
test.beforeEach(({ page }) => storeUnits(page))

for (const [name, width, height] of [
  ['desktop-1600', 1600, 1000],
  ['laptop-1280', 1280, 720],
  ['phone-390', 390, 844],
] as const) {
  test(`animate shot ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await runSavedLoad(page)
    if (width < 992) await page.getByRole('tab', { name: 'Results', exact: true }).first().click()
    await page.getByRole('button', { name: 'Animate shot', exact: true }).first().click()
    const modal = page.getByRole('dialog', { name: 'Animate shot' })
    await expect(modal.locator('.strip-bullet')).toBeAttached()
    await modal.getByRole('button', { name: 'Peak breech pressure' }).click()
    await page.waitForTimeout(1000)
    await page.screenshot({ path: `${dir}/${tag}-animate-${name}.png` })
  })
}

for (const width of [1411, 1920, 2560]) {
  test(`results with a pressure warning ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await runSavedLoad(page)
    const charge = loadForm(page).getByLabel(/^Charge mass/)
    await charge.fill('2.9')
    await charge.press('Control+Enter')
    await expect(page.locator('.result-notes[data-kind="warning"]')).toBeVisible({ timeout: 15_000 })
    await runSettled(page)
    await page.waitForTimeout(1000)
    await page.screenshot({ path: `${dir}/${tag}-results-${width}.png` })
  })
}
