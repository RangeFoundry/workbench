import type { MessageDescriptor } from '@lingui/core'

/** A tab of a library page: another route of it, listed in the page's tab bar. */
interface LibraryTab {
  href: string
  label: MessageDescriptor
  /** Listed under My Locker: the user's own records, kept in this browser. */
  locker?: true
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

/** The lists of the Database: the catalogue first, then My Locker, the user's own records. */
export const databaseTabs: readonly LibraryTab[] = [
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
    href: '/firearms',
    label: /*i18n*/ { id: 'page.firearms', message: 'Firearms' },
    locker: true,
  },
  {
    href: '/cases',
    label: /*i18n*/ { id: 'page.cases', message: 'Brass' },
    locker: true,
  },
  {
    href: '/firearms/log',
    label: /*i18n*/ { id: 'page.firearmsLog', message: 'Shooting log' },
    locker: true,
  },
  {
    href: '/events',
    label: /*i18n*/ { id: 'page.events', message: 'Competition events' },
    locker: true,
  },
]

/** The title of the Database tabs of the user's own records. */
export const lockerTitle = /*i18n*/ { id: 'sections.myLocker', message: 'My Locker' }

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
    pages: [
      {
        // the first tab, where the tab bar starts
        href: '/cartridges',
        label: /*i18n*/ { id: 'sections.database', message: 'Database' },
        icon: 'database',
        tabs: databaseTabs,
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
  {
    href: '/cases/editor',
    label: /*i18n*/ { id: 'page.casesEditor', message: 'Brass group' },
    icon: 'database',
  },
]

/** The user's own records, kept in this browser. */
export const myRecords: readonly PageEntry[] = [
  {
    href: '/firearms',
    label: /*i18n*/ { id: 'page.firearms', message: 'Firearms' },
    icon: '/firearms',
  },
  {
    href: '/firearms/log',
    label: /*i18n*/ { id: 'page.firearmsLog', message: 'Shooting log' },
    icon: '/firearms',
  },
  {
    href: '/events',
    label: /*i18n*/ { id: 'page.events', message: 'Competition events' },
    icon: '/groups',
  },
]

/** The titles of Home's lists of `moreTools` and `myRecords`. */
export const moreToolsTitle = /*i18n*/ { id: 'sections.moreTools', message: 'More tools' }
export const myRecordsTitle = /*i18n*/ { id: 'sections.myRecords', message: 'My records' }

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

/** Pages without a sidebar link of their own count under their tab; the offline page answers for any page, so it belongs to none. */
export const pageCoversRoute = (href: string, route: string) => {
  const page = pages.find((p) => p.href === href)
  const roots = [href, ...(page?.tabs?.map((t) => t.href) ?? []), ...(page?.covers ?? [])]
  return route !== '/offline' && roots.some((r) => route === r || route.startsWith(`${r}/`))
}

/** The listed page whose tab bar shows on `route` (a tab's own route, no page under it), if any. */
export const libraryOf = (route: string) => pages.find((p) => p.tabs?.some((t) => t.href === route))
