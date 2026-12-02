import { expect, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'

// The designers' rows and bar: the Units button on every designer, a field's own unit switch, the fields filling their row, 44 px fields on a phone, and Open and Save in the bar down to 48em.

const designers = ['bullets', 'cartridges', 'powders', 'targets']

for (const d of designers)
  test(`the ${d} designer has the Units button in its bar`, async ({ page }) => {
    await storeUnits(page)
    await page.setViewportSize({ width: 1280, height: 650 })
    await gotoHydrated(page, `/${d}/designer`)
    await expect(page.locator('.page-bar').getByRole('button', { name: /^Units: / })).toBeVisible()
  })

test("a bullet's diameter switches to inches by its unit and keeps its value", async ({ page }) => {
  await storeUnits(page)
  await gotoHydrated(page, '/bullets/designer')
  const diameter = page.getByRole('textbox', { name: /Diameter \(mm\)$/ })
  await diameter.fill('7.82')
  await page.getByRole('button', { name: 'mm, switch Diameter to in' }).click()
  await expect(page.getByRole('textbox', { name: /Diameter \(in\)$/ })).toHaveValue(/^0?\.308$/)
})

test("a metric target's black area is typed in mm with its own switch", async ({ page }) => {
  await storeUnits(page, 'us')
  await gotoHydrated(page, '/targets/designer')
  await page.getByRole('button', { name: 'in, switch Black area diameter to mm' }).click()
  // a number input without negatives: a spinbutton
  const black = page.getByRole('spinbutton', { name: /Black area diameter \(mm\)$/ })
  await black.fill('59.5')
  await expect(black).toHaveValue('59.5')
})

test('Manufacturer and Name fill the value cell, a number stays narrower', async ({ page }) => {
  await storeUnits(page)
  await page.setViewportSize({ width: 1280, height: 650 })
  await gotoHydrated(page, '/bullets/designer')
  const grid = page.locator('.designer-grid').first()
  const name = await page.getByRole('textbox', { name: 'Name', exact: true }).boundingBox()
  const cell = await grid.boundingBox()
  const diameter = await page.getByRole('textbox', { name: /Diameter \(mm\)$/ }).boundingBox()
  if (!(name && cell && diameter)) throw new Error('no boxes')
  expect(name.x + name.width).toBeCloseTo(cell.x + cell.width, 0)
  expect(name.width).toBeGreaterThan(160)
  expect(diameter.width).toBeLessThanOrEqual(160)
  // the label track is the same 9rem on every row
  expect(diameter.x).toBeCloseTo(name.x, 0)
})

test('fields are 44 px high on a phone', async ({ page }) => {
  await storeUnits(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/cartridges/designer')
  const box = await page.locator('.designer .side-grid input').first().boundingBox()
  expect(box?.height).toBeGreaterThanOrEqual(44)
})

test('from 48em to 75em Open, Save and Units stay in the bar, Undo, Redo and New fold', async ({
  page,
}) => {
  await storeUnits(page)
  await page.setViewportSize({ width: 1024, height: 700 })
  await gotoHydrated(page, '/bullets/designer')
  const bar = page.locator('.page-bar')
  await expect(bar.getByRole('button', { name: 'Open' })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
  await expect(bar.getByRole('button', { name: /^Units: / })).toBeVisible()
  const undo = bar.getByRole('button', { name: 'Undo' })
  await expect(undo).toBeHidden()
  const toggle = bar.getByRole('button', { name: 'Page actions' })
  // the toggle names the folded box only: Open and Save, outside it, stay on screen (#906)
  await expect(toggle).toHaveAttribute('aria-controls', /-fold$/)
  const controlled = page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`)
  await expect(controlled).toHaveClass(/page-bar-fold/)
  await toggle.click()
  await expect(undo).toBeVisible()
  await expect(controlled.getByRole('button', { name: 'Undo' })).toBeVisible()
  await expect(controlled.getByRole('button', { name: 'Open' })).toHaveCount(0)
  await expect(bar.getByRole('button', { name: 'New bullet' })).toBeVisible()
})

test('on a phone the Page actions toggle names the whole actions box', async ({ page }) => {
  await storeUnits(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/bullets/designer')
  const toggle = page.locator('.page-bar').getByRole('button', { name: 'Page actions' })
  const controlled = page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`)
  await expect(controlled).toHaveClass(/page-bar-actions/)
  await toggle.click()
  await expect(controlled.getByRole('button', { name: 'Open' })).toBeVisible()
})

test('a cartridge design takes a name, seats a bullet before the CIP groups and shows its derived values as a table (#792)', async ({
  page,
}) => {
  await storeUnits(page)
  await page.setViewportSize({ width: 1280, height: 650 })
  await gotoHydrated(page, '/cartridges/designer?from=308-win')
  const name = page.getByRole('textbox', { name: 'Name', exact: true })
  await expect(name).toHaveAttribute('placeholder', 'CIP 308 Win.')
  await name.fill('Wildcat A')
  await expect(page.locator('.designer-drawing svg.screen-only > title')).toHaveText(
    'Outline, Wildcat A',
  )
  const seat = await page.getByRole('heading', { name: 'Seat a bullet' }).boundingBox()
  const head = await page.getByRole('heading', { name: 'Head, rim and groove' }).boundingBox()
  if (!(seat && head)) throw new Error('no boxes')
  expect(seat.y).toBeLessThan(head.y)
  const derived = page.getByRole('table', { name: 'Derived from the design' })
  await expect(derived.getByRole('rowheader', { name: 'Case volume (approximate)' })).toBeAttached()
})

test('the cartridge view switch sits in the Drawing header and the figure text renders at 11 px or more (#792)', async ({
  page,
}) => {
  await storeUnits(page)
  await page.setViewportSize({ width: 1280, height: 650 })
  await gotoHydrated(page, '/cartridges/designer?from=308-win')
  const header = page.locator('.designer-panel-head')
  await header.getByText('Chamber', { exact: true }).click()
  await expect(page.locator('.drawing-figure')).toHaveAttribute('data-view', 'chamber')
  const smallest = await page.evaluate(() => {
    const texts = Array.from(
      document.querySelectorAll<SVGTextElement>('.designer-drawing svg.screen-only text'),
    ).filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none')
    return Math.min(
      ...texts.map((e) => {
        const m = e.getScreenCTM()
        return m ? Number.parseFloat(getComputedStyle(e).fontSize) * Math.hypot(m.a, m.b) : 0
      }),
    )
  })
  expect(smallest).toBeGreaterThanOrEqual(10.9)
})

test('a changed field goes back to the record value by its own button, and the record search stays in view (#796)', async ({
  page,
}) => {
  await storeUnits(page)
  await page.setViewportSize({ width: 1280, height: 650 })
  await gotoHydrated(page, '/bullets/designer?from=fixture-bullet-168')
  // the record loads after hydration and a new bullet already shows the same diameter, so an edit before the record arrives has no record value to go back to
  await expect(page.getByText(/^Started from .*30 Cal 168 gr HPBT Fixture\.$/)).toBeVisible()
  const diameter = page.getByRole('textbox', { name: /Diameter \(mm\)$/ })
  const record = await diameter.inputValue()
  await diameter.fill('7.9')
  await diameter.blur()
  const back = page.getByRole('button', { name: /^Back to the record value\. .*Changed/ })
  await expect(back).toHaveCount(1)
  await back.click()
  await expect(diameter).toHaveValue(record)
  await expect(diameter).toBeFocused()
  await expect(back).toHaveCount(0)
  // the whole-record reset stays in the toolbar
  await expect(
    page.locator('.page-bar').getByRole('button', { name: 'Reset to record' }),
  ).toBeAttached()
  const inputs = page.locator('.workspace-inputs')
  await inputs.evaluate((e) => e.scrollTo(0, e.scrollHeight))
  const search = await page.getByRole('combobox', { name: 'Start from a record' }).boundingBox()
  const column = await inputs.boundingBox()
  if (!(search && column)) throw new Error('no boxes')
  expect(search.y).toBeGreaterThanOrEqual(column.y - 1)
  expect(search.y).toBeLessThan(column.y + 80)
})

for (const [d, from] of [
  ['bullets', 'fixture-bullet-168'],
  ['cartridges', '308-win'],
])
  test(`from 48em to 62em the ${d} designer's record search stays at the top of the window and no field tabs under it or the help line (#951)`, async ({
    page,
  }) => {
    // two walks through every field, 50 to 60 steps each on the cartridge designer
    test.slow()
    await storeUnits(page)
    await page.setViewportSize({ width: 800, height: 600 })
    await gotoHydrated(page, `/${d}/designer?from=${from}`)
    await expect(page.getByText(/^Started from /)).toBeVisible()
    const where = () =>
      page.evaluate(() => {
        const active = document.activeElement as HTMLElement
        const form = document.querySelector('.designer .prop-form') as HTMLElement
        const start = form.querySelector(':scope > .designer-start') as HTMLElement
        const help = form.querySelector(':scope > .grid-help') as HTMLElement
        return {
          inForm: form.contains(active),
          onSearch: start.contains(active),
          top: active.getBoundingClientRect().top,
          bottom: active.getBoundingClientRect().bottom,
          formTop: form.getBoundingClientRect().top,
          searchTop: start.getBoundingClientRect().top,
          searchBottom: start.getBoundingClientRect().bottom,
          helpTop: help.getBoundingClientRect().top,
        }
      })
    // the search's place in the form, read at the top of the page where it cannot be pinned yet
    const loaded = await where()
    const place = loaded.searchTop - loaded.formTop
    await page.locator('.prop-form :is(input, select, textarea):visible').last().focus()
    const search = page.getByRole('combobox', { name: 'Start from a record' })
    await expect(search).toBeInViewport()
    // up through every field: the browser scrolls each focused one into view from above
    let at = await where()
    for (let i = 0; i < 200 && at.inForm && !at.onSearch; i++) {
      // pinned flush at the top of the window, or in its place while the form's head is in view
      expect(at.searchTop).toBeLessThanOrEqual(Math.max(0, at.formTop + place) + 1)
      expect(at.top).toBeGreaterThanOrEqual(at.searchBottom - 1)
      await page.keyboard.press('Shift+Tab')
      at = await where()
    }
    expect(at.onSearch).toBe(true)
    // down through every field: the browser scrolls each focused one into view from below
    const first = page
      .locator('.prop-form > :not(.designer-start) :is(input, select, textarea):visible')
      .first()
    await first.focus()
    await expect(first).toBeFocused()
    at = await where()
    for (let i = 0; i < 200 && at.inForm; i++) {
      expect(at.bottom).toBeLessThanOrEqual(at.helpTop + 1)
      await page.keyboard.press('Tab')
      at = await where()
    }
    expect(at.inForm).toBe(false)
  })
