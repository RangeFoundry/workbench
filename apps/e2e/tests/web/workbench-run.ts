import { expect, type Page } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { loadForm, openSavedLoad } from './workbench.ts'

/** Before every page load, Run automatically off: the Workbench then shows Run before any run. */
export const autoRunOff = (page: Page) => page.addInitScript(() => localStorage.setItem('workbenchAutoRun', 'off'))

/** Runs the shown load and gives the result line: step, charge, peak pressure and muzzle velocity. */
export async function runLine(page: Page) {
  await loadForm(page)
    .getByLabel(/^Charge mass/)
    .press('Control+Enter')
  const line = page.locator('.result').getByText(/^Simulation done\. /)
  await expect(line).toBeAttached({ timeout: 15_000 })
  return line.textContent()
}

/** Opens the workbench, opens the fixture load and runs it. */
export async function runSavedLoad(page: Page) {
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  await loadForm(page)
    .getByLabel(/^Charge mass/)
    .press('Control+Enter')
  await expect(page.getByText(/^Result of \d/)).toBeAttached({ timeout: 15_000 })
  await runSettled(page)
}

/** Waits until no run runs and the result is not stale: a later answer replaces the shown result and its selected step. */
export const runSettled = (page: Page) =>
  expect(page.locator('.result[data-running], .result [data-stale]')).toHaveCount(0, {
    timeout: 15_000,
  })
