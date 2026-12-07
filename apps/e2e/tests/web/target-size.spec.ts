import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'

// the screens of the frame: Home, the workbench with its load tabs, a list, a record, the session summary and shot groups
const routes = ['/', '/workbench', '/cartridges', '/cartridges/308-win', '/session', '/groups']

/** The visible controls of the top bar, the rail, a phone's foot bar and the load tabs, each named by its text or label, with its box. */
const frameTargets = (page: Page) =>
  page
    .locator(
      ':is(header, .mantine-AppShell-navbar, .ui-bar, .load-strip) :is(a, button, label:has(input[type="radio"])):visible',
    )
    .evaluateAll((els) =>
      els.map((e) => {
        const { width, height } = e.getBoundingClientRect()
        const name = e.getAttribute('aria-label') ?? e.textContent?.trim() ?? e.outerHTML
        return { name: name.slice(0, 40), width: Math.round(width), height: Math.round(height) }
      }),
    )

const tooSmall = (targets: Awaited<ReturnType<typeof frameTargets>>, min: number) =>
  targets.filter((t) => t.width < min || t.height < min)

test.describe('on a desktop the frame targets are at least 24 px (WCAG 2.5.8)', () => {
  for (const route of routes)
    test(route, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await gotoHydrated(page, route)
      const targets = await frameTargets(page)
      expect(targets.length).toBeGreaterThan(5)
      expect(tooSmall(targets, 24)).toEqual([])
    })
})

test.describe('on a phone the frame targets are at least 44 px', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  for (const route of routes)
    test(route, async ({ page }) => {
      await gotoHydrated(page, route)
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
      const targets = await frameTargets(page)
      expect(targets.length).toBeGreaterThan(5)
      expect(tooSmall(targets, 44)).toEqual([])
    })
})
