import { expect, type Locator, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { loadForm, openMore, openSavedLoad } from './workbench.ts'

test.beforeEach(({ page }) => storeUnits(page))

// the primer, brass and lots under the Cartridge card's More: each choice follows the cartridge it depends on, a lot (the fixture has none) its component's records
const row = [
  ['combobox', 'Primer'],
  ['button', 'Browse primers'],
  ['button', 'Add lot for the primer'],
  ['combobox', 'Brass record'],
  // the fixture load chooses no brass: it uses the generic brass case of its cartridge
  ['button', 'Browse brass'],
  ['combobox', 'Case capacity record'],
  ['button', 'Add lot for the case'],
] as const
const names = row.map(([, name]) => name)

const rowControls = (page: Page) =>
  row.map(([role, name]) => loadForm(page).getByRole(role, { name, exact: true }))

/** Pairs of `controls` whose visual order (center, then left) is the reverse of their order in the list; centers, not tops, as a field's buttons are not as high as the field. */
async function inversions(controls: Locator[]) {
  const boxes = await Promise.all(controls.map(async (c) => (await c.boundingBox()) ?? undefined))
  const middle = (b: { y: number; height: number }) => b.y + b.height / 2
  let count = 0
  boxes.forEach((a, i) => {
    for (const b of boxes.slice(i + 1)) {
      if (!a || !b) throw new Error('a control of the row has no box')
      const dy = middle(b) - middle(a)
      if (dy < -2 || (Math.abs(dy) <= 2 && b.x < a.x)) count++
    }
  })
  return count
}

for (const [width, height] of [
  [1280, 650],
  [1366, 657],
  [390, 844],
] as const)
  test(`at ${width} x ${height} the Cartridge card holds the cartridge search in its head and primer and its lot, then brass, capacity and the case lot in its last row, in keyboard, visual and reading order`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await gotoHydrated(page, '/workbench')
    await openSavedLoad(page)
    const card = loadForm(page).getByRole('region', { name: 'Cartridge', exact: true })
    const search = card.getByRole('combobox', { name: 'Search cartridges by name' })
    await expect(search).toBeVisible()
    await openMore(page, 'cartridge')
    const controls = [search, ...rowControls(page)]
    if (width > 390) for (const c of controls) await expect(c).toBeInViewport()
    expect(await inversions(controls)).toBe(0)

    // a disabled select (no capacity record) takes no keyboard stop
    const stops: Locator[] = []
    for (const c of controls) if (await c.isEnabled()) stops.push(c)
    await stops[1]?.focus()
    for (const c of stops.slice(2)) {
      await page.keyboard.press('Tab')
      await expect(c).toBeFocused()
    }

    const tree = await card.ariaSnapshot()
    const at = ['Search cartridges by name', ...names].map((name) => tree.indexOf(`"${name}"`))
    expect(at.every((i) => i >= 0)).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
  })

test("the Cartridge card's More holds each of the primer, brass and capacity selects once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 650 })
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  await openMore(page, 'cartridge')
  const more = page.locator('.more-fields[data-panel="cartridge"]')
  await expect(more.getByText('COAL, CIP maximum L6')).toBeVisible()
  for (const name of ['Primer', 'Brass record', 'Case capacity record'])
    await expect(more.getByRole('combobox', { name, exact: true })).toHaveCount(1)
})
