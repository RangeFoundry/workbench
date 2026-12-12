import { expect, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { storeUnits } from './units.ts'
import { runSavedLoad } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

test('the readouts and the open result notes of a run are axe clean in light and dark', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 650 })
  await runSavedLoad(page)
  // the list is open, so axe reads its entries too
  await page.locator('.result-notes').getByRole('button', { name: 'Show', exact: true }).click()
  // the fixture powder has no temperature coefficient: its cold-side note arrives after the result
  await expect(page.locator('.result-notes-list li', { hasText: /Cold side: peak pressure/ })).toBeVisible({
    timeout: 10_000,
  })
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const { violations } = await new AxeBuilder({ page })
      .include('.readout-keys')
      .include('.result-notes')
      .include('.result-notes-list')
      .include('.readout-list')
      .analyze()
    expect(violations.map((v) => v.id)).toEqual([])
  }
})
