import { expect, type Page, test } from '@playwright/test'
import { choosePreset, storeUnits } from './units.ts'
import { loadForm, openMore } from './workbench.ts'
import { runSavedLoad } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

const notes = (page: Page) => page.locator('.result-notes')
const list = (page: Page) => page.locator('.result-notes-list')
// the sampled band's note belongs to the step shown first
const band = (page: Page) => list(page).locator('li', { hasText: /(Velocity|Sampled)/ })

/** Where the content below the notes starts: the ladder strip and the result tabs, unrounded. */
const below = (page: Page) =>
  page.evaluate(() =>
    ['.workbench-centre > .ladder-strip', '.workbench-results [role="tablist"]'].map(
      (s) => document.querySelector(s)?.getBoundingClientRect().top,
    ),
  )

// one run of the saved load: the phone layout's list first, then the notes at 1280 px; the run is the slow part
test('the line counts the notes, Show opens every one in the page with no box that scrolls and keeps the focus; switching steps, changing an input and the units move nothing below the notes', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await runSavedLoad(page)
  await page.getByRole('tab', { name: 'Results', exact: true }).click()
  const items = list(page).locator('li[data-kind]')
  await expect(band(page)).toHaveCount(1, { timeout: 10_000 })
  const count = await items.count()
  expect(count).toBeGreaterThan(0)
  // the warning line is shown directly when a warning is active; otherwise the count is announced visually hidden
  const hasWarning = (await notes(page).getAttribute('data-warnings')) !== '0'
  if (hasWarning) {
    await expect(notes(page).locator('.result-notes-counts')).toContainText(/^Warning:/)
  } else {
    await expect(notes(page).locator('p.visually-hidden')).toContainText(`${count} result note`)
  }
  // the line's counts by kind add up to the entries
  const counted = await notes(page).evaluate((line) =>
    ['warnings', 'messages', 'notes'].reduce((sum, kind) => sum + Number(line.dataset[kind]), 0),
  )
  expect(counted).toBe(count)
  await expect(list(page)).toBeHidden()
  const toggle = notes(page).getByRole('button')
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  for (const item of await items.all()) await expect(item).toBeVisible()
  // the open list is part of the page: no box of its own cuts or scrolls it
  const boxed = await list(page).evaluate((ul) =>
    [ul, ...ul.querySelectorAll('li')].filter(
      (e) => getComputedStyle(e).overflowY !== 'visible' || e.scrollHeight > e.clientHeight + 1,
    ),
  )
  expect(boxed).toEqual([])
  // the button keeps the focus, so the same key closes the list again
  await expect(toggle).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(list(page)).toBeHidden()

  await page.setViewportSize({ width: 1280, height: 800 })
  const form = loadForm(page)
  await openMore(page, 'powder')
  await form.getByLabel(/^Ladder steps/).fill('5')
  await form.getByLabel(/^Step size/).fill('0.15')
  await form.getByLabel(/^Step size/).press('Control+Enter')
  const steps = page.getByRole('group', { name: 'Charge ladder' }).getByRole('radio')
  await expect(steps).toHaveCount(5, { timeout: 15_000 })
  await expect(band(page)).toHaveCount(1, { timeout: 10_000 })
  const before = await below(page)
  expect(before.every((top) => typeof top === 'number')).toBe(true)

  // another step has no band: its note goes, nothing moves
  const shown = await steps.evaluateAll((radios) =>
    radios.findIndex((r) => (r as HTMLInputElement).checked),
  )
  await steps.nth(shown === 0 ? 1 : 0).check({ force: true })
  await expect(band(page)).toHaveCount(0)
  expect(await below(page)).toEqual(before)
  await steps.nth(shown).check({ force: true })
  await expect(band(page)).toHaveCount(1)
  expect(await below(page)).toEqual(before)

  // an input change marks the result stale
  await form.getByLabel(/^Charge mass/).fill('2.5')
  await expect(page.getByText('Inputs changed', { exact: true }).first()).toBeAttached()
  expect(await below(page)).toEqual(before)

  // the units of the notes change with the preset
  await choosePreset(page, 'US customary')
  await expect(band(page)).toContainText(/ft\/s|Sampled/)
  expect(await below(page)).toEqual(before)
})
