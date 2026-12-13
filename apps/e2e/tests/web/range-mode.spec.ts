import { expect, type Page, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { chooseSavedLoad, fixtureLoad, fixtureRifle, loadForm } from './workbench.ts'
import { autoRunOff, runSettled } from './workbench-run.ts'
import { untilControlled } from './worker.ts'

// the offline layer's worker answers the reloads of the offline test
test.use({ serviceWorkers: 'allow' })
test.beforeEach(({ page }) => storeUnits(page))

const loadId = '7a2d9c10-5b3e-4f68-9d41-0c8e2b6a1f57'
const load = {
  kind: 'load',
  id: loadId,
  name: 'Range test load',
  saved: '2026-10-20T10:00:00.000Z',
  data: {
    origin: 'user',
    charge: { value: 42.5 },
    analysis: { ladder: { stepCount: 3, step: 0.5, direction: 'around' } },
  },
}

type Stored = { kind: string; id: string; name: string; data: Record<string, unknown> }
type Records = { date?: string; strings?: { shots: unknown[] }[] }[]

const stored = (page: Page, kind: string) =>
  page.evaluate(
    async ([kind, store]) => {
      const db: IDBDatabase = await new Promise((ok, no) => {
        const r = indexedDB.open(store)
        r.onsuccess = () => ok(r.result)
        r.onerror = () => no(r.error)
      })
      const all: Stored[] = await new Promise((ok, no) => {
        const r = db.transaction('records').objectStore('records').getAll()
        r.onsuccess = () => ok(r.result)
        r.onerror = () => no(r.error)
      })
      db.close()
      return all.filter((r) => r.kind === kind)
    },
    [kind, 'rangefoundry-user-data'] as const,
  )

/** The step records of stored load `id`. */
const storedRecords = async (page: Page, id: string) =>
  ((await stored(page, 'load')).find((r) => r.id === id)?.data.ladderRecords ?? []) as Records

const shotCount = (records: Records) =>
  records.reduce((n, r) => n + (r.strings ?? []).reduce((m, s) => m + s.shots.length, 0), 0)

const steps = (page: Page) => page.getByRole('group', { name: 'Ladder step' }).getByRole('button')
const shots = (page: Page) => page.locator('.range-shots > li')

async function openRange(page: Page, id = loadId) {
  await gotoHydrated(page, `/range?load=${id}`)
  await expect(page.getByRole('group', { name: 'Number pad' })).toBeVisible()
}

/** Types a velocity into the entry field and adds it as a shot with Enter. */
async function shoot(page: Page, velocity: string) {
  const field = page.getByRole('textbox', { name: /^Velocity/ })
  await field.fill(velocity)
  await field.press('Enter')
  await expect(field).toHaveValue('')
}

/** Opens the stored fixture load in the workbench on a phone, runs it with Run and shows its Range tab. */
async function workbenchRange(page: Page) {
  await autoRunOff(page)
  await gotoHydrated(page, '/workbench')
  await chooseSavedLoad(page)
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
  await page.locator('.workspace-bar').getByRole('button', { name: 'Run simulation' }).click()
  await expect(page.locator('.workspace-bar')).toContainText(/\d+ m\/s/, { timeout: 15_000 })
  await runSettled(page)
  await page.getByRole('tab', { name: 'Range', exact: true }).click()
}

test("shots entered in Range mode offline go to the saved load's step, which the workbench's Range tab shows", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/range')
  await untilControlled(page)
  await putRecords(page, [fixtureRifle, fixtureLoad])
  await openRange(page, fixtureLoad.id)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Offline, saved on this device')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Load' })).toHaveValue(fixtureLoad.id)
  await steps(page).nth(2).click()
  await page.getByRole('button', { name: 'Cold bore', exact: true }).click()
  for (const k of ['7', '9', '0']) await page.getByRole('button', { name: k, exact: true }).click()
  await page.getByRole('button', { name: /^Add shot to / }).click()
  await shoot(page, '796,5')
  await expect(shots(page)).toHaveText(['1: 790.0 cold bore', '2: 796.5'])
  await expect.poll(async () => shotCount(await storedRecords(page, fixtureLoad.id))).toBe(2)
  // no session record: the step record of the load is the one store
  expect(await stored(page, 'session')).toEqual([])

  await page.reload()
  await expect(steps(page).nth(2)).toHaveAttribute('aria-pressed', 'true')
  await expect(shots(page)).toHaveText(['1: 790.0 cold bore', '2: 796.5'])
  await context.setOffline(false)

  await workbenchRange(page)
  const fired = steps(page).filter({ hasText: '2 shots' })
  await expect(fired).toHaveCount(1)
  await fired.click()
  await expect(shots(page)).toHaveText(['1: 790.0 cold bore', '2: 796.5'])
})

test("Range mode opens the workbench's unsaved load, and a shot entered in either shows in the other", async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/workbench')
  await putRecords(page, [fixtureRifle, fixtureLoad])
  await workbenchRange(page)
  await steps(page).nth(1).click()
  await shoot(page, '780')

  // the bottom bar's link keeps the page: the workbench's draft holds the shot
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Range mode' }).click()
  await expect(page.getByRole('group', { name: 'Number pad' })).toBeVisible()
  const choice = page.getByRole('combobox', { name: 'Load' })
  await expect(choice.locator('option:checked')).toHaveText(`${fixtureLoad.name}, unsaved`)
  await steps(page).filter({ hasText: '1 shot' }).click()
  await expect(shots(page)).toHaveText(['1: 780.0'])
  await shoot(page, '781')
  await expect(shots(page)).toHaveText(['1: 780.0', '2: 781.0'])
  // the shots are unsaved work of the workbench, as the one entered there
  expect(await storedRecords(page, fixtureLoad.id)).toEqual([])

  await page.getByRole('link', { name: 'Open the load in the workbench' }).click()
  await expect(loadForm(page).locator('.field-flag-seating')).toHaveCount(2, { timeout: 15_000 })
  await page.locator('.workspace-bar').getByRole('button', { name: 'Run simulation' }).click()
  await expect(page.locator('.workspace-bar')).toContainText(/\d+ m\/s/, { timeout: 15_000 })
  await page.getByRole('tab', { name: 'Range', exact: true }).click()
  await steps(page).filter({ hasText: '2 shots' }).click()
  await expect(shots(page)).toHaveText(['1: 780.0', '2: 781.0'])
})

test("past midnight the first shot asks for a new range day, and Range days lists each day's steps", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 9, 23, 58))
  await gotoHydrated(page, '/range')
  await putRecords(page, [load])
  await openRange(page)
  // the ladder around the charge opens on its middle step
  await expect(steps(page).nth(1)).toHaveAttribute('aria-pressed', 'true')
  await shoot(page, '850')

  await page.clock.setFixedTime(new Date(2026, 11, 10, 0, 5))
  await steps(page).nth(0).click()
  await page.getByRole('textbox', { name: /^Velocity/ }).fill('851')
  await page.getByRole('textbox', { name: /^Velocity/ }).press('Enter')
  const ask = page.getByRole('dialog', { name: 'New range day?' })
  await ask.getByRole('button', { name: 'Start a new day' }).click()
  await expect(shots(page)).toHaveText(['1: 851.0'])
  // the next shot of the new day asks nothing
  await shoot(page, '852')
  await expect(ask).toHaveCount(0)
  await expect
    .poll(async () => (await storedRecords(page, loadId)).map((r) => [r.date, shotCount([r])]))
    .toEqual([
      ['2026-12-09', 1],
      ['2026-12-10', 2],
    ])

  const days = page.getByRole('region', { name: 'Range days' })
  await expect(days.getByRole('heading', { level: 3 })).toHaveCount(2)
  const older = days.getByRole('region').nth(1)
  await older.getByRole('button', { name: /^Range test load, .*: 1 shot$/ }).click()
  await expect(steps(page).nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(shots(page)).toHaveText(['1: 850.0'])
})

test('two tabs entering shots for one saved load lose none', async ({ context, page }) => {
  await gotoHydrated(page, '/range')
  await putRecords(page, [load])
  const b = await context.newPage()
  await Promise.all([openRange(page), openRange(b)])
  await Promise.all([shoot(page, '850'), shoot(b, '851')])
  await expect.poll(async () => shotCount(await storedRecords(page, loadId))).toBe(2)
})

test('at 390 px Add shot is above the bottom bar, every control fits a thumb and the page has no axe violation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/range')
  await putRecords(page, [load])
  await openRange(page)
  const add = await page.getByRole('button', { name: /^Add shot to / }).boundingBox()
  const bar = await page.locator('.ui-bar').boundingBox()
  if (!add || !bar) throw new Error('not shown')
  expect(add.y + add.height).toBeLessThanOrEqual(bar.y)
  await shoot(page, '850')
  const small = await page
    .locator('main')
    .locator('button, a[href], input, textarea, select')
    .evaluateAll((els) =>
      els.flatMap((el) => {
        const r = el.getBoundingClientRect()
        const hidden = r.width === 0 || r.height === 0
        return !hidden && (r.width < 44 || r.height < 44)
          ? [`${el.tagName} ${el.textContent?.slice(0, 30) ?? ''} ${r.width}x${r.height}`]
          : []
      }),
    )
  expect(small).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  // a step's name shows whole
  const cut = await steps(page).evaluateAll((bs) => bs.filter((b) => b.scrollWidth > b.clientWidth).length)
  expect(cut).toBe(0)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => v.id)).toEqual([])
  }
})

test('the chosen load names its components above its steps', async ({ page }) => {
  const named = {
    ...load,
    name: '308 Win., Fixture Bullets 30 Cal 168 gr HPBT Fixture, Fixture Powder Co. FP40, a long name the select cuts',
    data: {
      ...load.data,
      charge: { value: 2.9 },
      cartridge: 'catalogue:308-win',
      bullet: 'catalogue:fixture-bullet-168',
      powder: 'catalogue:fixture-powder-fp40',
      seating: { by: 'overallLength', value: { value: 71.12 } },
      analysis: { ladder: { stepCount: 5, step: 0.05, direction: 'around' } },
    },
  }
  await gotoHydrated(page, '/range')
  await putRecords(page, [named])
  await openRange(page)
  // the select may cut the name: the lines under it name the cartridge, bullet, powder and COAL
  const summary = page.locator('[data-load-summary]')
  await expect(summary).toContainText('308 Win., Fixture Bullets 30 Cal 168 gr HPBT Fixture')
  await expect(summary).toContainText('Fixture Powder Co. FP40 2.90 g, COAL 71.12 mm')
  await expect(steps(page)).toHaveCount(5)
})

test('Range mode lists the drafts of closed workbench tabs: Save and open makes one a saved load, Delete drops one after asking', async ({
  page,
}) => {
  await gotoHydrated(page, '/range')
  const tab = (name: string, charge: number) => ({
    name,
    data: { ...load.data, cartridge: 'catalogue:308-win', charge: { value: charge } },
    file: {},
    changed: true,
  })
  await page.evaluate(
    (text) => localStorage.setItem('loadDraft.closed', text),
    JSON.stringify({ tabs: [tab('Draft A', 42.5), tab('Draft B', 43)], active: 0 }),
  )
  await page.reload()
  await expect(page.locator('[data-draft]')).toHaveCount(2)
  await page.getByRole('button', { name: 'Delete the draft Draft B' }).click()
  const ask = page.getByRole('dialog', { name: /^Delete the draft Draft B\?/ })
  await ask.getByRole('button', { name: 'Delete' }).click()
  await expect(page.locator('[data-draft]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Save and open' }).click()
  await expect(page.getByRole('combobox', { name: 'Load' }).locator('option:checked')).toHaveText('Draft A')
  await expect(page.locator('[data-draft]')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('loadDraft.closed'))).toBeNull()
  expect((await stored(page, 'load')).map((r) => [r.name, r.data])).toEqual([['Draft A', tab('Draft A', 42.5).data]])
})
