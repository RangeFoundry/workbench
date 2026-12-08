import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openSavedLoad } from './workbench.ts'
import { runSavedLoad } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

test('on a phone Run is one shown button and the form keeps no hidden focus stop for it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  await expect(page.getByRole('button', { name: 'Run simulation' })).toHaveCount(1)
  await expect(loadForm(page).locator('.run-bar')).toBeHidden()

  // the Tab key reaches the one Run button, and what it focuses is on the screen
  const run = page.getByRole('button', { name: 'Run simulation' })
  await run.focus()
  const box = await run.boundingBox()
  expect(box?.x).toBeGreaterThanOrEqual(0)
  expect(box?.width).toBeGreaterThanOrEqual(44)
  expect(box?.height).toBeGreaterThanOrEqual(44)
  await expect(run).toBeInViewport({ ratio: 1 })
})

// the rows open under the button, so with the button at the top of the Setup panel they open in view
test("on a phone the Cartridge card's More opens its primer, brass and lots in view from the top of the Setup panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  await page.getByRole('tab', { name: 'Setup' }).click()
  const card = loadForm(page).locator('section[data-panel="cartridge"]')
  await card.locator('.more-toggle').evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await card.locator('.more-toggle').click()
  // a tap at the first field's center reaches the field
  const first = card.locator('.keeping-fields input').first()
  await expect
    .poll(() =>
      first.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e
      }),
    )
    .toBe(true)
})

/** Scrolled down as far as the page and each of its scroll areas go, as a thumb does: the page does not scroll sideways and the page bar's actions stay whole on the screen. */
async function fitsTheScreen(page: Page) {
  await page.evaluate(() => {
    for (const e of [...document.querySelectorAll('main *'), document.scrollingElement])
      if (e) e.scrollTop = e.scrollHeight
  })
  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.scrollingElement as HTMLElement
        return root.scrollWidth - root.clientWidth
      }),
    )
    .toBe(0)
  await expect(page.getByRole('button', { name: 'Page actions' })).toBeInViewport({ ratio: 1 })
}

test.describe('on a 360 px touch screen', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })

  test('the workbench tabs scrolled to their ends keep the page bar and the playback in view', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await runSavedLoad(page)
    await page.getByRole('tab', { name: 'Setup', exact: true }).click()
    await fitsTheScreen(page)
    await page.getByRole('tab', { name: 'Chart and ladder', exact: true }).click()
    await fitsTheScreen(page)
    // Play and the speed under the chart, which round their last half pixel away
    const playback = page
      .locator('.interior-chart')
      .getByRole('button', { name: /^(Play|Playback speed)/ })
    await expect(playback).toHaveCount(2)
    for (const control of await playback.all()) await expect(control).toBeInViewport({ ratio: 0.9 })
    await page.getByRole('tab', { name: 'Range', exact: true }).click()
    await fitsTheScreen(page)
  })

  test('the shot groups page fits the screen', async ({ page }) => {
    await gotoHydrated(page, '/groups')
    await fitsTheScreen(page)
  })
})

test('at 400 % zoom (320 x 256) the page scrolls and the Run bar covers no focused control of the Load form (WCAG 2.4.11)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 256 })
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  await loadForm(page).evaluate((f) => f.querySelector<HTMLElement>('input, button')?.focus())
  const covered: string[] = []
  for (let i = 0; i < 150; i++) {
    const stop = await loadForm(page).evaluate((f) => {
      const e = document.activeElement as HTMLElement | null
      if (!e || !f.contains(e)) return null
      const r = e.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return hit?.closest('.workspace-bar')
        ? e.getAttribute('aria-label') || e.outerHTML.slice(0, 60)
        : ''
    })
    if (stop === null) break
    if (stop) covered.push(stop)
    await page.keyboard.press('Tab')
  }
  expect(covered).toEqual([])
})
