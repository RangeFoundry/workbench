import { expect, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { inversions, tabStops } from './tab-order.ts'
import { storeUnits } from './units.ts'
import { loadForm, openMore, openSavedLoad } from './workbench.ts'

test.beforeEach(({ page }) => storeUnits(page))

/** The layout shifts of the workbench inputs, summed by the page. */
type InputShifts = {
  inputShift: number
  addShifts: (l: PerformanceEntryList) => void
  shifts: PerformanceObserver
}

const sizes = [
  [1280, 650],
  [390, 844],
] as const

for (const [width, height] of sizes)
  test(`at ${width} x ${height} the keyboard order of the workbench inputs equals their visual order`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await gotoHydrated(page, '/workbench')
    await openSavedLoad(page)
    const stops = await tabStops(loadForm(page))
    expect(stops.length).toBeGreaterThan(20)
    expect(inversions(stops)).toEqual([])
  })

for (const [width, height] of sizes)
  test(`at ${width} x ${height} a field's reset sits between its label and its value, before it in the keyboard order`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await gotoHydrated(page, '/workbench')
    await openSavedLoad(page)
    const rows = await loadForm(page)
      .locator('.mantine-InputWrapper-root:has(.field-action)')
      .evaluateAll((roots) =>
        roots.map((root) => {
          const part = (s: string) => root.querySelector(s) as Element
          const [label, reset, value] = [part('label'), part('.field-action'), part('input')]
          return {
            field: value.getAttribute('data-field'),
            first: reset.compareDocumentPosition(value) === Node.DOCUMENT_POSITION_FOLLOWING,
            afterLabel: reset.getBoundingClientRect().left >= label.getBoundingClientRect().right,
            beforeValue: reset.getBoundingClientRect().right <= value.getBoundingClientRect().left,
          }
        }),
      )
    // the fixture load changes the powder temperature and the start pressure
    expect(rows).toEqual(
      ['propellantTemperature', 'startPressure'].map((field) => ({
        field,
        first: true,
        afterLabel: true,
        beforeValue: true,
      })),
    )
  })

// the screens of the wide layout (1440 and 1080 px tall): from 1400 px tall Cartridge, Gun and Bullet open their More
for (const [height, more] of [
  [1440, true],
  [1080, false],
] as const)
  test(`at 1920 x ${height} the inputs column shows without a scroll, ${more ? 'with More open' : 'folded'}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height })
    await gotoHydrated(page, '/workbench')
    await openSavedLoad(page)
    if (more) for (const card of ['cartridge', 'firearm', 'bullet'] as const) await openMore(page, card)
    const column = page.locator('.workspace-inputs')
    expect(await column.evaluate((c) => c.scrollHeight - c.clientHeight)).toBeLessThanOrEqual(0)
  })

for (const [width, height] of sizes)
  test(`at ${width} x ${height} typing the charge shifts none of the workbench inputs`, async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as InputShifts
      w.inputShift = 0
      // every shift, also those right after input: an edit that moves the inputs counts
      w.addShifts = (list) => {
        for (const e of list as unknown as {
          value: number
          sources: { node?: Node }[]
        }[])
          if (
            e.sources.some((s) =>
              (s.node instanceof Element ? s.node : s.node?.parentElement)?.closest('.workspace-inputs'),
            )
          )
            w.inputShift += e.value
      }
      w.shifts = new PerformanceObserver((list) => w.addShifts(list.getEntries()))
      w.shifts.observe({ type: 'layout-shift', buffered: true })
    })
    await page.setViewportSize({ width, height })
    await gotoHydrated(page, '/workbench')
    await openSavedLoad(page)
    const charge = loadForm(page).getByLabel(/^Charge mass/)
    await page.evaluate(() => {
      ;(window as unknown as { inputShift: number }).inputShift = 0
    })
    for (const text of ['60', '9']) {
      await charge.fill('')
      await charge.pressSequentially(text, { delay: 50 })
      await expect(charge).toHaveValue(new RegExp(`^${text}`))
    }
    expect(
      await page.evaluate(async () => {
        const w = window as unknown as InputShifts
        // once the frame drawn now has rendered, with the entries the observer still queues
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        w.addShifts(w.shifts.takeRecords())
        return w.inputShift
      }),
    ).toBe(0)
  })
