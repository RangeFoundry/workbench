import { expect, type Page, test } from '@playwright/test'
import { barButton } from './bar.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { fixtureLoad, loadForm, openSavedLoad } from './workbench.ts'
import { runSettled } from './workbench-run.ts'

// A load is never lost: a tab closes after Save or with Undo, a reload restores every tab, and a moved tab keeps its draft; every result tab sits in its row
test.beforeEach(({ page }) => storeUnits(page))

const secondLoad = {
  ...fixtureLoad,
  id: '5c0b6a3e-8f1d-4a2b-9c7e-1d2f3a4b5c6d',
  name: 'Second load',
}

const charge = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Charge mass/ })
const tabs = (page: Page) => page.getByRole('tablist', { name: 'All open loads' }).getByRole('tab')
const tab = (page: Page, name: string) =>
  page.getByRole('tablist', { name: 'All open loads' }).getByRole('tab', { name: new RegExp(`^${name}`) })
const draftState = (page: Page) =>
  expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)

/** The charge (g) of each stored load, by name. */
const storedCharges = (page: Page) =>
  page.evaluate(
    (store) =>
      new Promise<Record<string, unknown>>((ok, no) => {
        const open = indexedDB.open(store)
        open.onerror = () => no(open.error)
        open.onsuccess = () => {
          const db = open.result
          const all = db.transaction('records').objectStore('records').getAll()
          all.onerror = () => {
            db.close()
            no(all.error)
          }
          all.onsuccess = () => {
            db.close()
            ok(
              Object.fromEntries(
                all.result
                  .filter((r: { kind: string }) => r.kind === 'load')
                  .map((r: { name: string; data: { charge: unknown } }) => [r.name, r.data.charge]),
              ),
            )
          }
        }
      }),
    'rangefoundry-user-data',
  )

/** Opens the stored load `name` from Saved loads into a tab of its own. */
async function openStored(page: Page, name: string) {
  await (await barButton(page, 'File')).click()
  await page.getByRole('menuitem', { name: /^Saved loads/ }).click()
  await page.getByRole('dialog', { name: 'Saved loads' }).getByRole('button', { name, exact: true }).click()
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true')
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
}

/** Two saved loads open as tabs, each with a draft: the first at 2.45 g, the second (shown) at 2.55 g. */
async function twoDrafts(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./workbench')
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await putRecords(page, [secondLoad])
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await draftState(page)
  await openStored(page, secondLoad.name)
  await charge(page).fill('2.55')
  await draftState(page)
  await expect(tabs(page)).toHaveCount(2)
}

test('Save and close keeps the load in this browser', async ({ page }) => {
  await twoDrafts(page)
  // Delete on the focused tab closes it, though another tab is shown
  await tab(page, fixtureLoad.name).focus()
  await page.keyboard.press('Delete')
  await page.getByRole('dialog').getByRole('button', { name: 'Save and close' }).click()
  await expect(tabs(page)).toHaveCount(1)
  await expect(tab(page, secondLoad.name)).toHaveAttribute('aria-selected', 'true')
  await expect(charge(page)).toHaveValue('2.55')
  await expect
    .poll(() => storedCharges(page))
    .toEqual({ [fixtureLoad.name]: { value: 2.45 }, [secondLoad.name]: fixtureLoad.data.charge })
})

test('Undo brings a closed tab back with its draft, and a reload restores every tab', async ({ page }) => {
  await twoDrafts(page)
  await page.locator('.load-tab').first().locator('.load-close').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close without saving' }).click()
  await expect(tabs(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tabs(page)).toHaveCount(2)
  await expect(tab(page, fixtureLoad.name)).toHaveAttribute('aria-selected', 'true')
  await expect(charge(page)).toHaveValue('2.45')
  await page.reload()
  await expect(tabs(page)).toHaveCount(2)
  await expect(charge(page)).toHaveValue('2.45')
  await tab(page, secondLoad.name).click()
  await expect(charge(page)).toHaveValue('2.55')
})

test('a moved tab keeps its draft, by keyboard, by drag and after a reload', async ({ page }) => {
  await twoDrafts(page)
  const names = page.locator('.load-tab-title')
  await tab(page, fixtureLoad.name).focus()
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect(names).toHaveText([/^Second load/, /^Club load 308/])
  await expect(tab(page, fixtureLoad.name)).toBeFocused()
  await page.reload()
  await expect(names).toHaveText([/^Second load/, /^Club load 308/])
  await tab(page, fixtureLoad.name).dragTo(tab(page, secondLoad.name))
  await expect(names).toHaveText([/^Club load 308/, /^Second load/])
  await tab(page, fixtureLoad.name).click()
  await expect(charge(page)).toHaveValue('2.45')
  await tab(page, secondLoad.name).click()
  await expect(charge(page)).toHaveValue('2.55')
})

for (const [width, height] of [
  [390, 844],
  [1280, 900],
] as const) {
  test(`every result tab is in its row at ${width} px, before and after the first run`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('./workbench')
    await openSavedLoad(page)
    const phone = page.locator('.workspace-tablist').getByRole('tab', { name: 'Results', exact: true })
    if (width < 768) await phone.click()
    const names = [
      width < 768 ? 'Chart' : 'Results',
      ...(width < 768 ? [] : ['Cartridge']),
      'Ladder',
      'Trajectory',
      'Chrono',
      'Groups',
      'Notes',
      'Barrel',
      'Powders',
    ]
    const resultTab = (name: string) => page.getByRole('tab', { name, exact: true })
    for (const name of names) await expect(resultTab(name)).toBeInViewport()
    // before the first run the tabs without a result wait; the others open
    for (const name of ['Ladder', 'Barrel', 'Powders']) await expect(resultTab(name)).toBeDisabled()
    for (const name of ['Trajectory', 'Chrono', 'Groups', 'Notes']) {
      await resultTab(name).click()
      await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible()
    }
    if (width < 768) await page.getByRole('tab', { name: 'Load', exact: true }).click()
    await charge(page).press('Control+Enter')
    await runSettled(page)
    if (width < 768) await phone.click()
    for (const name of names) {
      await resultTab(name).click()
      await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible()
    }
  })
}

test('an unsaved draft load opens the target editor in Groups without requiring Save', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  await page.getByRole('tab', { name: 'Groups', exact: true }).click()
  const panel = page.getByRole('tabpanel', { name: 'Groups', exact: true })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Add photo', exact: true })).toBeVisible({ timeout: 10_000 })
  await expect(panel.getByRole('button', { name: 'Place shots', exact: true })).toBeVisible()
})
