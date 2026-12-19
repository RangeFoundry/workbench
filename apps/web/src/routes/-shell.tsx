import { SegmentedControl as AstryxSegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { useLingui } from '@lingui/react'
import { ActionIcon, Box, Container, NavLink as MantineNavLink, Menu, Tooltip } from '@mantine/core'
import { useHotkeys, useMediaQuery } from '@mantine/hooks'
import { AppFrame } from '@rangefoundry/ui'
import { ArrowLeft, Ellipsis, Library } from 'lucide-react'
import { lazy, type ReactNode, Suspense, useContext, useEffect, useRef, useState } from 'react'
import { docsAddress, noDocs, repositoryAddress } from '@/platform/build-env.ts'
import { Brand } from '../components/brand.tsx'
import { ChunkReload } from '../components/chunk-reload.tsx'
import { InstallButton } from '../components/install-button.tsx'
import { NavIcon } from '../components/nav-icons.tsx'
import { frameRoutes } from '../components/page-shell.tsx'
import { PreReleaseData } from '../components/pre-release-data.tsx'
import { ReportIssueButton, ReportIssueDialog } from '../components/report-issue.tsx'
import { ContentSkipLink, ResultsSkipLink } from '../components/results-skip-link.tsx'
import { SafetyBarButton, SafetyDialog } from '../components/safety-dialog.tsx'
import { openSiteSearch, searchHost, siteSearchEvent } from '../components/search-host.ts'
import { SettingsDialog } from '../components/settings-dialog.ts'
import { openShortcuts, ShortcutsHelp, useShortcuts } from '../components/shortcuts.tsx'
import { ThemeSwitch } from '../components/theme-switch.tsx'
import { useUnits } from '../components/units-settings.tsx'
import { useRoute } from '../components/use-route.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { docsUrl } from '../lib/docs-url.ts'
import { readShownLoad } from '../lib/open-loads.ts'
import { repositoryUrl } from '../lib/repository-url.ts'
import { isToolRoute, moreTools, pageCoversRoute, places, sections } from '../lib/sections.ts'
import { shortcutAriaKeys } from '../lib/shortcuts.ts'
import { pageWidth } from '../lib/theme.ts'
import sectionsEnglish from '../locales/en/lib/sections.json' with { type: 'json' }
import englishMessages from '../locales/en/routes/-shell.json' with { type: 'json' }
import Link from '../platform/link.tsx'

loadEnglish(englishMessages, sectionsEnglish)

// the search loads on its first use, so pages ship without it
const SiteSearch = lazy(() => import('../components/site-search.tsx').then((m) => ({ default: m.SiteSearch })))

// no link without them
const repository = repositoryUrl(repositoryAddress)
const githubUrl = repository ?? 'https://github.com/RangeFoundry/workbench'
const docs = docsUrl(docsAddress, undefined, noDocs)

/** GitHub Octocat mark linking to the source repository. */
function GitHubIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.09.73-.28.73-.55v-1.84c-3.03.64-3.67-1.46-3.67-1.46-.55-1.29-1.28-1.65-1.28-1.65-.92-.65.1-.65.1-.65 1.1 0 1.73 1.1 1.73 1.1.92 1.65 2.57 1.2 3.21.92a2 2 0 0 1 .64-1.47c-2.47-.27-5.04-1.19-5.04-5.5 0-1.1.46-2.1 1.2-2.84a3.76 3.76 0 0 1 0-2.93s.91-.28 3.11 1.1c1.8-.49 3.7-.49 5.5 0 2.1-1.38 3.02-1.1 3.02-1.1a3.76 3.76 0 0 1 0 2.93c.83.74 1.2 1.74 1.2 2.94 0 4.21-2.57 5.13-5.04 5.4.45.37.82.92.82 2.02v3.03c0 .27.1.64.73.55A11 11 0 0 0 12 1.27" />
    </svg>
  )
}

/** Repository link: icon button in the top bar from 48em, labeled row in the mobile drawer. */
function GitHubLink({ drawer }: { drawer?: boolean }) {
  const { i18n } = useLingui()
  const label = i18n._({ id: 'shell.github', message: 'GitHub' })
  if (drawer)
    return (
      <MantineNavLink
        component="a"
        href={githubUrl}
        target="_blank"
        rel="noopener"
        label={label}
        leftSection={<GitHubIcon />}
      />
    )
  return (
    <Tooltip label={label}>
      <ActionIcon
        component="a"
        href={githubUrl}
        target="_blank"
        rel="noopener"
        variant="default"
        visibleFrom="sm"
        aria-label={label}
        className="github-link"
      >
        <GitHubIcon />
      </ActionIcon>
    </Tooltip>
  )
}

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
  const ref = useRef<HTMLAnchorElement>(null)
  // sync aria-current after SPA _shell.html hydration, where React keeps mismatched host attributes
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (current) el.setAttribute('aria-current', 'page')
    else el.removeAttribute('aria-current')
  }, [current])
  const holds = label.toLowerCase().split(/\s+/).includes(short.toLowerCase())
  return (
    <Link
      ref={ref}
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

/** The rail's pages: the five places, with Session summary one click away beside Range, then My Locker. */
const railPages = [
  ...places.flatMap((p) => (p.href === '/range' ? [p, sections[0].pages[1]] : [p])),
  sections[1].pages[1],
]
const railHrefs = railPages.map((p) => p.href)
const rangePage = sections[1].pages[2]

/** Metric or US units in one click using Astryx SegmentedControl, keeping custom unit overrides. */
export function UnitsSwitch({ className }: { className?: string | undefined }) {
  const { choice, choose } = useUnits()
  const { i18n } = useLingui()
  return (
    <div className={className ?? 'rail-units'}>
      <AstryxSegmentedControl
        size="sm"
        layout="hug"
        label={i18n._({ id: 'shell.units', message: 'Units' })}
        value={choice.preset === 'us' ? 'us' : 'metric'}
        onChange={(v) =>
          choose({ preset: v === 'us' ? 'us' : 'metric-grains', overrides: choice.overrides }, { saveCustom: false })
        }
      >
        <SegmentedControlItem value="metric" label={i18n._({ id: 'shell.metric', message: 'Metric' })} />
        <SegmentedControlItem value="us" label={i18n._({ id: 'shell.us', message: 'US' })} />
      </AstryxSegmentedControl>
    </div>
  )
}

/** Search, the places with the current one marked, More, the units, Install, Settings and the docs; in the drawer below 48em also Report an issue. */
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
  return (
    <>
      <DialogRow
        icon="search"
        label={i18n._({ id: 'shell.search', message: 'Search' })}
        ariaKeys={shortcutAriaKeys('search')}
        open={openSiteSearch}
        afterDrawer={afterDrawer}
      />
      <ul className="nav-section">
        {railPages.map((p) => (
          <li key={p.href}>
            <NavLink
              href={p.href}
              // a page with its own rail item is only its own: Range covers the session summary only in the phone bar
              current={route === p.href || (pageCoversRoute(p.href, route) && !railHrefs.includes(route))}
              icon={p.icon}
              label={i18n._(p.label)}
              short={p.short ? i18n._(p.short) : undefined}
            />
          </li>
        ))}
      </ul>
      <MoreTools route={route} />
      <UnitsSwitch />
      {/* on a phone the header has it: in the drawer its hint would close the drawer */}
      <Box visibleFrom="sm">
        <InstallButton rail />
      </Box>
      <DialogRow
        icon="settings"
        label={i18n._({ id: 'shell.settings', message: 'Settings' })}
        open={() => openSettings()}
        afterDrawer={afterDrawer}
      />
      <ThemeSwitch nav />
      <Box hiddenFrom="sm">
        <ReportIssueButton url={repository} drawer onOpen={() => afterDrawer(onReport)} />
        <GitHubLink drawer />
      </Box>
      {docs && (
        <a href={docs} className="ui-nav-item" title={i18n._({ id: 'shell.documentation', message: 'Documentation' })}>
          <Library size={20} aria-hidden="true" focusable="false" />
          <span>{i18n._({ id: 'shell.docs', message: 'Docs' })}</span>
        </a>
      )}
    </>
  )
}

/** More: Range & Competition, then the tools under no section, in a menu beside the rail or below the item in the drawer. */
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
        <Menu.Item
          component={Link}
          href={rangePage.href}
          aria-current={pageCoversRoute(rangePage.href, route) ? 'page' : undefined}
        >
          {i18n._(rangePage.label)}
        </Menu.Item>
        <Menu.Divider />
        {moreTools
          .filter((p) => p.href !== '/range')
          .map((p) => (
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

/** The five places at the window's foot of a phone, each by its short label. */
function BottomBar({ route }: { route: string }) {
  const { i18n } = useLingui()
  return places.map((p) => (
    <NavLink
      key={p.href}
      href={p.href}
      current={pageCoversRoute(p.href, route)}
      icon={p.icon}
      label={i18n._(p.label)}
      short={p.short ? i18n._(p.short) : undefined}
    />
  ))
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

/** Global site search and keyboard shortcut help, mounted once for the shell. */
function SearchAndShortcuts({ route }: { route: string }) {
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
  return (
    <>
      {searches > 0 && (
        <Suspense fallback={null}>
          <SiteSearch request={searches} />
        </Suspense>
      )}
      <ShortcutsHelp />
    </>
  )
}

/** Utility actions in the mobile top bar below 48em and in the rail footer from 48em. */
function FrameEnd({ route, onReport }: { route: string; onReport: () => void }) {
  return (
    <div className="top-end">
      <BackToLoad route={route} />
      {/* from 48em Install is in the rail */}
      <Box hiddenFrom="sm">
        <InstallButton />
      </Box>
      <SafetyBarButton />
      <Box className="rail-meta-icons" visibleFrom="sm">
        <ReportIssueButton url={repository} onOpen={onReport} />
        <GitHubLink />
      </Box>
    </div>
  )
}

/** `ui`'s frame with the app's wordmark, pages and top bar actions; the page container takes the skip link's `#main`, as `main` is the frame's. */
export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute()
  const [reporting, setReporting] = useState(false)
  const report = () => setReporting(true)
  // from the drawer the dialog opens once the drawer has closed and given focus back to its button
  const afterDrawer = useRef<(() => void) | undefined>(undefined)
  const shell = useRef<HTMLDivElement>(null)
  const tool = isToolRoute(route)
  const framed = frameRoutes.has(route)
  // sync data-frame and data-width after SPA _shell.html hydration, where React keeps mismatched host attributes
  useEffect(() => {
    const el = shell.current
    if (!el) return
    if (tool) el.setAttribute('data-width', 'tool')
    else el.removeAttribute('data-width')
    if (framed) el.setAttribute('data-frame', 'true')
    else el.removeAttribute('data-frame')
  }, [tool, framed])
  return (
    <>
      <ContentSkipLink />
      <ResultsSkipLink />
      <SafetyDialog />
      <PreReleaseData />
      <ChunkReload />
      {/* the page wrapper, so the app's styles frame a list window-high and keep a document's text measure */}
      <div ref={shell} className="page-shell" data-width={tool ? 'tool' : undefined} data-frame={framed || undefined}>
        <AppFrame
          brand={<Brand full={route === '/'} />}
          bar={<BottomBar route={route} />}
          navigation={
            <Navigation
              route={route}
              afterDrawer={(open) => {
                afterDrawer.current = open
              }}
              onReport={report}
            />
          }
          end={<FrameEnd route={route} onReport={report} />}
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
      <SearchAndShortcuts route={route} />
      {repository && (
        <ReportIssueDialog repository={repository} opened={reporting} onClose={() => setReporting(false)} />
      )}
    </>
  )
}
