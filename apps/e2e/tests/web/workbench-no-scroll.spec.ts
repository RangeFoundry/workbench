import { expect, type Page, test } from '@playwright/test'
import { cut } from './cut.ts'
import { showGerman } from './german.ts'
import { storeUnits } from './units.ts'
import { loadForm, openMore, openSavedLoad } from './workbench.ts'
import { runSavedLoad } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

// from 1280 x 650 the page does not scroll and nothing is cut, with every panel in its default state; the inspector and the ladder grid scroll down in place

/** Every scroll container of the page that has more content than room, and the page itself. */
const overflowing = (page: Page) =>
  page.evaluate(() => {
    const scrolls = (s: CSSStyleDeclaration) => [s.overflowX, s.overflowY].some((o) => o === 'auto' || o === 'scroll')
    const pageSize = (): string[] => {
      const root = document.scrollingElement as HTMLElement
      if (root.scrollHeight > innerHeight || root.scrollWidth > innerWidth)
        return [`page ${root.scrollHeight - innerHeight} x ${root.scrollWidth - innerWidth}`]
      return []
    }
    const watched = (e: HTMLElement) =>
      scrolls(getComputedStyle(e)) ||
      e.matches('.workspace-inputs, .ladder-cells, .ladder-grid-scroll, .workspace-results')
    const directions = (h: number, w: number) => `${h > 1 ? 'v' : ''}${w > 1 ? 'h' : ''}`
    const element = (e: HTMLElement): string[] => {
      if (!watched(e)) return []
      const [h, w] = [e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth]
      // the ladder steps are one row that scrolls sideways, never down; the grid's rows scroll down
      const wide = w > 1 && !e.matches('.ladder-cells')
      const tall = h > 1 && !e.matches('.ladder-grid-scroll')
      if (tall || wide) return [`${e.tagName}.${e.className} ${directions(h, w)}`]
      return []
    }
    return [...pageSize(), ...[...document.querySelectorAll<HTMLElement>('main *')].flatMap(element)]
  })

/** What scrolls besides the inspector, which scrolls down in place. */
const besidesInspector = async (page: Page) => (await overflowing(page)).filter((e) => !/ workspace-inputs v$/.test(e))

/** Runs the fixture load with a `steps`-step ladder of `kind`; its top steps carry the widest flags. */
async function runLadder(page: Page, kind: 'Charge' | 'Seating', steps: number) {
  const form = loadForm(page)
  await openMore(page, 'powder')
  await form.getByLabel(/^Ladder steps/).fill(String(steps))
  await form.getByRole('radio', { name: kind, exact: true }).check()
  await form.getByLabel(/^Step size/).fill(kind === 'Charge' ? '0.15' : '0.5')
  await form.getByRole('radio', { name: kind === 'Charge' ? 'Up' : 'Down', exact: true }).check()
  await form.getByLabel(/^Step size/).press('Control+Enter')
  // the step strip holds one chip per step on Results; the full grid leads the Ladder tab (#209)
  await expect(page.locator('.ladder-cells .ladder-cell')).toHaveCount(steps, { timeout: 15_000 })
  // the rule holds with every card in its default state
  await form.locator('section[data-panel="powder"] .more-toggle').click()
}

const states = [
  ['the fixture load run', undefined],
  ['a 5-step charge ladder', ['Charge', 5]],
  ['a 21-step charge ladder', ['Charge', 21]],
  ['a 5-step seating ladder', ['Seating', 5]],
] as const

// the lowest window of each layout with every state, a 768 px laptop's window, the others with the fixture load
for (const [width, height, shown] of [
  [1280, 650, states],
  [1366, 657, [states[0], states[2]]],
  [1536, 730, states],
  [1280, 800, states.slice(0, 1)],
  [1920, 1080, states.slice(0, 1)],
] as const)
  for (const [state, ladder] of shown)
    test(`at ${width} x ${height} the workbench with ${state} scrolls and cuts nothing`, async ({ page }) => {
      test.setTimeout(60_000)
      await page.setViewportSize({ width, height })
      await runSavedLoad(page)
      if (ladder) await runLadder(page, ladder[0], ladder[1])
      // the sampled band and its note follow the result
      await expect(page.locator('.result-notes-list li', { hasText: /(Velocity|Sampled)/ })).toBeAttached({
        timeout: 10_000,
      })
      await expect.poll(() => besidesInspector(page)).toEqual([])
      expect(await cut(page)).toEqual([])
    })

// the run is made in English, then the language changes: the same results in German words
for (const [state, ladder] of [states[0], states[1]])
  test(`at 1280 x 650 the workbench in German with ${state} scrolls and cuts nothing`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width: 1280, height: 650 })
    await runSavedLoad(page)
    if (ladder) await runLadder(page, ladder[0], ladder[1])
    await showGerman(page)
    await expect(page.locator('.readouts dt', { hasText: 'Ladedichte' }).first()).toBeVisible()
    await expect(page.locator('.result-notes-list li', { hasText: /(Geschwindigkeit|Stichprobe)/ })).toBeAttached({
      timeout: 10_000,
    })
    await expect.poll(() => besidesInspector(page)).toEqual([])
    expect(await cut(page)).toEqual([])
  })

test('at 1100 x 800 only the inputs column of the workbench scrolls, not the page', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1100, height: 800 })
  await runSavedLoad(page)
  // the chart and its key load after the result and take the column's last free height
  await expect(page.getByRole('button', { name: 'Chart data' })).toBeVisible()
  await expect.poll(() => overflowing(page)).toEqual([expect.stringMatching(/ workspace-inputs v$/)])
  expect(await cut(page)).toEqual([])
})

/** Runs the fixture load and opens the result tab Trajectory. */
async function openTrajectory(page: Page) {
  await runSavedLoad(page)
  await page.getByRole('tab', { name: 'Trajectory', exact: true }).click()
  await expect(page.getByRole('table', { name: /^Trajectory: / })).toBeVisible()
}

// the Trajectory tab is one view: only the results column may scroll, and only vertically
for (const [width, height, scrolls] of [
  [1920, 1080, []],
  [1536, 730, ['SECTION.workspace-scroll v']],
  [1366, 650, ['SECTION.workspace-scroll v']],
] as const)
  test(`at ${width} x ${height} the Trajectory tab shows inputs, holds, chart and table in one view`, async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height })
    await openTrajectory(page)
    await expect(page.getByRole('tablist', { name: 'Trajectory views' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Print range card' })).toBeVisible()
    await expect(page.getByLabel(/^Range step/)).toBeVisible()
    await expect(page.getByRole('img', { name: /^Height above the line of sight/ })).toBeAttached()
    await expect.poll(() => besidesInspector(page)).toEqual(scrolls)
  })

test('the Trajectory tab keeps its inputs when another tab is opened and it is opened again', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1366, height: 650 })
  await openTrajectory(page)
  const step = page.getByLabel(/^Range step/)
  await step.fill('50')
  await page.getByRole('tab', { name: 'Results', exact: true }).click()
  await page.getByRole('tab', { name: 'Trajectory', exact: true }).click()
  await expect(step).toHaveValue('50')
})

test('the Gun card keeps its weight error, firearm query and focus when the window height crosses 50em', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await runSavedLoad(page)
  await openMore(page, 'firearm')
  const weight = page.getByLabel(/^Gun weight/)
  await weight.fill('0')
  await weight.blur()
  await expect(weight).toHaveAttribute('aria-invalid', 'true')
  const firearm = page.getByRole('combobox', { name: 'Firearm from your library' })
  await firearm.fill('rifle')
  await firearm.focus()
  for (const height of [650, 800]) {
    await page.setViewportSize({ width: 1280, height })
    await expect(page.locator('.panels')).toBeVisible()
    await expect(weight).toHaveAttribute('aria-invalid', 'true')
    await expect(firearm).toHaveValue('rifle')
    await expect(firearm).toBeFocused()
  }
})

// a run the compute refuses (a charge that does not fit the chamber) leaves its message in the results area, which keeps the no-scroll rule
for (const [width, height] of [
  [1280, 650],
  [1920, 1080],
] as const)
  test(`at ${width} x ${height} the workbench with a refused run scrolls and cuts nothing`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width, height })
    await page.goto('./workbench')
    await openSavedLoad(page)
    const charge = loadForm(page).getByLabel(/^Charge mass/)
    await charge.fill('20')
    await charge.press('Control+Enter')
    await expect(page.getByText('The simulation did not run.')).toBeVisible()
    await expect.poll(() => besidesInspector(page)).toEqual([])
    expect(await cut(page)).toEqual([])
  })
