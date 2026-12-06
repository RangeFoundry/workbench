import { globSync } from 'node:fs'
import { expect, it } from 'vitest'
import { routeOf } from '../src/components/use-route.ts'
import {
  databaseTabs,
  isToolRoute,
  libraryOf,
  pageCoversRoute,
  sections,
  toolRoutes,
} from '../src/lib/sections.ts'

const hrefs: string[] = sections.flatMap((s) => s.pages.map((p) => p.href))

it('lists the two groups in order: tools, then the library; four pages in all', () => {
  expect(sections[0].pages.map((p) => p.href)).toEqual(['/workbench', '/session', '/groups'])
  expect(databaseTabs.map((t) => t.href)).toEqual([
    '/firearms',
    '/cartridges',
    '/cases',
    '/primers',
    '/powders',
    '/bullets',
    '/targets',
    '/disciplines',
    '/federations',
  ])
  // the Database opens on its first tab, where the tab bar starts
  expect(sections[1].pages.map((p) => p.href)).toEqual(['/firearms'])
  // Settings is a dialog, no page
  expect(hrefs).not.toContain('/settings')
})

// the route files without the record (`$id`), splat, root and `-` files
const routes = globSync('**/*.tsx', { cwd: new URL('../src/routes', import.meta.url) })
  .filter((f) => !/(^|\/)[-_$]/.test(f))
  .map((f) => `/${f.replace(/(\/?index)?\.tsx$/, '')}`)
  .filter((r) => r !== '/')

const listed = new Set([...hrefs, ...databaseTabs.map((t) => t.href)])

it('holds every static page route as a page or a tab, and each is covered by one page', () => {
  expect(new Set(routes.filter((r) => listed.has(r)))).toEqual(listed)
  // Events has no tab of the Database, so no rail item is current on it
  for (const r of routes.filter((r) => r !== '/offline'))
    expect(hrefs.filter((h) => pageCoversRoute(h, r)).length, r).toBe(r === '/events' ? 0 : 1)
})

it('marks no page current on the offline page, which answers for any page not stored', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/offline'))).toEqual([])
  expect(pageCoversRoute('/workbench', '/workbench')).toBe(true)
})

it('marks Database current on the federation pages and the burn-rate overlay it links to', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/federations/dsb'))).toEqual(['/firearms'])
  expect(hrefs.filter((h) => pageCoversRoute(h, '/powders/burn-rates'))).toEqual(['/firearms'])
})

it('marks the Database current on the firearms and the case group editor', () => {
  for (const r of ['/firearms', '/cases/editor', '/cases/some-id'])
    expect(
      hrefs.filter((h) => pageCoversRoute(h, r)),
      r,
    ).toEqual(['/firearms'])
  expect(hrefs.filter((h) => pageCoversRoute(h, '/'))).toEqual([])
})

it('shows a tab bar on the route of a tab only, not on a record or a designer under it', () => {
  expect(libraryOf('/bullets')?.href).toBe('/firearms')
  expect(libraryOf('/firearms')?.href).toBe('/firearms')
  expect(libraryOf('/federations')?.href).toBe('/firearms')
  for (const r of [
    '/cases/editor',
    '/bullets/designer',
    '/cartridges/308-win',
    '/federations/dsb',
    '/workbench',
    '/',
  ])
    expect(libraryOf(r), r).toBeUndefined()
})

it('names existing routes as tool pages, the workbench, the shot groups and the designers', () => {
  for (const r of toolRoutes) expect(routes).toContain(r)
  expect(isToolRoute('/cartridges')).toBe(false)
})

it('marks Session summary current on Range mode, which it links to and which links back', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/range'))).toEqual(['/session'])
})

it('covers each designer by the Database, not by a link of its own', () => {
  for (const list of ['/bullets', '/cartridges', '/targets', '/powders']) {
    expect(routes).toContain(`${list}/designer`)
    expect(hrefs).not.toContain(`${list}/designer`)
    expect(pageCoversRoute('/firearms', `${list}/designer`)).toBe(true)
  }
  expect(pageCoversRoute('/firearms', '/bulletsx')).toBe(false)
})

it('names a Pages URL by its route: no trailing slash, the root as is', () => {
  expect(routeOf('/workbench/')).toBe('/workbench')
  expect(routeOf('/cartridges/308-win/')).toBe('/cartridges/308-win')
  expect(routeOf('/workbench')).toBe('/workbench')
  expect(routeOf('/')).toBe('/')
})
