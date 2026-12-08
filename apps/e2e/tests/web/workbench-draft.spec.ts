import { expect, type Page, test } from '@playwright/test'
import { barButton } from './bar.ts'
import { followNav } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { chooseSavedLoad, fixtureLoad, fixtureRifle, loadForm, openSavedLoad } from './workbench.ts'

// The open load is kept as a draft in this browser: leaving and coming back, or reloading, loses nothing, and the saved load stays as stored
test.beforeEach(({ page }) => storeUnits(page))

const charge = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Charge mass/ })

/** The data of the stored loads. */
const storedLoads = (page: Page) =>
  page.evaluate(
    (store) =>
      new Promise<{ id: string; data: Record<string, unknown> }[]>((ok, no) => {
        const open = indexedDB.open(store)
        open.onerror = () => no(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction('records').objectStore('records').getAll()
          all.onsuccess = () => ok(all.result.filter((r: { kind: string }) => r.kind === 'load'))
        }
      }),
    'rangefoundry-user-data',
  )

test('a changed load survives leaving the workbench and a reload, and the saved load stays as stored', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const asked: string[] = []
  page.on('dialog', (d) => {
    asked.push(d.message())
    return d.dismiss()
  })
  await page.goto('./workbench')
  await openSavedLoad(page)
  const before = await storedLoads(page)
  await charge(page).fill('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
  await followNav(page, 'Database')
  await expect(page).not.toHaveURL(/\/workbench\/?$/)
  await expect(page.getByRole('dialog', { name: /^Leave this page\?/ })).toHaveCount(0)
  await followNav(page, 'Load workbench')
  await expect(charge(page)).toHaveValue('2.45')
  await page.reload()
  await expect(charge(page)).toHaveValue('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
  expect(await storedLoads(page)).toEqual(before)
  expect(asked).toEqual([])
})

test('where the browser refuses the draft, leaving asks again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('loadDraft.')) throw new DOMException('full', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await expect(page.locator('.file-state')).toHaveText('Unsaved')
  await expect(page.locator('.file-message[role="status"]')).toContainText(
    'This browser did not keep the draft. Save keeps the load in this browser; Export to a file… writes it out.',
  )
  await followNav(page, 'Database')
  await expect(page.getByRole('dialog', { name: /^Leave this page\?/ })).toBeVisible()
})

test("two tabs keep a draft each: one tab's changes leave the other's draft as it was", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
  const other = await context.newPage()
  await other.setViewportSize({ width: 1280, height: 900 })
  await other.goto('./workbench')
  // the saved load of the open set, complete once its bullet is seated
  await expect(loadForm(other).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
  await charge(other).fill('2.55')
  await expect(other.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
  await page.reload()
  await expect(charge(page)).toHaveValue('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
})

test('the range records of a saved load stay through a draft, a reload and a save', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  // a native picker cannot be driven: a save goes to the browser's records, as the app's own
  await page.addInitScript(() => {
    ;(window as unknown as Record<string, unknown>).showSaveFilePicker = async () =>
      (await navigator.storage.getDirectory()).getFileHandle('export.json', { create: true })
  })
  const ladderRecords = [
    {
      kind: 'charge',
      value: 2.4,
      strings: [
        { shots: [{ velocity: { value: 801 }, coldBore: true }, { velocity: { value: 806 } }] },
      ],
      pressureSigns: ['ejectorMark'],
      conditions: { airTemperature: { value: 8 } },
    },
  ]
  await page.goto('./workbench')
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await putRecords(page, [
    fixtureRifle,
    { ...fixtureLoad, data: { ...fixtureLoad.data, ladderRecords } },
  ])
  await page.reload()
  await chooseSavedLoad(page)
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
  await charge(page).fill('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
  await page.reload()
  await expect(charge(page)).toHaveValue('2.45')
  await (await barButton(page, 'Save')).click()
  await expect(page.locator('.file-state[data-dirty]')).toHaveCount(0)
  await expect
    .poll(async () => (await storedLoads(page)).map((r) => [r.data.charge, r.data.ladderRecords]))
    .toEqual([[{ value: 2.45 }, ladderRecords]])
})

test("an open tab's draft stays its own, and opens in the next tab once that tab is closed", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
  const other = await context.newPage()
  await other.setViewportSize({ width: 1280, height: 900 })
  await other.goto('./workbench')
  // the saved load of the open set, complete once its bullet is seated
  await expect(loadForm(other).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
  await expect(charge(other)).not.toHaveValue('2.45')
  await other.close()
  await page.close()
  const next = await context.newPage()
  await next.setViewportSize({ width: 1280, height: 900 })
  await next.goto('./workbench')
  await expect(charge(next)).toHaveValue('2.45')
  await expect(next.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
})

test('a draft kept by an earlier version opens, and moves to the draft of this tab', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./workbench')
  const { firearm: _, ...data } = fixtureLoad.data
  // the one draft key every tab shared before drafts were kept per tab, in its format
  const before = {
    tabs: [
      {
        name: 'Club load 308',
        data: { ...data, charge: { value: 2.47 } },
        file: {},
        changed: true,
      },
    ],
    active: 0,
  }
  await page.evaluate((text) => localStorage.setItem('loadDraft', text), JSON.stringify(before))
  await page.reload()
  await expect(charge(page)).toHaveValue('2.47')
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith('loadDraft'))
          .map((k) => (k === 'loadDraft' ? k : 'own')),
      ),
    )
    .toEqual(['own'])
})

test('Save keeps the load in this browser with no file dialog, and a cancelled export leaves the draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  // the user closes the file dialog without choosing a file
  await page.addInitScript(() => {
    ;(window as unknown as Record<string, unknown>).showSaveFilePicker = () =>
      Promise.reject(new DOMException('closed', 'AbortError'))
  })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
  await (await barButton(page, 'Save options')).click()
  await page.getByRole('menuitem', { name: 'Export to a file…' }).click()
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
  await page.reload()
  await expect(charge(page)).toHaveValue('2.45')
  await (await barButton(page, 'Save')).click()
  await expect(page.locator('.file-state')).toHaveAttribute('data-full', /^Saved: .+ \(browser\)$/)
  expect((await storedLoads(page)).map((r) => r.data.charge)).toEqual([{ value: 2.45 }])
})
