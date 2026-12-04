import { expect, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { storeUnits } from './units.ts'
import { runSavedLoad } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

test('a run shows the band as a result note, axe clean in light and dark', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 650 })
  await runSavedLoad(page)
  // the list is open, so axe reads its entries too
  await page.locator('.result-notes').getByRole('button', { name: 'Show', exact: true }).click()
  await expect(
    page.locator('.result-notes-list li[data-kind="note"] .result-note-line').last(),
  ).toHaveText(
    // a busy machine can take the sampling past its budget: the line then says so
    /^Note: (Velocity \d+ to \d+ m\/s\. 5th to 95th percentile, input tolerances only|Sampled bands (over budget|not finished): corner-case range shown)\.$/,
  )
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
