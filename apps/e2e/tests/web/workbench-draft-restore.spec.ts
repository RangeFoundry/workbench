import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { barButton } from './bar.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { chooseSavedLoad, fixtureLoad, fixtureRifle, loadForm, openSavedLoad } from './workbench.ts'

// What a reload brings back of the kept draft: an address or a chosen saved load comes first, a lost record leaves the rest
test.beforeEach(async ({ page }) => {
  await storeUnits(page)
  await page.setViewportSize({ width: 1280, height: 900 })
})

const charge = (page: Page) => loadForm(page).getByRole('textbox', { name: /^Charge mass/ })
const loadTabs = (page: Page) => page.locator('.load-tabs .load-tab-name')

/** Edits the stored fixture load into a draft of this tab. */
async function keepDraft(page: Page) {
  await charge(page).fill('2.45')
  await expect(page.locator('.page-bar-status .file-state')).toHaveText(/^Draft, autosaved \d/)
}

const secondLoad = {
  ...fixtureLoad,
  id: '7d1f3a52-6c0e-4b8a-9e27-3f5b1c8d4a60',
  name: 'Second load',
  saved: '2026-11-20T09:00:00.000Z',
  data: { ...fixtureLoad.data, charge: { value: 2.3 } },
}

const firsts: [string, (page: Page, link: string) => Promise<unknown>][] = [
  [
    'a saved load opened from the home page',
    async (page) => {
      await gotoHydrated(page, '/')
      await putRecords(page, [secondLoad])
      await gotoHydrated(page, '/')
      await page
        .getByRole('navigation', { name: 'Continue' })
        .getByRole('link', { name: secondLoad.name })
        .click()
      await expect(page.locator('.file-state')).toHaveAttribute('data-full', /Second load/)
    },
  ],
  ['a Copy link', (page, link) => gotoHydrated(page, link)],
  ['a ?powder= link', (page) => gotoHydrated(page, './workbench?powder=fixture-powder-fp40')],
]

for (const [name, open] of firsts)
  test(`${name} wins over the kept draft, which stays as a load of its own`, async ({ page }) => {
    await page.goto('./workbench')
    await openSavedLoad(page)
    await (await barButton(page, 'Copy link')).click()
    const link = page.url()
    await gotoHydrated(page, './workbench')
    await keepDraft(page)
    await page.goto('about:blank')
    await open(page, link)
    await expect(loadTabs(page)).toHaveCount(2)
    await expect(charge(page)).not.toHaveValue('2.45')
    await page.locator('.load-tabs .load-tab-name:not([aria-current])').click()
    await expect(charge(page)).toHaveValue('2.45')
  })

const lost: [string, Record<string, unknown>, string, (c: BrowserContext) => Promise<unknown>][] = [
  [
    'a powder the network does not answer',
    fixtureLoad.data,
    'fixture-powder-fp40',
    (context) => context.route('**/api/powders/fixture-powder-fp40.json', (r) => r.abort()),
  ],
  [
    'a deleted bullet design',
    { ...fixtureLoad.data, bullet: 'user:5e2b9c41-8a7d-4f06-b3c1-9d0e6a2f7b18' },
    'user:5e2b9c41-8a7d-4f06-b3c1-9d0e6a2f7b18',
    async () => {},
  ],
]

for (const [name, data, missing, fail] of lost)
  test(`the draft of ${name} names it as a saved load does, and the rest comes back`, async ({
    page,
    context,
  }) => {
    await gotoHydrated(page, './workbench')
    await putRecords(page, [fixtureRifle, { ...fixtureLoad, data }])
    await page.reload()
    await chooseSavedLoad(page)
    await expect(charge(page)).toHaveValue('2.40')
    await keepDraft(page)
    await fail(context)
    await page.reload()
    await expect(charge(page)).toHaveValue('2.45')
    const note = page.locator('.file-message[role="status"]')
    await expect(note).toContainText(missing)
    // another tab opens the saved load itself, this tab's draft being its own
    const saved = await context.newPage()
    await saved.setViewportSize({ width: 1280, height: 900 })
    await gotoHydrated(saved, './workbench')
    await expect(charge(saved)).toHaveValue('2.40')
    await expect(saved.locator('.file-message[role="status"]')).toHaveText(
      (await note.textContent()) ?? '',
    )
  })

test('a new load is what a reload shows, the earlier draft staying behind it', async ({ page }) => {
  const start = page.getByRole('region', { name: 'Start a load' })
  await gotoHydrated(page, './workbench')
  // a load never saved: its cartridge picked, its charge typed
  await start.getByRole('button', { name: '308 Win.' }).click()
  await keepDraft(page)
  await page.getByRole('button', { name: 'New load' }).click()
  await expect(start).toBeVisible()
  await page.reload()
  await expect(loadTabs(page)).toHaveCount(2)
  await expect(start).toBeVisible()
  await page.locator('.load-tabs .load-tab-name:not([aria-current])').click()
  await expect(charge(page)).toHaveValue('2.45')
})
