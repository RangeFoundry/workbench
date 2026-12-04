import { expect, test } from '@playwright/test'
import { based, gotoHydrated } from './nav.ts'
import { untilControlled } from './worker.ts'

test('a page whose lazy script is gone after a deploy offers a reload', async ({ page }) => {
  // the site serves only the newest build: the chart script of the build this page runs answers 404
  await page.route('**/assets/echart-*.js', (route) => route.fulfill({ status: 404, body: '' }))
  await gotoHydrated(page, '/powders/fixture-powder-fp40')
  const offer = page.getByRole('dialog', { name: 'New version' })
  await expect(offer).toBeVisible()
  await expect(offer.getByRole('button', { name: 'Reload' })).toBeVisible()
})

test.describe('with the worker', () => {
  test.use({ serviceWorkers: 'allow' })

  test("Reload hands the page to the new build's waiting worker", async ({ page }) => {
    await gotoHydrated(page, '/')
    await untilControlled(page)
    // another script address installs a new worker, which waits as a deployed build's does
    const next = `${based('/sw.js')}?next`
    await page.evaluate(
      async ([url, scope]) => {
        await navigator.serviceWorker.register(url, { scope, updateViaCache: 'none' })
      },
      [next, based('/')] as const,
    )
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state,
        ),
      )
      .toBe('installed')

    // the event Vite dispatches when a lazy script fails to load
    await page.evaluate(() => window.dispatchEvent(new Event('vite:preloadError')))
    const reloaded = page.waitForEvent('load')
    await page
      .getByRole('dialog', { name: 'New version' })
      .getByRole('button', { name: 'Reload' })
      .click()
    await reloaded
    expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toMatch(
      /\/sw\.js\?next$/,
    )
  })
})
