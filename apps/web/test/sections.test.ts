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
  // the Database opens on the catalogue's first list, not on the user's own firearms
  expect(sections[1].pages.map((p) => p.href)).toEqual(['/cartridges'])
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
  for (const r of routes.filter((r) => r !== '/offline'))
    expect(hrefs.filter((h) => pageCoversRoute(h, r)).length, r).toBe(1)
})

it('marks no page current on the offline page, which answers for any page not stored', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/offline'))).toEqual([])
  expect(pageCoversRoute('/workbench', '/workbench')).toBe(true)
})

it('marks Database current on the federation pages and the burn-rate overlay it links to', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/federations/dsb'))).toEqual(['/cartridges'])
  expect(hrefs.filter((h) => pageCoversRoute(h, '/powders/burn-rates'))).toEqual(['/cartridges'])
})

it('marks the Database current on the firearms, the events and the case group editor', () => {
  for (const r of ['/firearms', '/events', '/cases/editor', '/cases/some-id'])
    expect(
      hrefs.filter((h) => pageCoversRoute(h, r)),
      r,
    ).toEqual(['/cartridges'])
  expect(hrefs.filter((h) => pageCoversRoute(h, '/'))).toEqual([])
})

it('shows a tab bar on the route of a tab only, not on a record or a designer under it', () => {
  expect(libraryOf('/bullets')?.href).toBe('/cartridges')
  expect(libraryOf('/firearms')?.href).toBe('/cartridges')
  expect(libraryOf('/federations')?.href).toBe('/cartridges')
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
    expect(pageCoversRoute('/cartridges', `${list}/designer`)).toBe(true)
  }
  expect(pageCoversRoute('/cartridges', '/bulletsx')).toBe(false)
})

it('names a Pages URL by its route: no trailing slash, the root as is', () => {
  expect(routeOf('/workbench/')).toBe('/workbench')
  expect(routeOf('/cartridges/308-win/')).toBe('/cartridges/308-win')
  expect(routeOf('/workbench')).toBe('/workbench')
  expect(routeOf('/')).toBe('/')
})
