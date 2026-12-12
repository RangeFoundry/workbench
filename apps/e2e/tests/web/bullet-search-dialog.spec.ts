import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { putRecords } from './user-store.ts'
import { loadForm } from './workbench.ts'

// the Bullet card's search dialog, narrowed by the word `fixture` to the two invented fixture bullets (both .308, 150 and 168 gr); a .308 bullet of the browser's own keeps the list of every bullet longer than that, with or without other catalogue bullets

test.beforeEach(async ({ page }) => {
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  await putRecords(page, [
    {
      kind: 'bullet',
      id: '6a1d3c5e-7f90-4b2d-8e4f-1a3c5e7f9b2d',
      name: 'Own 175 gr',
      saved: '2026-11-07T00:00:00.000Z',
      data: {
        origin: 'user',
        overrides: { name: 'Own 175 gr', diameter: { value: 7.823 }, mass: { value: 11.34 } },
      },
    },
  ])
})

const browse = (page: Page) => loadForm(page).getByRole('button', { name: 'Browse bullets' })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Choose a bullet' })
const box = (page: Page) => dialog(page).getByRole('combobox', { name: 'Search bullets' })

/** The dialog closed with the 168 gr fixture bullet chosen on the card. */
async function chosen168(page: Page) {
  await expect(dialog(page)).toBeHidden()
  await expect(loadForm(page).getByRole('combobox', { name: /^Search bullets/ })).toHaveAttribute(
    'placeholder',
    'Fixture Bullets 30 Cal 168 gr HPBT Fixture',
  )
}

test('the keyboard finds, highlights and chooses a bullet', async ({ page }) => {
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  await browse(page).focus()
  await page.keyboard.press('Enter')
  await expect(box(page)).toBeFocused()
  const options = dialog(page).getByRole('option')

  // a caliber and a weight the names do not carry as typed, a weight in grams
  for (const typed of ['fixture 308 168', 'fixture .308 168gr', 'fixture 10.9g']) {
    await box(page).fill(typed)
    await expect(options).toHaveCount(1)
    await expect(options.first()).toContainText('168 gr HPBT')
  }

  await box(page).fill('fixture')
  await expect(options).toHaveCount(2)
  await expect(options.first()).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(box(page)).toHaveAttribute('aria-activedescendant', (await options.nth(1).getAttribute('id')) ?? '')
  await expect(dialog(page).getByLabel('Highlighted bullet')).toContainText('168 gr HPBT')

  // Escape leaves the choice as it was and the focus on the button
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
  await expect(browse(page)).toBeFocused()
  await expect(loadForm(page).getByRole('combobox', { name: /^Search bullets/ })).toHaveAttribute(
    'placeholder',
    'Search bullets',
  )

  await page.keyboard.press('Enter')
  // the reopened dialog shows the list for the card's text (all bullets) and highlights its first row
  await expect.poll(() => options.count()).toBeGreaterThan(2)
  await box(page).fill('fixture')
  await expect(options).toHaveCount(2)
  await expect(options.first()).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await chosen168(page)
})

test('Sort by reorders the result and the focus returns to the search box', async ({ page }) => {
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  await browse(page).click()
  const options = dialog(page).getByRole('option')
  await box(page).fill('fixture')
  await expect(options).toHaveCount(2)
  const sortBy = dialog(page).getByRole('combobox', { name: 'Sort by' })
  await sortBy.click()
  await page.getByRole('option', { name: 'Heaviest first' }).click()
  await expect(options.first()).toContainText('168 gr HPBT')
  await expect(box(page)).toBeFocused()
  await sortBy.click()
  await page.getByRole('option', { name: 'Manufacturer and name' }).click()
  await expect(options.first()).toContainText('150 gr')
  await expect(box(page)).toBeFocused()
})

test("the card's own field finds a bullet by the same words as the dialog", async ({ page }) => {
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  const field = loadForm(page).getByRole('combobox', { name: /^Search bullets/ })
  for (const typed of ['fixture 308 168', 'hpbt fixture 10.9g'] as const) {
    await field.fill(typed)
    const options = page.getByRole('listbox', { name: 'Matches' }).getByRole('option')
    await expect(options).toHaveCount(1)
    await expect(options.first()).toContainText('168 gr HPBT')
  }
})

test('keys pressed right after typing act on the list of the typed text (#884)', async ({ page }) => {
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  await browse(page).click()
  const options = dialog(page).getByRole('option')
  await expect.poll(() => options.count()).toBeGreaterThan(2)
  // no wait for the new list: ArrowDown and Enter go to the list of `fixture`, not to the one shown before
  await box(page).fill('fixture')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await chosen168(page)
})

test('the reopened dialog never shows the rows of the previous search (#884)', async ({ page }) => {
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  await browse(page).click()
  const options = dialog(page).getByRole('option')
  await box(page).fill('fixture 168')
  await expect(options).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
  // the number of rows of each list the dialog shows from now on
  await page.evaluate(() => {
    const counts: number[] = []
    Object.assign(window, { listCounts: counts })
    new MutationObserver(() => {
      const n = document.querySelectorAll('[role="dialog"] [role="option"]').length
      if (n > 0 && counts.at(-1) !== n) counts.push(n)
    }).observe(document.body, { childList: true, subtree: true })
  })
  await browse(page).click()
  // the card's field is empty: every bullet, never the one row of `fixture 168`
  await expect.poll(() => options.count()).toBeGreaterThan(2)
  expect(await page.evaluate(() => (window as unknown as { listCounts: number[] }).listCounts)).not.toContain(1)
})

test('the bullet chooser stays inside the viewport with one scrolling list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await gotoHydrated(page, '/workbench?cartridge=308-win')
  await browse(page).click()
  const options = dialog(page).getByRole('option')
  await expect.poll(() => options.count()).toBeGreaterThan(2)
  const metrics = await dialog(page).evaluate((el) => {
    const inner = el.closest('.mantine-Modal-inner')
    const content = el.closest('.mantine-Modal-content') ?? el
    const body = el.querySelector('.mantine-Modal-body')
    const list = el.querySelector('.bd-list')
    return {
      inner: inner ? inner.scrollHeight - inner.clientHeight : 0,
      body: body ? body.scrollHeight - body.clientHeight : 0,
      fitsViewport: content.getBoundingClientRect().bottom <= window.innerHeight + 1,
      listScrolls: list ? list.scrollHeight > list.clientHeight : false,
    }
  })
  expect(metrics.inner).toBeLessThanOrEqual(1)
  expect(metrics.body).toBeLessThanOrEqual(1)
  expect(metrics.fitsViewport).toBe(true)
  expect(metrics.listScrolls).toBe(true)
})
