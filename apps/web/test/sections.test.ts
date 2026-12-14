import { globSync } from 'node:fs'
import { expect, it } from 'vitest'
import { routeOf } from '../src/components/use-route.ts'
import { isToolRoute, libraryOf, libraryTabs, pageCoversRoute, sections, toolRoutes } from '../src/lib/sections.ts'

const hrefs: string[] = sections.flatMap((s) => s.pages.map((p) => p.href))

it('lists the two groups in order: tools, then the library of Database, My Locker and Range & Competition', () => {
  expect(sections[0].pages.map((p) => p.href)).toEqual(['/workbench', '/session', '/groups'])
  // each library page opens on its first tab, where its tab bar starts
  expect(sections[1].pages.map((p) => [p.href, p.tabs.map((t) => t.href)])).toEqual([
    ['/cartridges', ['/cartridges', '/bullets', '/powders', '/primers', '/cases']],
    ['/loads', ['/loads', '/firearms']],
    ['/targets', ['/targets', '/disciplines', '/federations', '/firearms/log', '/events']],
  ])
  // Settings is a dialog, no page
  expect(hrefs).not.toContain('/settings')
})

// the route files without the record (`$id`), splat, root and `-` files
const routes = globSync('**/*.tsx', { cwd: new URL('../src/routes', import.meta.url) })
  .filter((f) => !/(^|\/)[-_$]/.test(f))
  .map((f) => `/${f.replace(/(\/?index)?\.tsx$/, '')}`)
  .filter((r) => r !== '/')

const listed = new Set([...hrefs, ...libraryTabs.map((t) => t.href)])

it('holds every static page route as a page or a tab, and each is covered by one page', () => {
  expect(new Set(routes.filter((r) => listed.has(r)))).toEqual(listed)
  for (const r of routes.filter((r) => r !== '/offline'))
    expect(hrefs.filter((h) => pageCoversRoute(h, r)).length, r).toBe(1)
})

it('marks no page current on the offline page, which answers for any page not stored', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/offline'))).toEqual([])
  expect(pageCoversRoute('/workbench', '/workbench')).toBe(true)
})

it('marks the page of its tab current on a record and an overlay under it', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/federations/dsb'))).toEqual(['/targets'])
  expect(hrefs.filter((h) => pageCoversRoute(h, '/powders/burn-rates'))).toEqual(['/cartridges'])
  expect(hrefs.filter((h) => pageCoversRoute(h, '/cases/editor'))).toEqual(['/cartridges'])
  expect(hrefs.filter((h) => pageCoversRoute(h, '/'))).toEqual([])
})

it('marks Range & Competition current on the shooting log, the nearer tab than the firearms of My Locker', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/firearms/log'))).toEqual(['/targets'])
  expect(hrefs.filter((h) => pageCoversRoute(h, '/firearms'))).toEqual(['/loads'])
})

it('shows a tab bar on the route of a tab only, not on a record or a designer under it', () => {
  expect(libraryOf('/bullets')?.href).toBe('/cartridges')
  expect(libraryOf('/cases')?.href).toBe('/cartridges')
  expect(libraryOf('/firearms')?.href).toBe('/loads')
  expect(libraryOf('/firearms/log')?.href).toBe('/targets')
  for (const r of ['/cases/editor', '/bullets/designer', '/cartridges/308-win', '/federations/dsb', '/workbench', '/'])
    expect(libraryOf(r), r).toBeUndefined()
})

it('names existing routes as tool pages, the workbench, the shot groups and the designers', () => {
  for (const r of toolRoutes) expect(routes).toContain(r)
  expect(isToolRoute('/cartridges')).toBe(false)
})

it('marks Session summary current on Range mode, which it links to and which links back', () => {
  expect(hrefs.filter((h) => pageCoversRoute(h, '/range'))).toEqual(['/session'])
})

it('covers each designer by the library page of its list, not by a link of its own', () => {
  for (const [list, page] of [
    ['/bullets', '/cartridges'],
    ['/cartridges', '/cartridges'],
    ['/targets', '/targets'],
    ['/powders', '/cartridges'],
  ]) {
    expect(routes).toContain(`${list}/designer`)
    expect(hrefs).not.toContain(`${list}/designer`)
    expect(hrefs.filter((h) => pageCoversRoute(h, `${list}/designer`))).toEqual([page])
  }
  expect(pageCoversRoute('/cartridges', '/bulletsx')).toBe(false)
})

it('names a Pages URL by its route: no trailing slash, the root as is', () => {
  expect(routeOf('/workbench/')).toBe('/workbench')
  expect(routeOf('/cartridges/308-win/')).toBe('/cartridges/308-win')
  expect(routeOf('/workbench')).toBe('/workbench')
  expect(routeOf('/')).toBe('/')
})
