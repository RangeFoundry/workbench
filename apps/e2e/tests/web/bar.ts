import type { Page } from '@playwright/test'

/** Below 75em "Page actions" opens them first, and a chosen action closes them again. */
export async function barButton(page: Page, name: string | RegExp, toggleName = 'Page actions') {
  // a lazily loaded page (the designers) shows a bar without actions after hydration
  await page.locator('.page-bar-actions').first().waitFor({ state: 'attached' })
  const toggle = page.getByRole('button', { name: toggleName }).locator('visible=true')
  if ((await toggle.count()) > 0 && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
  return page
    .locator('.page-bar-actions')
    .locator('visible=true')
    .getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
}

/** Opens the unified File menu and clicks Save. */
export async function saveFile(page: Page, language: 'en' | 'de' = 'en') {
  const de = language === 'de'
  await (await barButton(page, de ? 'Datei' : 'File', de ? 'Seitenaktionen' : 'Page actions')).click()
  await page.getByRole('menuitem', { name: de ? 'Speichern' : 'Save', exact: true }).click()
}
