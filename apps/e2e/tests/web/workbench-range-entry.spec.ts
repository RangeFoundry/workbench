import { expect, type Page, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { cut } from './cut.ts'
import { showGerman } from './german.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { chooseSavedLoad, fixtureLoad, fixtureRifle, loadForm } from './workbench.ts'
import { autoRunOff, runSettled } from './workbench-run.ts'
import { untilControlled } from './worker.ts'

test.beforeEach(({ page }) => storeUnits(page))

/** Stores the fixture load with a 9-step ladder, opens it in the workbench and runs it with Run. */
async function openNineSteps(page: Page) {
  await autoRunOff(page)
  const { analysis } = fixtureLoad.data
  const data = {
    ...fixtureLoad.data,
    analysis: { ...analysis, ladder: { ...analysis.ladder, stepCount: 9 } },
  }
  await putRecords(page, [fixtureRifle, { ...fixtureLoad, data }])
  await page.reload()
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await chooseSavedLoad(page)
  await run(page)
}

/** Runs the load with Run once its records have arrived. */
async function run(page: Page) {
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
  await page.locator('.workspace-bar').getByRole('button', { name: 'Run simulation' }).click()
  await expect(page.locator('.workspace-bar')).toContainText(/\d+ bar, \d+ % of CIP Pmax, \d+ m\/s/, {
    timeout: 15_000,
  })
  await runSettled(page)
}

const rangeTab = (page: Page) => page.getByRole('tab', { name: 'Range', exact: true })
const steps = (page: Page) => page.getByRole('group', { name: 'Ladder step' }).getByRole('button')
const shots = (page: Page) => page.locator('.range-shots > li')

test.describe('offline', () => {
  // the offline layer's worker answers the reload
  test.use({ serviceWorkers: 'allow' })

  test('on a phone a step takes shots from the keys and the field, a cold bore mark and a sign, kept offline over a reload', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'the reload of the saved load is aborted under the worker')
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 390, height: 844 })
    await gotoHydrated(page, '/workbench')
    await untilControlled(page)
    await openNineSteps(page)
    await expect(page.getByRole('tab', { name: 'Load', exact: true })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Results', exact: true })).toBeVisible()

    await context.setOffline(true)
    await rangeTab(page).click()
    await expect(steps(page)).toHaveCount(9)
    await steps(page).nth(2).click()
    await expect(steps(page).nth(2)).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Cold bore', exact: true }).click()
    for (const k of ['7', '9', '0']) await page.getByRole('button', { name: k, exact: true }).click()
    await page.getByRole('button', { name: /^Add shot to / }).click()
    // the native field takes the decimal comma too
    await page.getByLabel('Velocity (m/s)', { exact: true }).fill('796,5')
    await page.getByLabel('Velocity (m/s)', { exact: true }).press('Enter')
    await expect(shots(page)).toHaveText(['1: 790.0 cold bore', '2: 796.5'])
    await page.getByRole('button', { name: 'Ejector mark', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Ejector mark', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(steps(page).nth(2)).toContainText('2 shots')

    await page.reload()
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
    await run(page)
    await rangeTab(page).click()
    await steps(page).nth(2).click()
    await expect(shots(page)).toHaveText(['1: 790.0 cold bore', '2: 796.5'])
    await expect(page.getByRole('button', { name: 'Ejector mark', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // the record is the one the Range record panel edits
    await page.getByRole('button', { name: 'Group, date and note' }).click()
    const panel = page.getByRole('dialog', { name: 'Range record' })
    await expect(panel.getByRole('checkbox', { name: 'Cold bore, shot 1' })).toBeChecked()
    await expect(panel.getByRole('checkbox', { name: 'Ejector mark' })).toBeChecked()
    await context.setOffline(false)
  })
})

test('the conditions of the day go to each step fired today, and a step keeps its own', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/workbench')
  await openNineSteps(page)
  await rangeTab(page).click()
  const add = async (step: number, v: string) => {
    await steps(page).nth(step).click()
    await page.getByLabel('Velocity (m/s)', { exact: true }).fill(v)
    await page.getByLabel('Velocity (m/s)', { exact: true }).press('Enter')
  }
  await add(0, '780')
  await page.getByLabel(/^Air temperature/).fill('-4')
  await add(1, '785')
  await expect(page.getByText(/takes the conditions of the day\.$/)).toBeVisible()
  await page.getByRole('button', { name: 'Own conditions for this step' }).click()
  await page
    .locator('#range-own-conditions')
    .getByLabel(/^Air temperature/)
    .fill('2')
  await expect(page.getByText(/has its own conditions: air 2/)).toBeVisible()
  // the day changes: the step that follows it changes too, the one with its own stays
  await page
    .locator('.range-day-fields')
    .getByLabel(/^Air temperature/)
    .fill('-6')
  await expect(page.getByText(/has its own conditions: air 2/)).toBeVisible()
  await steps(page).nth(0).click()
  await expect(page.getByText(/takes the conditions of the day\.$/)).toBeVisible()
})

test('the Range tab fits 320 px in German with 44 px targets, and has no axe violation in light and dark', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/workbench')
  await openNineSteps(page)
  await rangeTab(page).click()
  await page.getByLabel('Velocity (m/s)', { exact: true }).fill('790')
  await page.getByLabel('Velocity (m/s)', { exact: true }).press('Enter')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const { violations } = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => v.id)).toEqual([])
  }
  await showGerman(page)
  await page.setViewportSize({ width: 320, height: 700 })
  const small = await page
    .locator('.range-view, .workspace-tablist, .workspace-bar')
    .locator('button, input')
    .evaluateAll((els) =>
      els.flatMap((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && (r.width < 44 || r.height < 44)
          ? [`${el.textContent?.slice(0, 30)} ${r.width}x${r.height}`]
          : []
      }),
    )
  expect(small).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Eigene Bedingungen für diese Stufe' }).click()
  await expect.poll(() => cut(page)).toEqual([])
})

test('on a phone a saved load opens on the charge, and picking the last card moves no card', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const first = loadForm(page).locator('section.panel').first()
  const second = loadForm(page).locator('section.panel').nth(1)
  await gotoHydrated(page, '/workbench?cartridge=308-win&bullet=fixture-bullet-168')
  // the linked cartridge and bullet seat above the powder search: typed before them, the field moves out of view and hides its list
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
  const picker = loadForm(page).locator('[data-panel="powder"] > .panel-head input')
  await picker.fill('FP40')
  await page.getByRole('option', { name: /FP40/ }).first().click()
  await expect(loadForm(page).locator('[data-panel="powder"] > .panel-head')).toHaveAttribute('data-chosen')
  await expect(first).toHaveAttribute('data-panel', 'cartridge')
  await openNineSteps(page)
  await page.getByRole('tab', { name: 'Load', exact: true }).click()
  await expect(first).toHaveAttribute('data-block', 'charge')
  await expect(second).toHaveAttribute('data-panel', 'powder')
})
