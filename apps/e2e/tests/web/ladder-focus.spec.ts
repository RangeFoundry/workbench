import { expect, test } from '@playwright/test'
import { storeUnits } from './units.ts'
import { loadForm, openMore } from './workbench.ts'
import { runSavedLoad, runSettled } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

for (const width of [1280, 390])
  test(`at ${width} px the arrow keys walk the ladder grid and the readouts follow the selected row`, async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height: 800 })
    await runSavedLoad(page)
    const form = loadForm(page)
    await openMore(page, 'powder')
    await form.getByLabel(/^Ladder steps/).fill('5')
    await form.getByRole('radio', { name: 'Charge', exact: true }).check()
    await form.getByLabel(/^Step size/).fill('0.15')
    await form.getByLabel(/^Step size/).press('Control+Enter')
    // the phone layout keeps the run's ladder behind its Results tab; the full grid leads the Ladder tab (#209)
    const results = page.locator('.workspace-tablist').getByRole('tab', { name: 'Results', exact: true })
    if (await results.isVisible()) await results.click()
    const ladderTab = page.getByRole('tab', { name: 'Ladder & Chrono', exact: true })
    await ladderTab.waitFor({ state: 'visible', timeout: 15_000 })
    await ladderTab.click()
    const grid = page.getByRole('grid', { name: 'Charge ladder steps' })
    const rows = grid.locator('tbody > tr')
    await expect(rows).toHaveCount(5, { timeout: 15_000 })
    await runSettled(page)
    const peak = page.locator('.result .readout-keys .readout-big').first()

    await grid.locator('tbody > tr[aria-selected="true"]').focus()
    for (const [key, row] of [
      ['Home', rows.first()],
      ['End', rows.last()],
      ['ArrowUp', rows.nth(3)],
    ] as const) {
      await page.keyboard.press(key)
      await expect(row).toHaveAttribute('aria-selected', 'true')
      await expect(row).toBeFocused()
      // the row's peak pressure is the readout's
      const cell = (await row.locator('td').nth(2).innerText()).split(' ')[0] ?? ''
      await expect(peak).toContainText(cell)
    }
  })
