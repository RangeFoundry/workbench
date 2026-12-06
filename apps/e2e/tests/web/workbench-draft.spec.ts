import { expect, type Page, test } from '@playwright/test'
import { followNav } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openSavedLoad } from './workbench.ts'

// The open load is kept as a draft in this browser: leaving and coming back, or reloading, loses nothing, and the saved load stays as stored
test.beforeEach(({ page }) => storeUnits(page))

const charge = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Charge mass/ })

/** The data of the stored loads. */
const storedLoads = (page: Page) =>
  page.evaluate(
    (store) =>
      new Promise<{ id: string; data: unknown }[]>((ok, no) => {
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
  await expect(page.locator('.file-state-brief')).toHaveText('Draft in this browser')
  await followNav(page, 'Database')
  await expect(page).not.toHaveURL(/\/workbench\/?$/)
  await expect(page.getByRole('dialog', { name: /^Leave this page\?/ })).toHaveCount(0)
  await followNav(page, 'Load workbench')
  await expect(charge(page)).toHaveValue('2.45')
  await page.reload()
  await expect(charge(page)).toHaveValue('2.45')
  await expect(page.locator('.file-state-brief')).toHaveText('Draft in this browser')
  expect(await storedLoads(page)).toEqual(before)
  expect(asked).toEqual([])
})

test('where the browser refuses the draft, leaving asks again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'loadDraft') throw new DOMException('full', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await page.goto('./workbench')
  await openSavedLoad(page)
  await charge(page).fill('2.45')
  await expect(page.locator('.file-state')).toHaveText('Unsaved')
  await followNav(page, 'Database')
  await expect(page.getByRole('dialog', { name: /^Leave this page\?/ })).toBeVisible()
})
