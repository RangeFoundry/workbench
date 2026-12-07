import { useLingui } from '@lingui/react'
import {
  ActionIcon,
  Box,
  Button,
  Container,
  Menu,
  SegmentedControl,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core'
import { useHotkeys, useMounted } from '@mantine/hooks'
import { AppFrame } from '@rangefoundry/ui'
import { Bug, Ellipsis, Library, Moon, Ruler, Settings, Sun } from 'lucide-react'
import { lazy, type ReactNode, Suspense, useContext, useEffect, useRef, useState } from 'react'
import { docsAddress, noDocs, repositoryAddress } from '@/platform/build-env.ts'
import { Brand } from '../components/brand.tsx'
import { ChunkReload } from '../components/chunk-reload.tsx'
import { InstallButton } from '../components/install-button.tsx'
import { NavIcon } from '../components/nav-icons.tsx'
import { frameRoutes } from '../components/page-shell.tsx'
import { PreReleaseData } from '../components/pre-release-data.tsx'
import { ReportIssueDialog } from '../components/report-issue.tsx'
import { ContentSkipLink, ResultsSkipLink } from '../components/results-skip-link.tsx'
import { SafetyBarButton, SafetyDialog } from '../components/safety-dialog.tsx'
import { searchHost, siteSearchEvent } from '../components/search-host.ts'
import { SettingsDialog } from '../components/settings-dialog.ts'
import { openShortcuts, ShortcutsHelp, useShortcuts } from '../components/shortcuts.tsx'
import { useInPane, usePaneLinks } from '../components/side-pane.tsx'
import { ThemeSwitch } from '../components/theme-switch.tsx'
import { useUnits } from '../components/units-settings.tsx'
import { useRoute } from '../components/use-route.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { docsUrl } from '../lib/docs-url.ts'
import { repositoryUrl } from '../lib/repository-url.ts'
import { isToolRoute, moreTools, pageCoversRoute, places } from '../lib/sections.ts'
import { shortcutAriaKeys, shortcutLabel } from '../lib/shortcuts.ts'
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

/** The five places: the one-word `short` label shown, the full name the link's name where it holds that word (WCAG 2.5.3), else its tooltip. */
function Places({ route }: { route: string }) {
  const { i18n } = useLingui()
  return places.map((p) => {
    const label = i18n._(p.label)
    const short = p.short ? i18n._(p.short) : label
    const holds = label.toLowerCase().split(/\s+/).includes(short.toLowerCase())
    return (
      <Link
        key={p.href}
        href={p.href}
        className="ui-nav-item"
        aria-current={pageCoversRoute(p.href, route) ? 'page' : undefined}
        aria-label={holds && short !== label ? label : undefined}
        title={short === label ? undefined : label}
      >
        <NavIcon name={p.icon} />
        <span>{short}</span>
      </Link>
    )
  })
}

/** Search, labelled with its shortcut from 62em, an icon below it. */
function SearchButton({ onOpen }: { onOpen: () => void }) {
  const { i18n } = useLingui()
  const label = i18n._({ id: 'shell.search', message: 'Search' })
  return (
    <>
      <Button
        variant="default"
        className="top-search"
        visibleFrom="md"
        aria-keyshortcuts={shortcutAriaKeys('search')}
        aria-haspopup="dialog"
        leftSection={<NavIcon name="search" size={16} />}
        rightSection={<kbd className="search-keys">{shortcutLabel('search')}</kbd>}
        onClick={onOpen}
      >
        {label}
      </Button>
      <ActionIcon
        variant="default"
        hiddenFrom="md"
        aria-label={label}
        aria-keyshortcuts={shortcutAriaKeys('search')}
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        <NavIcon name="search" />
      </ActionIcon>
    </>
  )
}

/** Metric or US units in one click; a metric preset other than the common one stays as it is. */
function UnitsSwitch() {
  const { choice, choose } = useUnits()
  const { i18n } = useLingui()
  const us = choice.preset === 'us'
  return (
    <SegmentedControl
      size="xs"
      className="units-switch"
      visibleFrom="sm"
      aria-label={i18n._({ id: 'shell.units', message: 'Units' })}
      value={us ? 'us' : 'metric'}
      onChange={(v) => choose({ preset: v === 'us' ? 'us' : 'metric-grains', overrides: {} })}
      data={[
        { value: 'metric', label: i18n._({ id: 'shell.metric', message: 'Metric' }) },
        { value: 'us', label: i18n._({ id: 'shell.us', message: 'US' }) },
      ]}
    />
  )
}

/** Settings from 48em; on a phone it is in More. */
function SettingsButton() {
  const { i18n } = useLingui()
  const openSettings = useContext(SettingsDialog)
  const label = i18n._({ id: 'shell.settings', message: 'Settings' })
  return (
    <ActionIcon
      variant="default"
      visibleFrom="sm"
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      onClick={() => openSettings()}
    >
      <Settings size={20} aria-hidden="true" />
    </ActionIcon>
  )
}

/** The rest: the tools under no place, the docs and Report an issue; on a phone also Settings, the theme and the units, which have no room in its bar. */
function MoreMenu({ route, onReport }: { route: string; onReport: () => void }) {
  const { i18n } = useLingui()
  const openSettings = useContext(SettingsDialog)
  const { setColorScheme } = useMantineColorScheme()
  const computed = useComputedColorScheme('light')
  const dark = useMounted() && computed === 'dark'
  const { choice, choose } = useUnits()
  const target = useRef<HTMLButtonElement>(null)
  // a dialog opened from an item returns the focus to More, not to the item gone with the menu
  const fromMore = (open: () => void) => () => {
    target.current?.focus()
    open()
  }
  return (
    <Menu position="bottom-end" withinPortal shadow="sm">
      <Menu.Target>
        <ActionIcon
          ref={target}
          variant="default"
          aria-label={i18n._({ id: 'shell.more', message: 'More' })}
        >
          <Ellipsis size={20} aria-hidden="true" />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{i18n._({ id: 'shell.moreTools', message: 'More tools' })}</Menu.Label>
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
        <Menu.Item component={Link} href="/session">
          {i18n._({ id: 'page.session', message: 'Session summary' })}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          hiddenFrom="sm"
          leftSection={<Settings size={16} aria-hidden="true" />}
          aria-haspopup="dialog"
          onClick={fromMore(() => openSettings())}
        >
          {i18n._({ id: 'shell.settings', message: 'Settings' })}
        </Menu.Item>
        <Menu.Item
          hiddenFrom="sm"
          leftSection={<Ruler size={16} aria-hidden="true" />}
          onClick={() =>
            choose({ preset: choice.preset === 'us' ? 'metric-grains' : 'us', overrides: {} })
          }
        >
          {choice.preset === 'us'
            ? i18n._({ id: 'shell.toMetric', message: 'Metric units' })
            : i18n._({ id: 'shell.toUs', message: 'US units' })}
        </Menu.Item>
        <Menu.Item
          hiddenFrom="sm"
          leftSection={
            dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />
          }
          onClick={() => setColorScheme(dark ? 'light' : 'dark')}
        >
          {dark
            ? i18n._({ id: 'shell.lightTheme', message: 'Light theme' })
            : i18n._({ id: 'themeSwitch.dark', message: 'Dark theme' })}
        </Menu.Item>
        {docs && (
          <Menu.Item
            component="a"
            href={docs}
            leftSection={<Library size={16} aria-hidden="true" />}
          >
            {i18n._({ id: 'shell.documentation', message: 'Documentation' })}
          </Menu.Item>
        )}
        {repository && (
          <Menu.Item
            leftSection={<Bug size={16} aria-hidden="true" />}
            aria-haspopup="dialog"
            onClick={fromMore(onReport)}
          >
            {i18n._({ id: 'reportIssue.title', message: 'Report an issue' })}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  )
}

/** Search, the units, Install, Safety, the theme, Settings and More, and the search that Search, Ctrl+K and the home page's field open. */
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
  return (
    <>
      <div className="top-end">
        <SearchButton onOpen={openSearch} />
        <UnitsSwitch />
        <InstallButton />
        <Box hiddenFrom="lg">
          <SafetyBarButton iconOnly />
        </Box>
        <Box visibleFrom="lg">
          <SafetyBarButton />
        </Box>
        <Box visibleFrom="sm">
          <ThemeSwitch />
        </Box>
        <SettingsButton />
        <MoreMenu route={route} onReport={onReport} />
      </div>
      {searches > 0 && (
        <Suspense fallback={null}>
          <SiteSearch request={searches} />
        </Suspense>
      )}
      <ShortcutsHelp />
    </>
  )
}

/** `ui`'s frame with the app's wordmark, places and top bar actions; the page container takes the skip link's `#main`, as `main` is the frame's. */
export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute()
  const [reporting, setReporting] = useState(false)
  const inPane = useInPane()
  usePaneLinks(inPane)
  // beside a load the page is all there is: the frame around it is the workbench's
  if (inPane)
    return (
      <div className="page-shell" data-pane="">
        <main>
          <Container id="main" tabIndex={-1} size={pageWidth}>
            {children}
          </Container>
        </main>
      </div>
    )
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
          navigation={<Places route={route} />}
          end={<BarEnd route={route} onReport={() => setReporting(true)} />}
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
