import { expect, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { storeUnits } from './units.ts'
import { loadForm } from './workbench.ts'
import { runSavedLoad } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

const note = 'Chamber volume not measured'

test('a record capacity and a volume typed over the measured capacity show the note on screen and in print, in the window', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 650 })
  await runSavedLoad(page)
  // the fixture load's volume follows its brass record's stated capacity, an estimate; the print copies of the note are in the page too
  const message = page.locator('.result-notes-list li', { hasText: note })
  const line = page.locator('.result-notes')
  await expect(message).toHaveCount(1)
  // the field the message concerns carries it
  const volume = loadForm(page).getByLabel(/^Usable case volume/)
  await expect(volume).toHaveAccessibleDescription(new RegExp(note))
  await loadForm(page)
    .getByRole('textbox', { name: /^Case capacity/ })
    .fill('3.6')
  await loadForm(page)
    .getByLabel(/^Charge mass/)
    .press('Control+Enter')
  await expect(page.getByText(note)).toHaveCount(0)
  await loadForm(page)
    .getByLabel(/^Usable case volume/)
    .fill('3.1')
  await loadForm(page)
    .getByLabel(/^Charge mass/)
    .press('Control+Enter')
  await expect(message).toHaveCount(1, { timeout: 15_000 })
  // what to enter is its reason, shown on demand in the open list
  await line.getByRole('button', { name: 'Show', exact: true }).click()
  await expect(message).toBeVisible()
  const reason = message.locator('.result-note-reason')
  await expect(reason).toBeHidden()
  await message.getByRole('button', { name: 'Reason', exact: true }).click()
  await expect(reason).toBeVisible()
  await expect(reason).toContainText('To use a measured case capacity, enter it in the Cartridge card')
  // its field button puts the cursor in the input it concerns
  await message.getByRole('button', { name: /go to the field$/ }).click()
  await expect(volume).toBeFocused()
  const open = await new AxeBuilder({ page }).include('.result-notes').include('.result-notes-list').analyze()
  expect(open.violations.map((v) => v.id)).toEqual([])
  await line.getByRole('button', { name: 'Hide', exact: true }).click()
  await expect(message).toBeHidden()
  // no horizontal overflow, and the results column has no inner vertical scroll box
  const overflow = await page.evaluate(() => {
    const doc = document.scrollingElement
    const results = document.querySelector('.workspace-results')
    return [
      doc ? doc.scrollWidth - doc.clientWidth : 0,
      results ? results.scrollWidth - results.clientWidth : 0,
      results && getComputedStyle(results).overflowY !== 'visible' ? results.scrollHeight - results.clientHeight : 0,
    ]
  })
  expect(overflow.every((x) => x <= 1)).toBe(true)
  const { violations } = await new AxeBuilder({ page }).include('.result-notes').analyze()
  expect(violations.map((v) => v.id)).toEqual([])
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.print-report .report-sub')).toContainText(note)
})
