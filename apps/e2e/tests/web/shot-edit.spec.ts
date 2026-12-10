import { expect, type Locator, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'

const shots = (page: Page) => page.locator('.target-canvas [data-shot]')
type Mode = 'Add' | 'Move' | 'Delete'
const mode = (page: Page, name: Mode) => page.getByRole('radio', { name, exact: true })
/** The visible segment of a mode: the radio itself is hidden. */
const segment = (page: Page, name: Mode) =>
  page.locator('.mantine-SegmentedControl-label').filter({ hasText: new RegExp(`^${name}$`) })

async function middle(target: Locator) {
  const b = await target.boundingBox()
  if (!b) throw new Error('not shown')
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

/** Opens the drawn sheet of a first visit once the store is read; the middle of its canvas, px. */
async function openSheet(page: Page) {
  await gotoHydrated(page, '/groups')
  await expect(mode(page, 'Add')).toBeEnabled()
  return middle(page.locator('.target-canvas svg'))
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.mouse.up()
}

const offsets = [
  [-60, -40],
  [60, -40],
  [-60, 40],
  [60, 40],
] as const

test.describe('at 390 px, by touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('adds, moves and deletes shots, several in a box, and undoes; each control is at least 44 px', async ({
    page,
  }) => {
    const c = await openSheet(page)
    for (const name of ['Add', 'Move', 'Delete'] as const) {
      expect((await segment(page, name).boundingBox())?.height).toBeGreaterThanOrEqual(44)
    }
    await segment(page, 'Add').tap()
    await expect(mode(page, 'Add')).toBeChecked()
    for (const [dx, dy] of offsets) await page.touchscreen.tap(c.x + dx, c.y + dy)
    await expect(shots(page)).toHaveCount(4)

    await segment(page, 'Move').tap()
    const first = shots(page).first()
    const cx = await first.getAttribute('cx')
    await drag(page, await middle(first), { x: c.x - 20, y: c.y - 20 })
    await expect(first).not.toHaveAttribute('cx', cx ?? '')
    await expect(shots(page)).toHaveCount(4)

    await segment(page, 'Delete').tap()
    const p = await middle(shots(page).nth(1))
    await page.touchscreen.tap(p.x, p.y)
    await expect(shots(page)).toHaveCount(3)
    // the lower two shots in one box
    await drag(page, { x: c.x - 90, y: c.y + 15 }, { x: c.x + 90, y: c.y + 70 })
    await expect(shots(page)).toHaveCount(1)

    const undo = page.getByRole('button', { name: /^Undo/ })
    expect((await undo.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await undo.tap()
    await expect(shots(page)).toHaveCount(3)
  })
})

test.describe('at 1280 px, by mouse and keys', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('A, M and D switch the mode; Shift and a click select, Delete removes, Ctrl+Z undoes; Clear all asks once', async ({
    page,
  }) => {
    const c = await openSheet(page)
    await page.locator('.target-canvas svg').focus()
    await page.keyboard.press('a')
    await expect(mode(page, 'Add')).toBeChecked()
    for (const [dx, dy] of offsets) await page.mouse.click(c.x + dx, c.y + dy)
    await expect(shots(page)).toHaveCount(4)
    await expect(page.getByRole('button', { name: 'Shots (4)' })).toBeVisible()

    await page.keyboard.press('m')
    await expect(mode(page, 'Move')).toBeChecked()
    const first = shots(page).first()
    const cx = await first.getAttribute('cx')
    await drag(page, await middle(first), { x: c.x - 20, y: c.y - 20 })
    await expect(first).not.toHaveAttribute('cx', cx ?? '')

    // a row of the shot list selects its shot on the sheet
    await page.getByRole('spinbutton', { name: 'Shot 3 x' }).focus()
    await expect(shots(page).nth(2)).toHaveAttribute('data-selected')

    await shots(page).nth(0).click()
    await shots(page)
      .nth(3)
      .click({ modifiers: ['Shift'] })
    await expect(shots(page).nth(0)).toHaveAttribute('data-selected')
    await expect(shots(page).nth(3)).toHaveAttribute('data-selected')
    await page.keyboard.press('Delete')
    await expect(shots(page)).toHaveCount(2)
    await expect(page.getByRole('button', { name: 'Shots (2)' })).toBeVisible()

    await page.keyboard.press('d')
    await expect(mode(page, 'Delete')).toBeChecked()
    await shots(page).first().click()
    await expect(shots(page)).toHaveCount(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect(shots(page)).toHaveCount(2)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(shots(page)).toHaveCount(4)

    await page.getByRole('button', { name: 'Clear all' }).click()
    const ask = page.getByRole('dialog', { name: 'Delete all 4 shots of Group 1?' })
    await ask.getByRole('button', { name: 'Clear all' }).click()
    await expect(shots(page)).toHaveCount(0)
  })
})
