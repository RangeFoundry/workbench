import { expect, test } from '@playwright/test'
import { loadForm } from './workbench.ts'
import { runSavedLoad, runSettled } from './workbench-run.ts'

test('a second run with more charge shows the rise of each key readout and the charge change on one line', async ({
  page,
}) => {
  await runSavedLoad(page)
  const change = page.locator('.result .readout-keys .readout-delta')
  await expect(change).toHaveCount(0)
  const charge = loadForm(page).getByLabel(/^Charge mass/)
  const was = Number((await charge.inputValue()).replace(',', '.'))
  await charge.fill(String(was + 1))
  await charge.press('Control+Enter')
  await runSettled(page)
  // pressure, velocity and energy rise, each signed and with its unit
  await expect(change).toHaveText(
    /^\+[\d,. ]+ \S+, \+[\d,. ]+ \S+, \+[\d,. ]+ \S+ since charge [\d,.]+ → [\d,.]+ \S+$/,
  )
})
