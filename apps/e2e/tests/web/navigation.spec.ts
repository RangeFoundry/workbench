import { expect, test } from '@playwright/test'
import { sections } from '../../../web/src/lib/sections.ts'
import { exported, followNav, gotoHydrated } from './nav.ts'

const pages = sections
  .flatMap((s): readonly { href: string; label: { message: string } }[] => s.pages)
  .map(({ href, label }) => ({ href, label: label.message }))
// a tool page and a data page: the links all come from `sections`, the lists below check every one
const visited = pages.filter(({ href }) => href === '/workbench' || href === '/cartridges')
// the rail's pages: the five places, Session summary beside Range, then My Locker, each by its one-word label
const rail = ['Home', 'Workbench', 'Range', 'Session', 'Groups', 'Database', 'Locker']
// the value the web app was built with: set, the shell shows Report an issue
const repository = process.env.NEXT_PUBLIC_REPOSITORY_URL?.trim()

test('at 1280 px a tool page and a data page are one sidebar click from a record page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('./cartridges/308-win')
  expect(visited).toHaveLength(2)
  for (const { href, label } of visited) {
    await followNav(page, label)
    await expect(page).toHaveURL(exported(href))
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  }
})

test('at 1280 px the rail holds the five places, Session summary and My Locker, each marking only its own pages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/')
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav.getByRole('list').getByRole('link')).toHaveText(rail)
  await expect(nav.getByRole('radiogroup', { name: 'Units' })).toBeVisible()
  const current = nav.locator('[aria-current="page"]')
  for (const [path, item] of [
    ['/range', 'Range mode'],
    ['/session', 'Session summary'],
    ['/cases', 'Database'],
    ['/loads', 'My Locker'],
    ['/firearms', 'My Locker'],
  ] as const) {
    await gotoHydrated(page, path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(current).toHaveCount(1)
    await expect(current).toHaveAccessibleName(item)
  }
  // Range & Competition is under More: its pages mark no rail item, the shooting log not My Locker's firearms
  for (const path of ['/firearms/log', '/events']) {
    await gotoHydrated(page, path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(current).toHaveCount(0)
  }
  await nav.getByRole('button', { name: 'More tools' }).click()
  await expect(page.getByRole('menuitem', { name: 'Range & Competition' })).toHaveAttribute('aria-current', 'page')
})

test('at 1280 px Search and Settings in the sidebar show their names, as a label or as a tooltip on focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/')
  const nav = page.getByRole('navigation', { name: 'Main' })
  for (const name of ['Search', 'Settings']) {
    const button = nav.getByRole('button', { name, exact: true })
    await button.focus()
    // the rail names each icon by the label under it
    await expect(button.getByText(name, { exact: true }).or(page.getByRole('tooltip', { name }))).toBeVisible()
  }
})

test('at 390 px a bar at the foot holds the five places, 44 px high, the workbench too', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/bullets')
  const bar = page.getByRole('navigation', { name: 'Sections' })
  const links = bar.getByRole('link')
  await expect(links).toHaveText(rail.filter((name) => name !== 'Session' && name !== 'Locker'))
  await expect(bar.locator('[aria-current="page"]')).toHaveText('Database')
  for (const box of await links.evaluateAll((r) => r.map((e) => e.getBoundingClientRect())))
    expect(box.height).toBeGreaterThanOrEqual(44)
  await bar.getByRole('link', { name: 'Load workbench' }).click()
  await expect(page).toHaveURL(exported('/workbench'))
  await expect(bar.locator('[aria-current="page"]')).toHaveText('Workbench')
  // the workbench's Run bar sits above it
  const [run, foot] = [await page.locator('.workbench > .workspace-bar').boundingBox(), await bar.boundingBox()]
  expect((run?.y ?? 0) + (run?.height ?? 0)).toBeLessThanOrEqual((foot?.y ?? 0) + 1)
})

test('at 390 px the drawer lists the rail, and two pages are two clicks away', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./cartridges')
  const button = page.getByRole('button', { name: 'Navigation', exact: true })
  await button.click()
  const drawer = page.getByRole('dialog')
  const nav = drawer.getByRole('navigation', { name: 'Main' })
  await expect(nav.getByRole('list').getByRole('link')).toHaveText(rail)
  // Search first, More with the tools under no section, then Settings: no pages, buttons opening their dialog or menu
  await expect(nav.getByRole('button')).toHaveText([
    'Search',
    'More',
    'Settings',
    'Dark',
    ...(repository ? ['Report an issue'] : []),
  ])
  await page.keyboard.press('Escape')
  expect(visited).toHaveLength(2)
  for (const { href, label } of visited) {
    await button.click()
    await page.getByRole('dialog').getByRole('link', { name: label, exact: true }).click()
    await expect(page).toHaveURL(exported(href))
    await expect(page.getByRole('dialog')).toBeHidden()
  }
})

test('the home page lists the tools and the library with its counts, and opens the tools', async ({ page }) => {
  await gotoHydrated(page, '/')
  const [tools, library] = sections
  const toolPanel = page.getByRole('region', { name: tools.title.message, exact: true })
  await expect(toolPanel.getByRole('heading', { level: 3 })).toHaveText(tools.pages.map((p) => p.label.message))
  const libraryPanel = page.getByRole('region', { name: library.title.message, exact: true })
  await expect(libraryPanel.getByRole('heading', { level: 3 })).toHaveText(library.pages.map((p) => p.label.message))
  // the record counts are the API's, at build time
  for (const label of ['Cartridges', 'Bullets', 'Powders', 'Targets', 'Disciplines'])
    await expect(
      libraryPanel.locator('.home-tabs > li').filter({ has: page.getByRole('link', { name: label }) }),
    ).toContainText(/\b[1-9]\d* records?$/)
  await toolPanel.getByRole('link', { name: 'Open load workbench' }).click()
  await expect(page).toHaveURL(exported('/workbench'))
})

test('a cartridge, after a search, and a report are two clicks from the home page', async ({ page }) => {
  await gotoHydrated(page, '/')
  await page.getByRole('region', { name: 'Library', exact: true }).getByRole('link', { name: 'Cartridges' }).click()
  await expect(page).toHaveURL(exported('/cartridges'))
  // the directory shows the rows in view: a search finds the record
  const link = page.locator(`a[href="${exported('/cartridges/308-win')}"]`)
  await page.getByRole('searchbox', { name: 'Search' }).fill('308 win')
  await expect(link).toBeVisible()
  await link.click()
  await expect(page).toHaveURL(exported('/cartridges/308-win'))
})

test('the Database tabs follow the tabs pattern, open on Cartridges and carry the search to the next kind', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/')
  await followNav(page, 'Database')
  await expect(page).toHaveURL(exported('/cartridges'))
  const tabs = page.getByRole('tablist', { name: 'Database' })
  await expect(tabs.getByRole('tab')).toHaveText(['Cartridges', 'Bullets', 'Powders', 'Primers', 'Brass'])
  await expect(tabs.getByRole('tab', { selected: true })).toHaveText('Cartridges')
  await page.getByRole('searchbox', { name: 'Search' }).fill('win')
  // the arrow key moves the focus only: Enter opens the tab
  await tabs.getByRole('tab', { selected: true }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(tabs.getByRole('tab', { name: 'Bullets' })).toBeFocused()
  await expect(page).toHaveURL(/\/cartridges\/\?q=win$/)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(exported('/bullets?q=win'))
  await expect(page.getByRole('tab', { selected: true })).toHaveText('Bullets')
  // the sidebar names the Database as the current page on every tab
  await expect(page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]')).toHaveAccessibleName(
    'Database',
  )
})

test('My Locker holds the saved loads and the firearms, Range & Competition the range and match pages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/')
  await followNav(page, 'My Locker')
  await expect(page).toHaveURL(exported('/loads'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved loads')
  await expect(page.getByRole('tablist', { name: 'My Locker' }).getByRole('tab')).toHaveText([
    'Saved loads',
    'Firearms',
  ])
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'More tools' }).click()
  await page.getByRole('menuitem', { name: 'Range & Competition' }).click()
  await expect(page).toHaveURL(exported('/targets'))
  await expect(page.getByRole('tablist', { name: 'Range & Competition' }).getByRole('tab')).toHaveText([
    'Targets',
    'Disciplines',
    'Federations',
    'Shooting log',
    'Competition events',
  ])
})

test('Report an issue opens a dialog whose link is a new issue of the repository', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/cartridges/308-win')
  const button = page.getByRole('button', { name: 'Report an issue' })
  if (!repository) return expect(button).toHaveCount(0)
  await button.click()
  const link = page.getByRole('dialog', { name: 'Report an issue' }).getByRole('link', { name: 'Open on GitHub' })
  await expect(link).toHaveAttribute('target', '_blank')
  const href = await link.getAttribute('href')
  expect(href?.startsWith(`${repository.replace(/\/+$/, '')}/issues/new?template=user-report.yml&`)).toBe(true)
  const query = new URL(href ?? '').searchParams
  expect(query.get('title')).toMatch(/^Report: Cartridges: Bug: \S/)
  expect(query.get('context')).toContain('- Record: cartridge `308-win`')
})

test('an unknown path answers 404 with the section links', async ({ page }) => {
  const res = await page.goto('./no-such-page')
  expect(res?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found')
  await expect(page.getByText('This page could not be found.')).toBeVisible()
  const main = page.getByRole('main')
  for (const { href, label } of pages)
    await expect(main.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', exported(href))
})

test('a record id the catalogue does not hold, as after its removal, answers 404 with the not-found page', async ({
  page,
}) => {
  const res = await page.goto('./bullets/no-such-bullet/')
  expect(res?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found')
})

test('the drawer marks the current page and its rows are at least 44 px high', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./bullets')
  await page.getByRole('button', { name: 'Navigation', exact: true }).click()
  const nav = page.getByRole('dialog').getByRole('navigation', { name: 'Main' })
  await expect(nav.locator('[aria-current="page"]')).toHaveText(['Database'])
  const rows = nav.locator('a, button')
  // the rail's pages, then Search, More, Settings, Dark theme, GitHub and Report an issue
  await expect(rows).toHaveCount(rail.length + (repository ? 6 : 5))
  for (const box of await rows.evaluateAll((r) => r.map((e) => e.getBoundingClientRect().height)))
    expect(box).toBeGreaterThanOrEqual(44)
})

test('a Tab during the drawer exit keeps the focus where it went', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/cartridges')
  await page.getByRole('button', { name: 'Navigation', exact: true }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  // Tab once Mantine has given the focus back to the menu button, well before the exit ends
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Navigation', undefined, {
    polling: 'raf',
  })
  await page.keyboard.press('Tab')
  const brand = page.locator('.mantine-AppShell-header .brand')
  await expect(brand).toBeFocused()
  await expect(drawer).toBeHidden()
  await expect(brand).toBeFocused()
})

test('the Alpha badge gives its note by pointer and keyboard, and the open note moves nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  // a hover before the header is hydrated is lost (tooltip-hover.spec.ts)
  await gotoHydrated(page, '/session')
  const brand = page.locator('.ui-rail-brand .brand')
  const note = page.getByRole('tooltip', {
    name: 'Alpha version: breaking changes are to be expected.',
  })
  await expect(brand).toHaveAccessibleDescription('Alpha version: breaking changes are to be expected.')
  const badge = await brand.locator('.alpha-badge').boundingBox()
  const main = await page.locator('#main').boundingBox()
  await brand.hover()
  await expect(note).toBeVisible()
  expect(await brand.locator('.alpha-badge').boundingBox()).toEqual(badge)
  expect(await page.locator('#main').boundingBox()).toEqual(main)
  await page.mouse.move(640, 600)
  await expect(note).toBeHidden()
  // the skip link comes first, then the home link
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(brand).toBeFocused()
  await expect(note).toBeVisible()
})

test('from 48em the rail footer buttons follow in keyboard order, and below 48em Safety stays in the top bar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 650 })
  await gotoHydrated(page, '/cartridges/308-win')
  const safety = page.locator('.ui-rail-end').getByRole('button', { name: 'Safety', exact: true })
  const after = [...(repository ? ['Report an issue'] : []), 'GitHub']
  await safety.focus()
  let left = 0
  for (const name of after) {
    await page.keyboard.press('Tab')
    const focused = page.locator(':focus')
    await expect(focused).toHaveAccessibleName(name)
    const x = (await focused.boundingBox())?.x ?? 0
    expect(x).toBeGreaterThan(left)
    left = x
  }
  await page.setViewportSize({ width: 1920, height: 900 })
  await gotoHydrated(page, '/workbench')
  await expect(page.locator('.ui-rail-end .safety-light')).toBeVisible()
  await expect(page.locator('.ui-rail-end .rail-meta-icons').locator('button:visible, a:visible').first()).toBeVisible()
  // below 48em Safety stays in the top bar while Dark theme lives in the navigation drawer (#208)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('header .top-end').getByRole('button', { name: 'Safety' })).toBeVisible()
  await page.getByRole('button', { name: 'Navigation', exact: true }).click()
  await expect(
    page.getByRole('dialog', { name: 'Navigation' }).getByRole('button', { name: 'Dark theme' }),
  ).toBeVisible()
})
