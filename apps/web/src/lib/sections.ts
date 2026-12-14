import type { MessageDescriptor } from '@lingui/core'

/** A tab of a library page: another route of it, listed in the page's tab bar. */
interface LibraryTab {
  href: string
  label: MessageDescriptor
  /** Holds the user's own records, kept in this browser: Home lists it even without a record count. */
  own?: true
}

/** A page of the sidebar, drawer, search and home cards. */
export interface PageEntry {
  href: string
  label: MessageDescriptor
  /** The label in the rail, one short word; `label` stays the link's accessible name. */
  short?: MessageDescriptor
  /** The icon's name in `nav-icons.tsx`. */
  icon: string
  /** The routes the page shows as tabs, in the tab bar's order; each is current under this page. */
  tabs?: readonly LibraryTab[]
  /** Routes under no tab that the page links to and that link back to it (`/events`). */
  covers?: readonly string[]
}

/** The Database: the published reloading components, each list with the user's own beside them. */
const databaseTabs: readonly LibraryTab[] = [
  {
    href: '/cartridges',
    label: /*i18n*/ { id: 'page.cartridges', message: 'Cartridges' },
  },
  {
    href: '/bullets',
    label: /*i18n*/ { id: 'page.bullets', message: 'Bullets' },
  },
  {
    href: '/powders',
    label: /*i18n*/ { id: 'page.powders', message: 'Powders' },
  },
  {
    href: '/primers',
    label: /*i18n*/ { id: 'page.primers', message: 'Primers' },
  },
  {
    href: '/cases',
    label: /*i18n*/ { id: 'page.cases', message: 'Brass' },
    own: true,
  },
]

/** My Locker: the user's own loads and firearms, kept in this browser. */
const lockerTabs: readonly LibraryTab[] = [
  {
    href: '/loads',
    label: /*i18n*/ { id: 'page.loads', message: 'Saved loads' },
    own: true,
  },
  {
    href: '/firearms',
    label: /*i18n*/ { id: 'page.firearms', message: 'Firearms' },
    own: true,
  },
]

/** Range & Competition: target faces, rulebooks and the user's range and match records. */
const rangeTabs: readonly LibraryTab[] = [
  {
    href: '/targets',
    label: /*i18n*/ { id: 'page.targets', message: 'Targets' },
  },
  {
    href: '/disciplines',
    label: /*i18n*/ { id: 'page.disciplines', message: 'Disciplines' },
  },
  {
    href: '/federations',
    label: /*i18n*/ { id: 'page.federations', message: 'Federations' },
  },
  {
    href: '/firearms/log',
    label: /*i18n*/ { id: 'page.firearmsLog', message: 'Shooting log' },
    own: true,
  },
  {
    href: '/events',
    label: /*i18n*/ { id: 'page.events', message: 'Competition events' },
    own: true,
  },
]

/** Information architecture (two groups, tools first): the sidebar, drawer, search, home cards and not-found page read it, each loading its English (`locales/en/lib/sections.json`), as the e2e specs import this module outside the app. */
export const sections = [
  {
    title: /*i18n*/ { id: 'sections.tools', message: 'Tools' },
    pages: [
      {
        href: '/workbench',
        label: /*i18n*/ { id: 'page.workbench', message: 'Load workbench' },
        short: /*i18n*/ { id: 'nav.workbench', message: 'Workbench' },
        icon: '/workbench',
      },
      {
        href: '/session',
        label: /*i18n*/ { id: 'page.session', message: 'Session summary' },
        short: /*i18n*/ { id: 'nav.session', message: 'Session' },
        icon: '/session',
        covers: ['/range'],
      },
      {
        href: '/groups',
        label: /*i18n*/ { id: 'page.groups', message: 'Shot groups' },
        short: /*i18n*/ { id: 'nav.groups', message: 'Groups' },
        icon: '/groups',
      },
    ],
  },
  {
    title: /*i18n*/ { id: 'sections.library', message: 'Library' },
    // each page opens on its first tab, where its tab bar starts
    pages: [
      {
        href: '/cartridges',
        label: /*i18n*/ { id: 'sections.database', message: 'Database' },
        icon: 'database',
        tabs: databaseTabs,
      },
      {
        href: '/loads',
        label: /*i18n*/ { id: 'sections.myLocker', message: 'My Locker' },
        short: /*i18n*/ { id: 'nav.locker', message: 'Locker' },
        icon: 'locker',
        tabs: lockerTabs,
      },
      {
        href: '/targets',
        label: /*i18n*/ { id: 'sections.rangeCompetition', message: 'Range & Competition' },
        icon: 'competition',
        tabs: rangeTabs,
      },
    ],
  },
] as const satisfies readonly { title: MessageDescriptor; pages: readonly PageEntry[] }[]

/** The pages under no rail item, for search and Home: the tools a list or record page also opens. */
export const moreTools: readonly PageEntry[] = [
  { href: '/range', label: /*i18n*/ { id: 'page.range', message: 'Range mode' }, icon: '/session' },
  {
    href: '/powders/tune',
    label: /*i18n*/ { id: 'page.powdersTune', message: 'Tune a powder' },
    icon: '/powders',
  },
  {
    href: '/powders/burn-rates',
    label: /*i18n*/ { id: 'page.powdersBurnRates', message: 'Powder burn rates' },
    icon: '/powders',
  },
  {
    href: '/bullets/compare',
    label: /*i18n*/ { id: 'page.bulletsCompare', message: 'Compare bullets' },
    icon: '/bullets',
  },
  {
    href: '/bullets/designer',
    label: /*i18n*/ { id: 'page.bulletsDesigner', message: 'Bullet designer' },
    icon: '/bullets',
  },
  {
    href: '/cartridges/designer',
    label: /*i18n*/ { id: 'page.cartridgesDesigner', message: 'Cartridge designer' },
    icon: '/cartridges',
  },
  {
    href: '/powders/designer',
    label: /*i18n*/ { id: 'page.powdersDesigner', message: 'Powder designer' },
    icon: '/powders',
  },
  {
    href: '/targets/designer',
    label: /*i18n*/ { id: 'page.targetsDesigner', message: 'Target designer' },
    icon: '/groups',
  },
]

/** The title of Home's list of `moreTools`. */
export const moreToolsTitle = /*i18n*/ { id: 'sections.moreTools', message: 'More tools' }

/** The tabs of every library page, in the order of the pages. */
export const libraryTabs = sections[1].pages.flatMap((p): readonly LibraryTab[] => p.tabs)

/** Tool pages: no reading measure on their text; every other page is a document page. */
export const toolRoutes = [
  '/workbench',
  '/groups',
  '/bullets/designer',
  '/cartridges/designer',
  '/targets/designer',
  '/powders/designer',
]

export const isToolRoute = (route: string) => toolRoutes.includes(route)

/** The five places of the rail and of a phone's foot bar. */
export const places: readonly PageEntry[] = [
  { href: '/', label: /*i18n*/ { id: 'shellActions.home', message: 'Home' }, icon: '/' },
  sections[0].pages[0],
  {
    href: '/range',
    label: /*i18n*/ { id: 'page.range', message: 'Range mode' },
    short: /*i18n*/ { id: 'nav.range', message: 'Range' },
    icon: '/range',
    covers: ['/session'],
  },
  sections[0].pages[2],
  sections[1].pages[0],
]

// the places first: in a phone's foot bar Range covers the session summary
const pages = [...places, ...sections.flatMap((s): readonly PageEntry[] => s.pages)]

const rootsOf = (href: string) => {
  const page = pages.find((p) => p.href === href)
  return [href, ...(page?.tabs?.map((t) => t.href) ?? []), ...(page?.covers ?? [])]
}

/** The length of the longest root of the page `href` that `route` is or lies under; -1 for none. */
const depth = (href: string, route: string) =>
  Math.max(-1, ...rootsOf(href).flatMap((r) => (route === r || route.startsWith(`${r}/`) ? [r.length] : [])))

/** Pages without a sidebar link of their own count under their tab, the nearest of the library pages' (`/firearms/log` under Range & Competition, not under My Locker's `/firearms`); the offline page answers for any page, so it belongs to none. */
export const pageCoversRoute = (href: string, route: string) => {
  const own = depth(href, route)
  return (
    route !== '/offline' && own >= 0 && !sections[1].pages.some((p) => p.href !== href && depth(p.href, route) > own)
  )
}

/** The listed page whose tab bar shows on `route` (a tab's own route, no page under it), if any. */
export const libraryOf = (route: string) => pages.find((p) => p.tabs?.some((t) => t.href === route))
