import { useLingui } from '@lingui/react'
import { Box, Container, Menu, Text } from '@mantine/core'
import { useHotkeys, useMediaQuery } from '@mantine/hooks'
import { AppFrame } from '@rangefoundry/ui'
import { ArrowLeft, Ellipsis, Library } from 'lucide-react'
import {
  lazy,
  type ReactNode,
  Suspense,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { docsAddress, noDocs, repositoryAddress, sourceAddress } from '@/platform/build-env.ts'
import { useBarEnd } from '../components/bar-end.ts'
import { ChunkReload } from '../components/chunk-reload.tsx'
import { InstallButton } from '../components/install-button.tsx'
import { NavIcon } from '../components/nav-icons.tsx'
import { frameRoutes } from '../components/page-shell.tsx'
import { PreReleaseData } from '../components/pre-release-data.tsx'
import { ReportIssueButton, ReportIssueDialog } from '../components/report-issue.tsx'
import { RepositoryLink } from '../components/repository-link.tsx'
import { ContentSkipLink, ResultsSkipLink } from '../components/results-skip-link.tsx'
import { SafetyBarButton, SafetyDialog } from '../components/safety-dialog.tsx'
import { openSiteSearch, searchHost, siteSearchEvent } from '../components/search-host.ts'
import { SettingsDialog } from '../components/settings-dialog.ts'
import { openShortcuts, ShortcutsHelp, useShortcuts } from '../components/shortcuts.tsx'
import { Brand } from '../components/site-header.tsx'
import { ThemeSwitch } from '../components/theme-switch.tsx'
import { useRoute } from '../components/use-route.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { docsUrl } from '../lib/docs-url.ts'
import { readShownLoad } from '../lib/open-loads.ts'
import { repositoryUrl } from '../lib/repository-url.ts'
import { isToolRoute, moreTools, pageCoversRoute, sections } from '../lib/sections.ts'
import { shortcutAriaKeys } from '../lib/shortcuts.ts'
import { pageWidth } from '../lib/theme.ts'
import sectionsEnglish from '../locales/en/lib/sections.json' with { type: 'json' }
import englishMessages from '../locales/en/routes/-shell.json' with { type: 'json' }
import Link from '../platform/link.tsx'

loadEnglish(englishMessages, sectionsEnglish)

// the search loads on its first use, so pages ship without it
const SiteSearch = lazy(() =>
  import('../components/site-search.tsx').then((m) => ({ default: m.SiteSearch })),
)

// no link without them
const repository = repositoryUrl(repositoryAddress)
const docs = docsUrl(docsAddress, undefined, noDocs)

/** Search or Settings in the navigation, in the page links' look (the icon over its label in the sidebar): from the drawer the dialog opens once the drawer has closed. */
function DialogRow({
  icon,
  label,
  ariaKeys,
  open,
  afterDrawer,
}: {
  icon: string
  label: string
  ariaKeys?: string
  open: () => void
  afterDrawer: (open: () => void) => void
}) {
  // the frame's breakpoint: from 48em the row is in the sidebar, below it in the drawer
  const wide = useMediaQuery('(width >= 48em)')
  return (
    <button
      type="button"
      className="ui-nav-item"
      aria-haspopup="dialog"
      aria-keyshortcuts={ariaKeys}
      onClick={() => (wide ? open() : afterDrawer(open))}
    >
      <NavIcon name={icon} />
      <span>{label}</span>
    </button>
  )
}

/** A page of the rail: its one-word `short` label shown, the full name the link's name where it holds that word (WCAG 2.5.3), else its tooltip. */
function NavLink({
  href,
  current,
  icon,
  label,
  short = label,
}: {
  href: string
  current: boolean
  icon: string
  label: string
  short?: string | undefined
}) {
  const holds = label.toLowerCase().split(/\s+/).includes(short.toLowerCase())
  return (
    <Link
      href={href}
      className="ui-nav-item"
      aria-current={current ? 'page' : undefined}
      aria-label={holds && short !== label ? label : undefined}
      title={short === label ? undefined : label}
    >
      <NavIcon name={icon} />
      <span>{short}</span>
    </Link>
  )
}

/** Search, the pages of every section in a list named by the section with the current one marked, Install from 75em, Settings and the docs; in the drawer below 48em also Report an issue and the repository. */
function Navigation({
  route,
  afterDrawer,
  onReport,
}: {
  route: string
  /** Opens a dialog once the drawer has closed. */
  afterDrawer: (open: () => void) => void
  onReport: () => void
}) {
  const { i18n } = useLingui()
  const openSettings = useContext(SettingsDialog)
  const id = useId()
  return (
    <>
      <DialogRow
        icon="search"
        label={i18n._({ id: 'shell.search', message: 'Search' })}
        ariaKeys={shortcutAriaKeys('search')}
        open={openSiteSearch}
        afterDrawer={afterDrawer}
      />
      <Link href="/" className="ui-nav-item" aria-current={route === '/' ? 'page' : undefined}>
        <NavIcon name="/" />
        <span>{i18n._({ id: 'shellActions.home', message: 'Home' })}</span>
      </Link>
      {sections.map((section, i) => (
        <div key={section.title.id}>
          <Text
            id={`${id}-${i}`}
            size="xs"
            fw={500}
            c="dimmed"
            mt="xs"
            mb={4}
            className="nav-section-title"
          >
            {i18n._(section.title)}
          </Text>
          <ul aria-labelledby={`${id}-${i}`} className="nav-section">
            {section.pages.map((p) => (
              <li key={p.href}>
                <NavLink
                  href={p.href}
                  current={pageCoversRoute(p.href, route)}
                  icon={p.icon}
                  label={i18n._(p.label)}
                  short={'short' in p ? i18n._(p.short) : undefined}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
      <MoreTools route={route} />
      <Box visibleFrom="lg" className="install-slot">
        <InstallButton position="right" />
      </Box>
      <DialogRow
        icon="settings"
        label={i18n._({ id: 'shell.settings', message: 'Settings' })}
        open={() => openSettings()}
        afterDrawer={afterDrawer}
      />
      <Box hiddenFrom="sm">
        <ReportIssueButton url={repository} drawer onOpen={() => afterDrawer(onReport)} />
      </Box>
      {docs && (
        <a
          href={docs}
          className="ui-nav-item"
          title={i18n._({ id: 'shell.documentation', message: 'Documentation' })}
        >
          <Library size={20} aria-hidden="true" focusable="false" />
          <span>{i18n._({ id: 'shell.docs', message: 'Docs' })}</span>
        </a>
      )}
      <Box hiddenFrom="sm">
        <RepositoryLink url={sourceAddress} drawer />
      </Box>
    </>
  )
}

/** More: the tools under no section, in a menu beside the rail or below the item in the drawer. */
function MoreTools({ route }: { route: string }) {
  const { i18n } = useLingui()
  const wide = useMediaQuery('(width >= 48em)')
  return (
    <Menu position={wide ? 'right-start' : 'bottom-start'} withinPortal shadow="sm">
      <Menu.Target>
        <button
          type="button"
          className="ui-nav-item"
          aria-label={i18n._({ id: 'shell.moreTools', message: 'More tools' })}
        >
          <Ellipsis size={20} aria-hidden="true" focusable="false" />
          <span>{i18n._({ id: 'shell.more', message: 'More' })}</span>
        </button>
      </Menu.Target>
      <Menu.Dropdown>
        {moreTools.map((p) => (
          <Menu.Item
            key={p.href}
            component={Link}
            href={p.href}
            aria-current={pageCoversRoute(p.href, route) ? 'page' : undefined}
          >
            {i18n._(p.label)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}

/** Home and the section pages at the window's foot of a phone, each by its short label. */
function BottomBar({ route }: { route: string }) {
  const { i18n } = useLingui()
  return (
    <>
      <NavLink
        href="/"
        current={route === '/'}
        icon="/"
        label={i18n._({ id: 'shellActions.home', message: 'Home' })}
      />
      {sections.flatMap((section) =>
        section.pages.map((p) => (
          <NavLink
            key={p.href}
            href={p.href}
            current={pageCoversRoute(p.href, route)}
            icon={p.icon}
            label={i18n._(p.label)}
            short={'short' in p ? i18n._(p.short) : undefined}
          />
        )),
      )}
    </>
  )
}

/** Back to the open load from any other page, once the workbench has shown one in this browser. */
function BackToLoad({ route }: { route: string }) {
  const { i18n } = useLingui()
  const [name, setName] = useState<string>()
  // storage is read after mounting, and again on each page
  useEffect(() => setName(readShownLoad()), [route])
  if (!name || route === '/workbench') return null
  return (
    <Link
      href="/workbench"
      className="back-to-load"
      aria-label={i18n._({
        id: 'shell.backToLoadNamed',
        message: 'Back to load {name}',
        values: { name },
      })}
      title={name}
    >
      <ArrowLeft size={16} aria-hidden="true" />
      <span>{i18n._({ id: 'shell.backToLoad', message: 'Back to load' })}</span>
    </Link>
  )
}

/** Install, Safety, Report an issue, the repository and the theme, and the search that Search, Ctrl+K and the home page's field open. */
function BarEnd({ route, onReport }: { route: string; onReport: () => void }) {
  // each request opens the site search; the workbench opens its own (`searchHost`)
  const [searches, setSearches] = useState(0)
  const openSearch = () => {
    if (searchHost.page) return searchHost.page()
    if (route === '/workbench') searchHost.wanted = true
    else setSearches((n) => n + 1)
  }
  useEffect(() => {
    window.addEventListener(siteSearchEvent, openSearch)
    return () => window.removeEventListener(siteSearchEvent, openSearch)
  })
  useHotkeys([['mod+K', () => searchHost.page || openSearch()]], [])
  useShortcuts({ search: null, help: openShortcuts })
  // from 75em the page bar sits in the top bar before these (globals.css), so in its end slot they follow its actions in the keyboard order as on screen
  const wide = useMediaQuery('(width >= 75em)')
  const shownEnd = useBarEnd()
  const barEnd = wide ? shownEnd : null
  const topEnd = (
    <div className="top-end">
      <BackToLoad route={route} />
      {/* a slot kept while nothing is offered, so an offer moves nothing; from 75em Install is at the sidebar's foot and Safety in the page bar */}
      <Box hiddenFrom="lg" className="install-slot">
        <InstallButton position="bottom" />
      </Box>
      <Box hiddenFrom="lg">
        <SafetyBarButton iconOnly />
      </Box>
      <ReportIssueButton url={repository} onOpen={onReport} />
      <RepositoryLink url={sourceAddress} />
      <ThemeSwitch />
    </div>
  )
  return (
    <>
      {barEnd ? createPortal(topEnd, barEnd) : topEnd}
      {searches > 0 && (
        <Suspense fallback={null}>
          <SiteSearch request={searches} />
        </Suspense>
      )}
      <ShortcutsHelp />
    </>
  )
}

/** `ui`'s frame with the app's wordmark, pages and top bar actions; the page container takes the skip link's `#main`, as `main` is the frame's. */
export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute()
  const [reporting, setReporting] = useState(false)
  const report = () => setReporting(true)
  // from the drawer the dialog opens once the drawer has closed and given focus back to its button
  const afterDrawer = useRef<(() => void) | undefined>(undefined)
  return (
    <>
      <ContentSkipLink />
      <ResultsSkipLink />
      <SafetyDialog />
      <PreReleaseData />
      <ChunkReload />
      {/* the page wrapper, so the app's styles frame a list window-high and keep a document's text measure */}
      <div
        className="page-shell"
        data-width={isToolRoute(route) ? 'tool' : undefined}
        data-frame={frameRoutes.has(route) || undefined}
      >
        <AppFrame
          brand={<Brand full={route === '/'} />}
          bar={<BottomBar route={route} />}
          barHidden={route === '/workbench'}
          navigation={
            <Navigation
              route={route}
              afterDrawer={(open) => {
                afterDrawer.current = open
              }}
              onReport={report}
            />
          }
          end={<BarEnd route={route} onReport={report} />}
          onDrawerClosed={() => {
            afterDrawer.current?.()
            afterDrawer.current = undefined
          }}
        >
          <Container id="main" tabIndex={-1} size={pageWidth}>
            {children}
          </Container>
        </AppFrame>
      </div>
      {repository && (
        <ReportIssueDialog
          repository={repository}
          opened={reporting}
          onClose={() => setReporting(false)}
        />
      )}
    </>
  )
}
