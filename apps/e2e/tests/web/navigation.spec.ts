import { expect, test } from '@playwright/test'
import { places, sections } from '../../../web/src/lib/sections.ts'
import { exported, followNav, gotoHydrated } from './nav.ts'

const pages = sections
  .flatMap((s): readonly { href: string; label: { message: string } }[] => s.pages)
  .map(({ href, label }) => ({ href, label: label.message }))
// the five places by their links' names: the full name where the one-word label is part of it
const placeNames = ['Home', 'Load workbench', 'Range mode', 'Shot groups', 'Database']
// the value the web app was built with: set, More holds Report an issue
const repository = process.env.NEXT_PUBLIC_REPOSITORY_URL?.trim()

test('at 1280 px the top bar holds the five places, each one click from a record page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/cartridges/308-win')
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav.getByRole('link')).toHaveText([
    'Home',
    'Workbench',
    'Range',
    'Groups',
    'Database',
  ])
  expect(places).toHaveLength(placeNames.length)
  for (const [i, { href }] of places.entries()) {
    await followNav(page, placeNames[i] ?? '')
    await expect(page).toHaveURL(exported(href))
    await expect(nav.locator('[aria-current="page"]')).toHaveAccessibleName(placeNames[i] ?? '')
  }
})

test('the places cover their pages: Range the session summary, Database every list of My Locker', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const current = page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]')
  for (const [path, place] of [
    ['/session', 'Range mode'],
    ['/firearms', 'Database'],
    ['/firearms/log', 'Database'],
    ['/events', 'Database'],
  ] as const) {
    await gotoHydrated(page, path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(current).toHaveAccessibleName(place)
  }
})

test('at 1280 px the top bar holds Search with its shortcut, the units, Safety, the theme, Settings and More', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/')
  const bar = page.locator('header .top-end')
  await expect(bar.getByRole('button', { name: 'Search' })).toContainText('Ctrl')
  await expect(bar.getByRole('radiogroup', { name: 'Units' })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Safety', exact: true })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Dark theme' })).toBeVisible()
  await bar.getByRole('button', { name: 'More', exact: true }).click()
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem', { name: 'Session summary' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Report an issue' })).toHaveCount(
    repository ? 1 : 0,
  )
  await page.keyboard.press('Escape')
  // the source code is in Settings, About
  await bar.getByRole('button', { name: 'Settings', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('tab', { name: 'General' }).click()
  await expect(settings.getByRole('heading', { name: 'About' })).toBeVisible()
})

test('at 390 px a bar at the foot holds the five places, 44 px high, the workbench too', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoHydrated(page, '/bullets')
  const bar = page.getByRole('navigation', { name: 'Main' })
  const links = bar.getByRole('link')
  await expect(links).toHaveCount(placeNames.length)
  await expect(bar.locator('[aria-current="page"]')).toHaveText('Database')
  for (const box of await links.evaluateAll((r) => r.map((e) => e.getBoundingClientRect())))
    expect(box.height).toBeGreaterThanOrEqual(44)
  await bar.getByRole('link', { name: 'Load workbench' }).click()
  await expect(page).toHaveURL(exported('/workbench'))
  await expect(bar.locator('[aria-current="page"]')).toHaveText('Workbench')
  // the workbench's Run bar sits above it
  const [run, foot] = [
    await page.locator('.workbench > .workspace-bar').boundingBox(),
    await bar.boundingBox(),
  ]
  expect((run?.y ?? 0) + (run?.height ?? 0)).toBeLessThanOrEqual((foot?.y ?? 0) + 1)
})

test('the home page lists the tools and the library with its counts, and opens the tools', async ({
  page,
}) => {
  await gotoHydrated(page, '/')
  const [tools, library] = sections
  const toolPanel = page.getByRole('region', { name: tools.title.message, exact: true })
  await expect(toolPanel.getByRole('heading', { level: 3 })).toHaveText(
    tools.pages.map((p) => p.label.message),
  )
  const libraryPanel = page.getByRole('region', { name: library.title.message, exact: true })
  await expect(libraryPanel.getByRole('heading', { level: 3 })).toHaveText(
    library.pages.map((p) => p.label.message),
  )
  // the record counts are the API's, at build time
  for (const label of ['Cartridges', 'Bullets', 'Powders', 'Targets', 'Disciplines'])
    await expect(
      libraryPanel
        .locator('.home-tabs > li')
        .filter({ has: page.getByRole('link', { name: label }) }),
    ).toContainText(/\b[1-9]\d* records?$/)
  await toolPanel.getByRole('link', { name: 'Open load workbench' }).click()
  await expect(page).toHaveURL(exported('/workbench'))
})

test('a cartridge, after a search, and a report are two clicks from the home page', async ({
  page,
}) => {
  await gotoHydrated(page, '/')
  await page
    .getByRole('region', { name: 'Library', exact: true })
    .getByRole('link', { name: 'Cartridges' })
    .click()
  await expect(page).toHaveURL(exported('/cartridges'))
  // the directory shows the rows in view: a search finds the record
  const link = page.locator(`a[href="${exported('/cartridges/308-win')}"]`)
  await page.getByRole('searchbox', { name: 'Search' }).fill('308 win')
  await expect(link).toBeVisible()
  await link.click()
  await expect(page).toHaveURL(exported('/cartridges/308-win'))
})

test('the Database tabs follow the tabs pattern, open on Cartridges, group My Locker and carry the search to the next kind', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/')
  await followNav(page, 'Database')
  await expect(page).toHaveURL(exported('/cartridges'))
  const tabs = page.getByRole('tablist', { name: 'Database' })
  await expect(tabs.getByRole('tab')).toHaveText([
    'Cartridges',
    'Bullets',
    'Powders',
    'Primers',
    'Targets',
    'Disciplines',
    'Federations',
    'Firearms',
    'Brass',
    'Shooting log',
    'Competition events',
  ])
  await expect(tabs.getByText('My Locker')).toBeVisible()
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
  // the top bar names the Database as the current place on every tab
  await expect(
    page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]'),
  ).toHaveAccessibleName('Database')
})

test('Report an issue opens a dialog whose link is a new issue of the repository', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoHydrated(page, '/cartridges/308-win')
  await page.locator('header').getByRole('button', { name: 'More', exact: true }).click()
  const button = page.getByRole('menuitem', { name: 'Report an issue' })
  if (!repository) return expect(button).toHaveCount(0)
  await button.click()
  const link = page
    .getByRole('dialog', { name: 'Report an issue' })
    .getByRole('link', { name: 'Open on GitHub' })
  await expect(link).toHaveAttribute('target', '_blank')
  const href = await link.getAttribute('href')
  expect(
    href?.startsWith(`${repository.replace(/\/+$/, '')}/issues/new?template=user-report.yml&`),
  ).toBe(true)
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
    await expect(main.getByRole('link', { name: label, exact: true })).toHaveAttribute(
      'href',
      exported(href),
    )
})

test('a record id the catalogue does not hold, as after its removal, answers 404 with the not-found page', async ({
  page,
}) => {
  const res = await page.goto('./bullets/no-such-bullet/')
  expect(res?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found')
})

test('the Alpha badge gives its note by pointer and keyboard, and the open note moves nothing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  // a hover before the header is hydrated is lost (tooltip-hover.spec.ts)
  await gotoHydrated(page, '/session')
  const brand = page.locator('.mantine-AppShell-header .brand')
  const note = page.getByRole('tooltip', {
    name: 'Alpha version: breaking changes are to be expected.',
  })
  await expect(brand).toHaveAccessibleDescription(
    'Alpha version: breaking changes are to be expected.',
  )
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
