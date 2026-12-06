import { expect, test } from '@playwright/test'
import { based, gotoHydrated } from './nav.ts'

for (const [label, list] of [
  ['Disciplines', 'disciplines'],
  ['Targets', 'targets'],
] as const)
  test(`a client navigation to ${label} reads one data file`, async ({ page }) => {
    await gotoHydrated(page, '/')
    const read: string[] = []
    page.on('request', (req) => {
      const { pathname } = new URL(req.url())
      if (pathname.includes('/api/')) read.push(pathname)
    })
    await page
      .getByRole('region', { name: 'Library', exact: true })
      .getByRole('link', { name: label })
      .click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(label)
    await expect(page.getByRole('row').nth(1)).toBeVisible()
    expect(read).toEqual([based(`/api/catalogue/lists/${list}.json`)])
  })
