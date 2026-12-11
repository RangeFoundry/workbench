import { expect, type Page, test } from '@playwright/test'
import { barButton } from './bar.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords, storedContent } from './user-store.ts'
import { chooseSavedLoad, fixtureLoad, fixtureRifle, loadForm } from './workbench.ts'
import { runSettled } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

/** The stored charge of ladder step `i` of the fixture load, which steps down 0.2 gr from 2.4 g. */
const charge = (i: number) => Number((2.4 - i * 0.012959782).toPrecision(12))

const fired = {
  kind: 'charge',
  value: charge(2),
  strings: [{ shots: [{ velocity: { value: 790 }, coldBore: true }, { velocity: { value: 796 } }] }],
  pressureSigns: ['ejectorMark'],
}

/** Opens the fixture load with a ladder of `steps` and its step records, runs it and returns the grid. */
async function openLadder(page: Page, steps: number, ladderRecords?: object[]) {
  await gotoHydrated(page, '/workbench')
  const { analysis } = fixtureLoad.data
  const data = {
    ...fixtureLoad.data,
    analysis: { ...analysis, ladder: { ...analysis.ladder, stepCount: steps } },
    ...(ladderRecords && { ladderRecords }),
  }
  await putRecords(page, [fixtureRifle, { ...fixtureLoad, data }])
  await page.reload()
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await chooseSavedLoad(page)
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
  await loadForm(page)
    .getByLabel(/^Charge mass/)
    .press('Control+Enter')
  // the full ladder grid leads the Ladder tab (#209)
  const ladderTab = page.getByRole('tab', { name: 'Ladder', exact: true })
  await ladderTab.waitFor({ state: 'visible', timeout: 15_000 })
  await ladderTab.click()
  const grid = page.getByRole('grid', { name: 'Charge ladder steps' })
  await expect(grid.locator('tbody > tr')).toHaveCount(steps, { timeout: 15_000 })
  await runSettled(page)
  return grid
}

/** The step records of each stored load. */
const storedRecords = async (page: Page) =>
  ((await storedContent(page)).records as { kind: string; data: { ladderRecords?: unknown } }[])
    .filter((r) => r.kind === 'load')
    .map((r) => r.data.ladderRecords)

for (const steps of [9, 21])
  test(`a ${steps}-step ladder shows measured columns only once a step has shots`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    let grid = await openLadder(page, steps)
    await expect(grid.getByRole('columnheader', { name: 'Shots' })).toHaveCount(0)
    grid = await openLadder(page, steps, [fired])
    await expect(grid.getByRole('columnheader', { name: 'Shots' })).toBeVisible()
    const row = grid.locator('tbody > tr[data-step="3"]')
    await expect(row.locator('td.measured-start')).toHaveText('2')
    await expect(row).toContainText('793')
    await expect(row).toContainText('Ejector mark')
    await expect(grid.locator('tbody > tr[data-step="1"] td.measured-start')).toHaveText('')
  })

test('the range record of a step saves its shots, marks and signs with the load', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 900 })
  const grid = await openLadder(page, 9)
  await grid.locator('tbody > tr[data-step="3"]').click()
  await runSettled(page)
  await page.getByRole('button', { name: 'Range record, step 3' }).click()
  const panel = page.getByRole('dialog', { name: 'Range record' })
  for (const v of ['790', '796']) {
    await panel.getByLabel('Velocity (m/s)').fill(v)
    await panel.getByLabel('Velocity (m/s)').press('Enter')
  }
  await panel.getByRole('checkbox', { name: 'Cold bore, shot 1' }).check()
  await panel.getByRole('checkbox', { name: 'Ejector mark' }).check()
  await panel.getByRole('button', { name: 'Close the range record' }).click()
  await expect(grid.getByRole('columnheader', { name: 'Shots' })).toBeVisible()
  await (await barButton(page, 'Save')).click()
  await expect(page.locator('.file-state[data-dirty]')).toHaveCount(0)
  await expect.poll(() => storedRecords(page)).toEqual([[fired]])
})

test('Link to load puts a string of Session summary into a step of a saved load', async ({ page }) => {
  await gotoHydrated(page, '/session')
  await putRecords(page, [fixtureRifle, fixtureLoad])
  await page.getByLabel('Chronograph file').setInputFiles({
    name: 'session.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(['string,velocity,velocityUnit,coldBore,excluded', 'A,780,m/s,yes,', 'A,786,m/s,,'].join('\n')),
  })
  await page.getByRole('button', { name: 'Link to load' }).click()
  const dialog = page.getByRole('dialog', { name: /^Link .* to a load$/ })
  await dialog.getByLabel('Load').selectOption({ label: fixtureLoad.name })
  await dialog.getByLabel('Ladder step').selectOption({ index: 1 })
  await dialog.getByRole('button', { name: 'Link', exact: true }).click()
  await expect(dialog.getByText(/is linked to Club load 308/)).toBeVisible()
  await expect
    .poll(() => storedRecords(page))
    .toEqual([
      [
        {
          kind: 'charge',
          value: charge(1),
          strings: [
            {
              shots: [
                { velocity: { value: 780, raw: '780 m/s' }, coldBore: true },
                { velocity: { value: 786, raw: '786 m/s' } },
              ],
            },
          ],
        },
      ],
    ])
})
