import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { chooseSavedLoad, fixtureLoad, fixtureRifle, loadForm } from './workbench.ts'
import { runLine } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

/** The fixture bullet as a record that does not state its construction, as most catalogue bullets do not. */
async function withoutConstruction(page: Page) {
  let served = false
  await page.route('**/api/bullets/fixture-bullet-168.json', async (route) => {
    const { construction: _, ...record } = await (await route.fetch()).json()
    served = true
    await route.fulfill({ json: record })
  })
  return () => served
}

/** Opens 308 Win with the fixture bullet and FP40, a powder fitted without a start pressure of its own, and gives the start pressure field once the bullet is seated. */
async function startPressure(page: Page) {
  // from 62em high the Powder card lists its model parameters
  await page.setViewportSize({ width: 1280, height: 1100 })
  await gotoHydrated(
    page,
    '/workbench?cartridge=308-win&bullet=fixture-bullet-168&powder=fixture-powder-fp40',
  )
  // the bullet record is read once it is seated: volume and travel follow the seating
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2)
  return loadForm(page).getByRole('textbox', { name: /^Start pressure/ })
}

test('a bullet without a construction at the assumed rifle barrel takes the handgun monolithic start pressure', async ({
  page,
}) => {
  const served = await withoutConstruction(page)
  const field = await startPressure(page)
  expect(served()).toBe(true)
  // 50 MPa: the higher of handgun monolithic (50 MPa) and the fit of the powder (30 MPa)
  await expect(field).toHaveValue('500')
  await expect(field).not.toHaveAccessibleDescription('')
})

test('a barrel length of Settings counts as assumed: it holds one length for every cartridge', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('workbenchDefaults', JSON.stringify({ barrelLength: 0.61 })),
  )
  const served = await withoutConstruction(page)
  const field = await startPressure(page)
  expect(served()).toBe(true)
  await expect(field).toHaveValue('500')
})

/** The fixture rifle with a barrel under 300 mm: the start pressure takes the handgun class. */
const shortRifle = { ...fixtureRifle, data: { ...fixtureRifle.data, barrelLength: { value: 250 } } }

/** Opens the fixture load in the short rifle with a bullet record without a construction and `analysis`, once the bullet is seated. */
async function openSaved(page: Page, analysis: object) {
  // from 62em high the Powder card lists its model parameters
  await page.setViewportSize({ width: 1280, height: 1100 })
  const served = await withoutConstruction(page)
  const saved = {
    ...fixtureLoad,
    data: { ...fixtureLoad.data, firearm: `user:${shortRifle.id}`, analysis },
  }
  await gotoHydrated(page, '/workbench')
  await putRecords(page, [shortRifle, saved])
  await page.reload()
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await chooseSavedLoad(page)
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2)
  expect(served()).toBe(true)
}

test('a load saved before the current rule with its default start pressure opens at the current default', async ({
  page,
}) => {
  // saved before the current rule: 308 bar, the handgun jacketed value a bullet without a construction took then
  await openSaved(page, { overrides: { startPressure: 308 } })
  // 50 MPa: barrel under 300 mm, a construction not known counts as monolithic
  await expect(loadForm(page).getByRole('textbox', { name: /^Start pressure/ })).toHaveValue('500')
  await expect(page.getByRole('status').filter({ hasText: /308\s*bar.+500\s*bar/ })).toBeVisible()
  await page.getByRole('button', { name: 'Run simulation' }).click()
  await expect(page.locator('.result details li[data-field="startPressure"]')).toHaveCount(1, {
    timeout: 15_000,
  })
})

test('a start pressure typed at the earlier default and saved with the mark list stays as typed', async ({
  page,
}) => {
  // saved since the mark: the empty list says the 308 bar was typed
  await openSaved(page, { overrides: { startPressure: 308 }, fromDefault: [] })
  // the run needs the records the derivation waits for
  await runLine(page)
  await expect(loadForm(page).getByRole('textbox', { name: /^Start pressure/ })).toHaveValue('308')
  await expect(page.getByRole('status').filter({ hasText: /308\s*bar.+500\s*bar/ })).toHaveCount(0)
})
