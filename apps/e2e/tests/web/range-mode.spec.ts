import { expect, type Page, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { barButton } from './bar.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { formValues, openResultTab, openSavedLoad } from './workbench.ts'
import { runLine } from './workbench-run.ts'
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

type Stored = {
  kind: string
  id: string
  name: string
  data: { sessions?: string[]; snapshots?: { session: string }[]; strings: Strings[] }
}
type Strings = {
  load?: string
  note?: string
  shots: { velocity: { value: number }; excluded?: string }[]
}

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

/** Opens the fixture load, stored in this browser, in the workbench and gives its record and form values. */
async function openStoredFixtureLoad(page: Page) {
  // the later Save of the tests that follow writes to this file
  await page.addInitScript(() => {
    ;(window as unknown as Record<string, unknown>).showSaveFilePicker = async () =>
      (await navigator.storage.getDirectory()).getFileHandle('export.json', { create: true })
  })
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  await runLine(page)
  const [record] = await stored(page, 'load')
  if (!record) throw new Error('the fixture load is not stored')
  return { ...record, values: await formValues(page) }
}

/** Opens the saved load in the workbench and runs it. */
async function openSaved(page: Page, { name, values }: { name: string; values: string[][] }) {
  await gotoHydrated(page, '/workbench')
  await (await barButton(page, 'Open')).click()
  await page.getByRole('menuitem', { name: /^Saved loads/ }).click()
  await page
    .getByRole('dialog', { name: 'Saved loads' })
    .getByRole('button', { name, exact: true })
    .click()
  await expect(page.locator('.file-state')).toContainText('Saved')
  // the name shows before the records fill the fields: a run started earlier finds them empty
  await expect.poll(() => formValues(page)).toEqual(values)
  await runLine(page)
}

async function openRange(page: Page, id = loadId) {
  await gotoHydrated(page, `/range?load=${id}`)
  await expect(page.getByRole('group', { name: 'Number pad' })).toBeVisible()
}

/** Types a velocity into the entry field and adds it as a shot with Enter. */
async function shoot(page: Page, velocity: number) {
  const field = page.getByLabel(/^Velocity/)
  await field.fill(String(velocity))
  await field.press('Enter')
  await expect(field).toHaveValue('')
}

test('a 10-shot string entered offline survives reloads and is on the Measurements tab online', async ({
  page,
  context,
}) => {
  const saved = await openStoredFixtureLoad(page)
  await openRange(page, saved.id)
  // the worker is active and controls the page, so the reloads below are answered from its caches
  await untilControlled(page)
  await expect(page.getByText('Online', { exact: true })).toBeVisible()

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Offline, saved on this device')).toBeVisible()
  await expect(page.getByLabel('Saved load')).toHaveValue(saved.id)
  await page.getByRole('group', { name: 'Ladder step' }).getByRole('button').first().click()
  // typed before the first shot: kept over a reload and stored with that shot
  const note = page.getByRole('textbox', { name: 'Note', exact: true })
  await note.fill('before the first shot')
  await page.reload()
  await expect(note).toHaveValue('before the first shot')

  const speeds = [854, 861, 858, 849, 863, 857, 852, 860, 855, 859]
  for (const v of speeds.slice(0, 2)) await shoot(page, v)
  // the pad: 8 5 8
  for (const k of ['8', '5', '8']) await page.getByRole('button', { name: k, exact: true }).click()
  await page.getByRole('button', { name: 'Add shot' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Shot 3 saved' })).toBeVisible()
  for (const v of speeds.slice(3)) await shoot(page, v)
  const shots = page.getByRole('region', { name: 'Shots of this step' }).getByRole('listitem')
  await expect(shots).toHaveCount(10)

  // excluding a shot removes it from the statistics and keeps it in the data
  await page.getByRole('button', { name: 'Exclude shot 5' }).click()
  await expect(page.getByRole('button', { name: 'Exclude shot 5' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByText('Shots counted').locator('xpath=following-sibling::dd')).toHaveText(
    '9',
  )

  // a temperature can be below 0: the iOS decimal keypad has no minus key
  await expect(page.getByLabel(/^Air temperature/)).not.toHaveAttribute('inputmode', 'decimal')
  await expect(page.getByLabel(/^Air pressure/)).toHaveAttribute('inputmode', 'decimal')

  // conditions and a note are kept with the string
  await page.getByLabel(/^Air temperature/).fill('11.5')
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('light rain')
  // the write to the browser store runs after the input event: a reload before it commits drops it
  await expect
    .poll(async () => (await stored(page, 'session'))[0]?.data.strings[0]?.note)
    .toBe('light rain')

  await page.reload()
  await expect(shots).toHaveCount(10)
  await expect(page.getByRole('button', { name: 'Exclude shot 5' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByLabel(/^Air temperature/)).toHaveValue('11.5')
  await expect(page.getByRole('textbox', { name: 'Note', exact: true })).toHaveValue('light rain')

  await context.setOffline(false)
  // a worker update drops its caches and the old worker: the entries are in the browser store
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
    for (const k of await caches.keys()) await caches.delete(k)
  })
  await page.reload()
  await expect(shots).toHaveCount(10)
  const [session] = await stored(page, 'session')
  expect(session?.data.strings).toHaveLength(1)
  expect(session?.data.strings[0]?.load).toBe(`user:${saved.id}`)
  expect(session?.data.strings[0]?.shots).toHaveLength(10)
  expect(session?.data.strings[0]?.shots[4]?.excluded).toBeTruthy()
  // the saved load names the session
  const [after] = await stored(page, 'load')
  expect(after?.data.sessions).toEqual([`user:${session?.id}`])

  // at home: the load opens in the workbench and its Measurements tab lists the session
  await openSaved(page, saved)
  await openResultTab(page, 'Measurements')
  await expect(page.locator('legend.series-name')).toContainText('range')
  await expect(page.getByLabel(/^String 1: /)).toBeAttached()
  await expect(page.getByText('light rain')).toBeVisible()
})

test('two tabs entering shots for one load lose none, and a Save of the load in a tab opened earlier keeps the session', async ({
  context,
  page,
}) => {
  // the workbench has the load open, then the range page adds a session to it
  const saved = await openStoredFixtureLoad(page)
  const a = await context.newPage()
  const b = await context.newPage()
  await Promise.all([openRange(a, saved.id), openRange(b, saved.id)])
  await Promise.all([shoot(a, 850), shoot(b, 851)])
  await expect
    .poll(async () => (await stored(page, 'session'))[0]?.data.strings[0]?.shots.length)
    .toBe(2)
  expect(await stored(page, 'session')).toHaveLength(1)
  // the page opened first does not know the session: a change there and Save keep it
  await openResultTab(page, 'Notes')
  await page
    .getByRole('group', { name: 'Lots' })
    .getByLabel('Powder lot', { exact: true })
    .fill('LOT-1')
  await (await barButton(page, 'Save')).click()
  // the load changed in another tab: the workbench asks, and keeps the session when overwritten
  const ask = page.getByRole('dialog', { name: 'Overwrite the newer copy?' })
  await ask.getByRole('button', { name: 'Overwrite' }).click()
  await expect(page.locator('.file-state[data-dirty]')).toHaveCount(0)
  const [session] = await stored(page, 'session')
  const [after] = await stored(page, 'load')
  expect(after?.data.snapshots?.[0]?.session).toBe(`user:${session?.id}`)
  expect(after?.data.sessions).toEqual([`user:${session?.id}`])
})

test('every control fits a thumb at 390 px and the page has no axe violation with a load open', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/range')
  await putRecords(page, [load])
  await openRange(page)
  await shoot(page, 850)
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
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => v.id)).toEqual([])
  }
})

test('the chosen load names its components, the statistics follow Add shot, and the ladder steps share one width', async ({
  page,
}) => {
  const named = {
    ...load,
    id: '2c4e6a80-1b3d-4f5a-9c7e-8d0f2a4b6c1e',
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
  for (const [width, height] of [
    [1280, 650],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    // a load of its own per width, so each starts without shots
    const id = width === 1280 ? named.id : '5d7f9b21-3e4a-4c6b-8d0e-1f2a3b4c5d6e'
    await gotoHydrated(page, '/range')
    await putRecords(page, [{ ...named, id }])
    await openRange(page, id)
    // the select may cut the name: the lines under it name the cartridge, bullet, powder and COAL
    const summary = page.locator('[data-load-summary]')
    await expect(summary).toContainText('308 Win., Fixture Bullets 30 Cal 168 gr HPBT Fixture')
    await expect(summary).toContainText('Fixture Powder Co. FP40 2.90 g, COAL 71.12 mm')
    // five steps: cells of one width
    const widths = await page
      .getByRole('group', { name: 'Ladder step' })
      .getByRole('button')
      .evaluateAll((b) => b.map((e) => Math.round(e.getBoundingClientRect().width)))
    expect(widths).toHaveLength(5)
    expect(new Set(widths).size, widths.join(' ')).toBe(1)
    // the statistics sit above the number pad and its Add shot, and above the shot list, whatever the number of shots
    for (const v of [850, 852, 849, 851, 853, 848]) await shoot(page, v)
    const add = await page.getByRole('button', { name: 'Add shot' }).boundingBox()
    const stats = page.getByRole('region', { name: /^Statistics, / })
    await expect(stats).toContainText('Shots counted6')
    const box = await stats.boundingBox()
    const list = await page.getByRole('region', { name: 'Shots of this step' }).boundingBox()
    if (!add || !box || !list) throw new Error('not shown')
    expect(box.y + box.height).toBeLessThanOrEqual(add.y)
    expect(box.y).toBeLessThan(list.y)
  }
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
  await expect(
    page.getByRole('combobox', { name: 'Saved load' }).locator('option:checked'),
  ).toHaveText('Draft A')
  await expect(page.locator('[data-draft]')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('loadDraft.closed'))).toBeNull()
  expect((await stored(page, 'load')).map((r) => [r.name, r.data])).toEqual([
    ['Draft A', tab('Draft A', 42.5).data],
  ])
})
