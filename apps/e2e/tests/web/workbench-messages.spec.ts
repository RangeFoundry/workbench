import { expect, type Locator, type Page, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { storeUnits } from './units.ts'
import { loadForm, openMore, openSavedLoad } from './workbench.ts'
import { runSavedLoad } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

/** The document-relative box of an element, rounded to a tenth of a pixel. */
const box = async (e: Locator) => {
  const b = await e.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { top: r.top + window.scrollY, left: r.left + window.scrollX, width: r.width, height: r.height }
  })
  return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v * 10) / 10]))
}

/** Runs a 5-step charge ladder, opens the Ladder table tab and gives the ladder target section. */
async function ladderTarget(page: Page) {
  await runSavedLoad(page)
  const form = loadForm(page)
  await openMore(page, 'powder')
  await form.getByLabel(/^Ladder steps/).fill('5')
  await form.getByLabel(/^Step size/).fill('0.15')
  await form.getByLabel(/^Step size/).press('Control+Enter')
  await expect(page.getByRole('group', { name: 'Charge ladder' }).getByRole('radio')).toHaveCount(5, {
    timeout: 15_000,
  })
  await page.getByRole('tab', { name: 'Ladder & Chrono', exact: true }).click()
  const section = page.getByRole('region', { name: 'Ladder target', exact: true })
  await expect(section).toBeVisible()
  return section
}

const slotOf = (section: Locator) => section.getByRole('group', { name: 'Ladder target messages' })

/** The boxes of what the message slot must not move (the fields, the print button, the slot and what follows), read in one go from the section's top, as filling a field may scroll the tab's panel and the lot rows above load later; what follows counts by where it starts, as its height follows those rows. */
const positions = (section: Locator) =>
  section.evaluate((el) => {
    const round = (n: number) => Math.round(n * 10) / 10
    const top = el.getBoundingClientRect().top
    const of = (e: Element | null, whole: boolean) => {
      const r = (e as Element).getBoundingClientRect()
      return {
        top: round(r.top - top),
        left: round(r.left),
        ...(whole ? { width: round(r.width), height: round(r.height) } : {}),
      }
    }
    return {
      fields: of(el.querySelector('.ladder-target-fields'), true),
      print: of(el.querySelector('.ladder-target-fields button'), true),
      slot: of(el.querySelector('.message-slot'), true),
      next: of(el.nextElementSibling, false),
    }
  })

test('the ladder target messages move nothing: none, a warning and an error keep the controls in place', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const section = await ladderTarget(page)
  const slot = slotOf(section)
  const before = await positions(section)
  await expect(slot.locator('.message')).toHaveCount(0)

  // a mark too big for a sheet: a warning with its word, in the slot
  const distance = section.getByLabel(/^Shooting distance/)
  const original = await distance.inputValue()
  await distance.fill('20000')
  await expect(slot.locator('.message')).toContainText('Warning: A mark of')
  expect(await positions(section)).toEqual(before)

  // an invalid field: an error, announced at once, the field marked invalid
  await distance.fill('')
  await expect(slot.locator('.message[data-severity="error"]')).toContainText(/^Error: .*Shooting distance/)
  await expect(distance).toHaveAttribute('aria-invalid', 'true')
  // the error stays the field's description for screen readers, though it is drawn in the slot
  await expect(distance).toHaveAccessibleDescription(/Enter a number/)
  expect(await positions(section)).toEqual(before)

  // typing a key at a time, through valid, too big and empty values
  for (const typed of ['2', '20', '200', '2000', '20000', '2000', '200', '20', '2', '', original]) {
    await distance.fill(typed)
    expect(await positions(section)).toEqual(before)
  }
  await expect(slot.locator('.message')).toHaveCount(0)
})

test('the slot keeps its size with 1 message and grows with 3 and 10: none hides in a box that scrolls, and the controls stay in place', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const section = await ladderTarget(page)
  const slot = slotOf(section)
  const before = await positions(section)
  await section.getByLabel(/^Shooting distance/).fill('20000')
  await expect(slot.locator('.message')).toHaveCount(1)
  for (const count of [1, 3, 10]) {
    // more messages than the ladder can raise, cloned from the one shown
    await slot.evaluate((el, n) => {
      const [first, ...rest] = el.querySelectorAll('.message')
      for (const e of rest) e.remove()
      for (let k = 1; k < n; k++) {
        const copy = (first as HTMLElement).cloneNode(true) as HTMLElement
        copy.querySelector('.mantine-Alert-message')?.append(` (${k + 1})`)
        el.append(copy)
      }
      el.scrollTop = 0
    }, count)
    await expect(slot.locator('.message')).toHaveCount(count)
    const now = await positions(section)
    // one message has its room reserved; more push what follows down, never the controls
    if (count === 1) expect(now).toEqual(before)
    expect([now.fields, now.print]).toEqual([before.fields, before.print])
    // the slot is no scroll box and no tab stop: every message is inside its box
    await expect(slot).not.toHaveAttribute('tabindex')
    expect(
      await slot.evaluate((el) => {
        const last = (el.lastElementChild as Element).getBoundingClientRect()
        return [
          getComputedStyle(el).overflowY,
          el.scrollHeight <= el.clientHeight + 1,
          last.bottom <= el.getBoundingClientRect().bottom + 1,
        ]
      }),
    ).toEqual(['visible', true, true])
  }
})

test('each severity paints its own fill and text, axe clean in light and dark', async ({ page }) => {
  test.setTimeout(60_000)
  const section = await ladderTarget(page)
  const slot = slotOf(section)
  await section.getByLabel(/^Shooting distance/).fill('20000')
  await expect(slot.locator('.message')).toHaveCount(1)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    for (const [severity, token] of [
      ['info', 'info'],
      ['warning', 'warn'],
      ['error', 'error'],
    ] as const) {
      // the one message shown takes each severity in turn (info is not raised anywhere yet)
      const painted = await slot.locator('.message').evaluate(
        (el, [severity, token]) => {
          el.setAttribute('data-severity', severity as string)
          const colour = (variable: string) => {
            const probe = document.createElement('i')
            probe.style.color = `var(${variable})`
            el.append(probe)
            const value = getComputedStyle(probe).color
            probe.remove()
            return value
          }
          const text = el.querySelector('.mantine-Alert-message') as Element
          return {
            fill: [getComputedStyle(el).backgroundColor, colour(`--${token}-fill`)],
            text: [getComputedStyle(text).color, colour(`--${token}-text`)],
          }
        },
        [severity, token],
      )
      expect(painted.fill[0], `${severity} fill in ${colorScheme}`).toBe(painted.fill[1])
      expect(painted.text[0], `${severity} text in ${colorScheme}`).toBe(painted.text[1])
      const axe = await new AxeBuilder({ page }).include('.ladder-target-controls').analyze()
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
    }
    // the error from an invalid field
    await section.getByLabel(/^Shooting distance/).fill('')
    await expect(slot.locator('.message')).toContainText(/Enter a number/)
    const axe = await new AxeBuilder({ page }).include('.ladder-target-controls').analyze()
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
    await section.getByLabel(/^Shooting distance/).fill('20000')
  }
})

test('the notice line and the notes keep their box through a result with warnings, an error and no warnings', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.goto('./workbench')
  await openSavedLoad(page)
  const line = page.locator('.run-line')
  const charge = loadForm(page).getByLabel(/^Charge mass/)
  const seen = async () => ({
    line: await box(line),
    // what follows the line starts where it did
    below: (await box(line.locator('xpath=following-sibling::*[1]'))).top,
  })
  const idle = await seen()
  // 2.4 g: a result without warnings; 2.8 g: a result over its limit with a warning; 60 g: the model refuses the load, an error in the line and in the results
  for (const [grams, outcome] of [
    ['2.4', /^Simulation done\. Step 1, 2\.40 g/],
    ['2.8', /^Simulation done\. Step 1, 2\.80 g/],
    ['60', /^The model refused the load\./],
    ['2.4', /^Simulation done\. Step 1, 2\.40 g/],
  ] as const) {
    await charge.fill(grams)
    await charge.press('Control+Enter')
    await expect(line.locator('.status, .status + *').getByText(outcome).first()).toBeAttached({
      timeout: 15_000,
    })
    // the error says in words what is wrong, not the model's reason code alone
    if (grams === '60')
      await expect(page.locator('.results-error')).toContainText('The charge does not fit the chamber')
    const warnings = page.locator('.result-notes-list li[data-kind="warning"]')
    await expect(warnings).toHaveCount(grams === '2.8' ? 1 : 0)
    await expect.poll(seen).toEqual(idle)
  }
})

test('a ladder step size error in the Charge block moves no card and adds no scroll', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 650 })
  await page.goto('./workbench')
  await openSavedLoad(page)
  const form = loadForm(page)
  await openMore(page, 'powder')
  await form.getByLabel(/^Ladder steps/).fill('5')
  const step = form.getByLabel(/^Step size/)
  // tops in the column's own coordinates: focusing a lower field may scroll the page or column
  const panels = () =>
    page.locator('.workbench .panel').evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect()
        const column = e.closest('.workspace-inputs')
        const base = column ? column.getBoundingClientRect().top - column.scrollTop : -window.scrollY
        return [Math.round(r.top - base), Math.round(r.height)]
      }),
    )
  // the open More makes the column longer than the window
  const scroll = () => page.locator('.workspace-inputs').evaluate((e) => e.scrollHeight - e.clientHeight)
  const before = await panels()
  const scrollBefore = await scroll()
  await step.fill('')
  await step.press('Control+Enter')
  await expect(form.getByText('Enter a number for Step size.')).toBeVisible()
  expect(await panels()).toEqual(before)
  expect(await scroll()).toBe(scrollBefore)
})
