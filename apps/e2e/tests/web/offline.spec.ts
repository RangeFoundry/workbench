import { expect, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { openSavedLoad } from './workbench.ts'
import { runLine } from './workbench-run.ts'
import { untilControlled } from './worker.ts'

// the offline layer's worker answers the visits after going offline
test.use({ serviceWorkers: 'allow' })

test('after a visit the home page, a list, a record opened before and the load workbench open offline', async ({
  page,
  context,
  browserName,
}) => {
  await gotoHydrated(page, '/')
  await untilControlled(page)
  const h1 = page.getByRole('heading', { level: 1 })
  // the worker stores the scripts and data files of the pages opened while it controls them
  for (const [path, title] of [
    ['/cartridges/308-win', '308 Win.'],
    ['/targets', 'Targets'],
    ['/workbench', 'Load workbench'],
  ] as const) {
    await gotoHydrated(page, path)
    await expect(h1).toHaveText(title)
  }

  await context.setOffline(true)
  // without a trailing slash too, as a typed address or an old link has it
  for (const [path, title] of [
    ['/', 'RangeFoundry Workbench'],
    ['/targets', 'Targets'],
    ['/cartridges/308-win/', '308 Win.'],
    ['/cartridges/308-win', '308 Win.'],
    ['/workbench', 'Load workbench'],
  ] as const) {
    await gotoHydrated(page, path)
    await expect(h1, path).toHaveText(title)
  }
  // Playwright's offline Firefox still lets the worker's own fetches through
  if (browserName !== 'firefox') {
    // a record of a kind opened before, itself never opened on this device
    await gotoHydrated(page, '/cartridges/223-rem')
    await expect(page.getByText('This page is not on this device yet')).toBeVisible()
  }
  await context.setOffline(false)
})

test('the compute worker runs a load offline after an online run', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'the reload of openSavedLoad is aborted under the worker')
  await storeUnits(page)
  await gotoHydrated(page, '/workbench')
  await untilControlled(page)
  await openSavedLoad(page)
  expect(await runLine(page)).toMatch(/peak \d+ bar/)

  await context.setOffline(true)
  await gotoHydrated(page, '/workbench')
  await openSavedLoad(page)
  expect(await runLine(page)).toMatch(/peak \d+ bar/)
  await context.setOffline(false)
})
