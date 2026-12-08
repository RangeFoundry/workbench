import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openMore } from './workbench.ts'

test.beforeEach(({ page }) => storeUnits(page))

const result = (page: Page) => page.locator('.result').getByText(/^Simulation done\. /)
const charge = (page: Page) => loadForm(page).getByLabel(/^Charge mass/)
const twist = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Twist/ })
/** The defaults line: the values under More the load uses without the user typing them, one entry per field. */
const untyped = (page: Page) => loadForm(page).locator('.defaults-line')
/** A default in use: its entry in the defaults line, or its shown field marked as one. */
const row = (page: Page, key: string) =>
  loadForm(page).locator(
    `.defaults-line [data-default="${key}"], input[data-field="${key}"][data-defaulted]`,
  )

/** A fresh profile without a firearm: 308 Win with the fixture bullet and FP40, every value but the charge from records and defaults. */
async function freshLoad(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 })
  await gotoHydrated(
    page,
    '/workbench?cartridge=308-win&bullet=fixture-bullet-168&powder=fixture-powder-fp40',
  )
  // volume and travel follow the seated bullet once it is read
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2)
}

/** The line holds the seated volume, the assumed barrel length and the assumed start pressure. */
async function listsDefaults(page: Page) {
  await expect(untyped(page)).toHaveCount(1)
  for (const key of ['volume', 'barrel', 'startPressure', 'twist'])
    await expect(row(page, key)).toHaveCount(1)
  await expect(row(page, 'charge')).toHaveCount(0)
}

/** A typed twist, one unit over the default: the field is the user's now. */
async function typeTwist(page: Page) {
  const shown = Number.parseFloat((await twist(page).inputValue()).replace(/^1\s*(:|in)\s*/, ''))
  await twist(page).fill(String(shown + 1))
}

/** Types the field's shown value again: the value stays, the field is the user's. */
async function retype(field: ReturnType<Page['getByRole']>) {
  const shown = await field.inputValue()
  await field.fill('')
  await field.fill(shown)
}

/** Runs the fresh load with a 2.4 g charge, auto-run off. */
async function run(page: Page) {
  await charge(page).fill('2.4')
  await page.getByRole('button', { name: 'Run simulation' }).click()
  await expect(result(page)).toBeAttached({ timeout: 15_000 })
}

test('a start pressure typed equal to the default is not listed as not typed', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('workbenchAutoRun', 'off'))
  await freshLoad(page, 1280)
  // the model parameters are under the Powder card's More
  await openMore(page, 'powder')
  await retype(loadForm(page).getByRole('textbox', { name: /^Start pressure/ }))
  await run(page)
  await expect(row(page, 'volume')).toHaveCount(1)
  await expect(row(page, 'startPressure')).toHaveCount(0)
})

test('a barrel length typed equal to the default is not listed as not typed', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('workbenchAutoRun', 'off'))
  await freshLoad(page, 1280)
  // the rifle class's assumption, 24 in
  await page.getByRole('textbox', { name: /^Barrel length/ }).fill('609.6')
  await run(page)
  await expect(row(page, 'volume')).toHaveCount(1)
  await expect(row(page, 'barrel')).toHaveCount(0)
  await expect(row(page, 'travel')).toHaveCount(0)
})

for (const width of [390, 1280]) {
  test(`at ${width} px, Run lists the values the user did not type, and a typed twist leaves the list`, async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem('workbenchAutoRun', 'off'))
    await freshLoad(page, width)
    await charge(page).fill('2.4')
    await page.getByRole('button', { name: 'Run simulation' }).click()
    await expect(result(page)).toBeAttached({ timeout: 15_000 })
    // on a phone Run shows the Results view: the inputs and their defaults line are behind the Setup tab
    if (width < 600) await page.getByRole('tab', { name: 'Setup', exact: true }).click()
    await listsDefaults(page)
    await typeTwist(page)
    await page.getByRole('button', { name: 'Run simulation' }).click()
    if (width < 600) await page.getByRole('tab', { name: 'Setup', exact: true }).click()
    await expect(row(page, 'twist')).toHaveCount(0, { timeout: 15_000 })
    await expect(row(page, 'volume')).toHaveCount(1)
  })

  test(`at ${width} px, auto-run lists the values the user did not type, and a typed twist leaves the list`, async ({
    page,
  }) => {
    await freshLoad(page, width)
    await charge(page).fill('2.4')
    await expect(result(page)).toBeAttached({ timeout: 15_000 })
    await listsDefaults(page)
    await typeTwist(page)
    await expect(row(page, 'twist')).toHaveCount(0, { timeout: 15_000 })
    await expect(row(page, 'volume')).toHaveCount(1)
  })
}
