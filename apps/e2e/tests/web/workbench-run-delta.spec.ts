import { expect, test } from '@playwright/test'
import { loadForm } from './workbench.ts'
import { runSavedLoad, runSettled } from './workbench-run.ts'

test('the key readouts change against the baseline: the first run, else the run kept', async ({
  page,
}) => {
  await runSavedLoad(page)
  const change = page.locator('.result .readout-keys .readout-delta > span')
  const keep = page.locator('.result').getByRole('button', { name: 'Keep as baseline' })
  await expect(keep).toHaveCount(0)
  const charge = loadForm(page).getByLabel(/^Charge mass/)
  const was = Number((await charge.inputValue()).replace(',', '.'))
  const runAt = async (value: number) => {
    await charge.fill(String(value))
    await charge.press('Control+Enter')
    await runSettled(page)
  }
  await runAt(was + 1)
  // pressure, velocity and energy rise against the first run, each signed and with its unit
  await expect(change).toHaveText(/^\+[\d,. ]+ \S+, \+[\d,. ]+ \S+, \+[\d,. ]+ \S+ /)
  await keep.click()
  await expect(keep).toHaveCount(0)
  await runAt(was)
  // the kept run had more charge: each falls
  await expect(change).toHaveText(/^−[\d,. ]+ \S+, −[\d,. ]+ \S+, −[\d,. ]+ \S+ /)
})
