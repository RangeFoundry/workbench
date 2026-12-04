import { expect, type Page } from '@playwright/test'

/** Waits for the offline layer's worker and reloads: it controls only the pages loaded after it is active. */
export async function untilControlled(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true)
}

/** The names in this origin's Cache Storage. */
export const cacheNames = (page: Page) => page.evaluate(() => caches.keys())
