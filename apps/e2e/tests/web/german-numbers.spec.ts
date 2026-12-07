import { expect, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openSavedLoad } from './workbench.ts'

test.beforeEach(({ page }) => storeUnits(page))

test('under German the workbench writes and takes a decimal comma and its results show it', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.addInitScript((store) => localStorage.setItem(store, 'de'), 'language')
  await gotoHydrated(page, '/workbench')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await openSavedLoad(page, 'de')

  const charge = loadForm(page, 'Laborierung').getByRole('textbox', { name: /^Ladungsmasse/ })
  await expect(charge).toHaveValue('2,40')
  const line = page.locator('.result').getByText(/^Simulation abgeschlossen\. /)
  // a comma and a point both give the value; the result writes the comma
  for (const [typed, shown] of [
    ['2,5', '2,50'],
    ['2.6', '2,60'],
  ] as const) {
    await charge.fill(typed)
    await charge.press('Control+Enter')
    await expect(line).toContainText(`Stufe 1, ${shown} g: `, { timeout: 15_000 })
  }
  // leaving the field writes the value as the language does
  await charge.blur()
  await expect(charge).toHaveValue('2,6')

  // what the run computed has no decimal point
  const keys = page.locator('.readout-keys').first()
  await expect(keys).toContainText(/\d,\d/)
  expect(await keys.innerText()).not.toMatch(/\d\.\d/)

  const { violations } = await new AxeBuilder({ page })
    .include('form[aria-label="Laborierung"]')
    .include('.readout-keys')
    .analyze()
  expect(violations.map((v) => v.id)).toEqual([])
})

test('under English a pasted text goes in at the caret, as a native paste does', async ({
  page,
}) => {
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  const charge = loadForm(page).getByLabel(/^Charge mass/)
  await expect(charge).toHaveValue('2.40')
  await charge.evaluate((el: HTMLInputElement) => {
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    const clipboardData = new DataTransfer()
    clipboardData.setData('text', '1')
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    )
  })
  await expect(charge).toHaveValue('2.401')
})
