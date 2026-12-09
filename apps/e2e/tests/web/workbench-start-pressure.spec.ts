import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { chooseSavedLoad, fixtureLoad, fixtureRifle, loadForm, openMore } from './workbench.ts'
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
  await gotoHydrated(
    page,
    '/workbench?cartridge=308-win&bullet=fixture-bullet-168&powder=fixture-powder-fp40',
  )
  // the bullet record is read once it is seated: volume and travel follow the seating
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2)
  // the model parameters are under the Powder card's More
  await openMore(page, 'powder')
  return loadForm(page).getByRole('textbox', { name: /^Start pressure/ })
}

test('a bullet without a construction in a rifle cartridge at its assumed barrel takes the jacketed rifle start pressure', async ({
  page,
}) => {
  const served = await withoutConstruction(page)
  const field = await startPressure(page)
  expect(served()).toBe(true)
  // 29.2 MPa: jacketed assumed, the rifle barrel of a rifle cartridge
  await expect(field).toHaveValue('292')
  await expect(field).not.toHaveAccessibleDescription('')
})

test('a barrel length of Settings follows the cartridge class: a rifle cartridge takes the rifle start pressure, whatever the length', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('workbenchDefaults', JSON.stringify({ barrelLength: 0.25 })),
  )
  const served = await withoutConstruction(page)
  const field = await startPressure(page)
  expect(served()).toBe(true)
  // 29.2 MPa: jacketed assumed, rifle; by its 250 mm, or the higher of both, it would be handgun jacketed (30.8 MPa)
  await expect(field).toHaveValue('292')
})

test('a barrel length typed equal to the one of Settings decides by its length', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('workbenchDefaults', JSON.stringify({ barrelLength: 0.25 })),
  )
  await withoutConstruction(page)
  const field = await startPressure(page)
  await expect(field).toHaveValue('292')
  const barrel = loadForm(page).getByRole('textbox', { name: /^Barrel length/ })
  await expect(barrel).toHaveValue('250')
  // typed over the shown default, as a user does: the same text alone fires no change
  await barrel.clear()
  await barrel.pressSequentially('250')
  // 30.8 MPa: jacketed assumed, handgun by its 250 mm
  await expect(field).toHaveValue('308')
})

/** Opens the fixture load in the fixture rifle (609.6 mm) with a bullet record without a construction and `analysis`, once the bullet is seated. */
async function openSaved(page: Page, analysis: object) {
  const served = await withoutConstruction(page)
  const saved = { ...fixtureLoad, data: { ...fixtureLoad.data, analysis } }
  await gotoHydrated(page, '/workbench')
  await putRecords(page, [fixtureRifle, saved])
  await page.reload()
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await chooseSavedLoad(page)
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2)
  expect(served()).toBe(true)
  // the model parameters are under the Powder card's More
  await openMore(page, 'powder')
}

const field = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Start pressure/ })

test('a load saved with the default start pressure of an earlier rule opens at the current default and says so', async ({
  page,
}) => {
  await openSaved(page, { overrides: { startPressure: 500 }, fromDefault: ['startPressure'] })
  await expect(field(page)).toHaveValue('292')
  // the run on opening keeps the line in its own status
  await expect(
    page.getByRole('status').filter({ hasText: /500\s*bar.+292\s*bar.+Simulation done/ }),
  ).toBeVisible()
  await expect(
    loadForm(page).locator('input[data-field="startPressure"][data-defaulted]'),
  ).toHaveCount(1, {
    timeout: 15_000,
  })
  // another value offers the way back to the default
  await field(page).fill('400')
  await expect(field(page)).toHaveValue('400')
  await expect(loadForm(page).getByRole('button', { name: /^Reset start pressure/i })).toBeVisible()
})

test('a load saved without a start pressure, run at the fit of its powder in a rifle barrel, says it moved', async ({
  page,
}) => {
  // a catalogue powder in a known rifle barrel kept the 30 MPa of its fit, which a load does not save
  await openSaved(page, {})
  await expect(field(page)).toHaveValue('292')
  await expect(page.getByRole('status').filter({ hasText: /300\s*bar.+292\s*bar/ })).toBeVisible()
})

test('a load saved with a typed barrel length opens with it over its firearm and decides the start pressure by it', async ({
  page,
}) => {
  await openSaved(page, {
    overrides: { startPressure: 308 },
    fromDefault: ['startPressure'],
    barrelLength: 250,
  })
  await expect(loadForm(page).getByRole('textbox', { name: /^Barrel length/ })).toHaveValue('250')
  // 30.8 MPa: handgun by the typed 250 mm, not rifle by the firearm's 609.6 mm
  await expect(field(page)).toHaveValue('308')
})

test('a start pressure typed and saved with the mark list stays as typed', async ({ page }) => {
  // the empty list says the 500 bar was typed
  await openSaved(page, { overrides: { startPressure: 500 }, fromDefault: [] })
  // the run needs the records the derivation waits for
  await runLine(page)
  await expect(field(page)).toHaveValue('500')
  await expect(page.getByRole('status').filter({ hasText: /500\s*bar.+292\s*bar/ })).toHaveCount(0)
})
