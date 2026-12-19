import { AppShell } from '@astryxdesign/core/AppShell'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav'
import { HStack } from '@astryxdesign/core/Stack'
import { TopNav } from '@astryxdesign/core/TopNav'
import { useLingui } from '@lingui/react'
import { useHotkeys } from '@mantine/hooks'
import { ArrowLeft, Ellipsis, Library, Search, Settings } from 'lucide-react'
import { lazy, type ReactNode, Suspense, useContext, useEffect, useRef, useState } from 'react'
import { docsAddress, noDocs, repositoryAddress } from '@/platform/build-env.ts'
import { Brand } from '../components/brand.tsx'
import { ChunkReload } from '../components/chunk-reload.tsx'
import { InstallButton } from '../components/install-button.tsx'
import { NavIcon } from '../components/nav-icons.tsx'
import { frameRoutes } from '../components/page-shell.tsx'
import { PreReleaseData } from '../components/pre-release-data.tsx'
import { ReportIssueButton, ReportIssueDialog } from '../components/report-issue.tsx'
import { ResultsSkipLink } from '../components/results-skip-link.tsx'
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

/** Primary pages in the Tools sidebar section: Home, Workbench, Range, Session, Groups. */
const toolNavPages = [...places.slice(0, 3), sections[0].pages[1], sections[0].pages[2]]

/** Library pages in the sidebar: Database, My Locker, Range & Competition. */
const libraryNavPages = sections[1].pages

const primaryHrefs = [...toolNavPages, ...libraryNavPages].map((p) => p.href)

/** Metric or US units in one click in the top bar, keeping custom unit overrides. */
export function UnitsSwitch() {
  const { choice, choose } = useUnits()
  const { i18n } = useLingui()
  return (
    <SegmentedControl
      size="sm"
      label={i18n._({ id: 'shell.units', message: 'Units' })}
      value={choice.preset === 'us' ? 'us' : 'metric'}
      onChange={(v) =>
        choose({ preset: v === 'us' ? 'us' : 'metric-grains', overrides: choice.overrides }, { saveCustom: false })
      }
    >
      <SegmentedControlItem value="metric" label={i18n._({ id: 'shell.metric', message: 'Metric' })} />
      <SegmentedControlItem value="us" label={i18n._({ id: 'shell.us', message: 'US' })} />
    </SegmentedControl>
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
    <Button
      as={Link}
      href="/workbench"
      size="sm"
      variant="secondary"
      icon={<ArrowLeft size={16} aria-hidden="true" />}
      label={i18n._({
        id: 'shell.backToLoadNamed',
        message: 'Back to load {name}',
        values: { name },
      })}
      tooltip={name}
    >
      {i18n._({ id: 'shell.backToLoad', message: 'Back to load' })}
    </Button>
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

/** Astryx SideNav: collapsible desktop rail and automatic mobile slide-out drawer. */
function AppSideNav({ route, onReport }: { route: string; onReport: () => void }) {
  const { i18n } = useLingui()
  const openSettings = useContext(SettingsDialog)
  const isSelected = (href: string) => route === href || (pageCoversRoute(href, route) && !primaryHrefs.includes(route))

  return (
    <SideNav
      collapsible={{ defaultIsCollapsed: true }}
      topContent={
        <SideNavItem
          label={i18n._({ id: 'shell.search', message: 'Search' })}
          icon={<Search size={18} aria-hidden="true" />}
          onClick={openSiteSearch}
        />
      }
      footer={
        <>
          <SideNavItem
            label={i18n._({ id: 'shell.settings', message: 'Settings' })}
            icon={<Settings size={18} aria-hidden="true" />}
            onClick={() => openSettings()}
          />
          {docs && (
            <SideNavItem
              label={i18n._({ id: 'shell.docs', message: 'Docs' })}
              icon={<Library size={18} aria-hidden="true" />}
              href={docs}
            />
          )}
          <SideNavItem
            label={i18n._({ id: 'shell.github', message: 'GitHub' })}
            icon={<GitHubIcon />}
            href={githubUrl}
          />
          <div className="astryx-mobile-only">
            <ReportIssueButton url={repository} drawer onOpen={onReport} />
          </div>
        </>
      }
    >
      <SideNavSection title={i18n._(sections[0].title)}>
        {toolNavPages.map((p) => (
          <SideNavItem
            key={p.href}
            as={Link}
            href={p.href}
            label={i18n._(p.label)}
            icon={<NavIcon name={p.icon} size={18} />}
            isSelected={isSelected(p.href)}
          />
        ))}
      </SideNavSection>
      <SideNavSection title={i18n._(sections[1].title)}>
        {libraryNavPages.map((p) => (
          <SideNavItem
            key={p.href}
            as={Link}
            href={p.href}
            label={i18n._(p.label)}
            icon={<NavIcon name={p.icon} size={18} />}
            isSelected={isSelected(p.href)}
          />
        ))}
        <SideNavItem
          label={i18n._({ id: 'shell.more', message: 'More' })}
          icon={<Ellipsis size={18} aria-hidden="true" />}
          collapsible={{ defaultIsCollapsed: true }}
        >
          {moreTools
            .filter((p) => p.href !== '/range')
            .map((p) => (
              <SideNavItem
                key={p.href}
                as={Link}
                href={p.href}
                label={i18n._(p.label)}
                icon={<NavIcon name={p.icon} size={18} />}
                isSelected={pageCoversRoute(p.href, route)}
              />
            ))}
        </SideNavItem>
      </SideNavSection>
    </SideNav>
  )
}

/** Astryx TopNav: brand mark, Metric/US units toggle, search, safety, theme and utility icons. */
function AppTopNav({ route, onReport }: { route: string; onReport: () => void }) {
  const { i18n } = useLingui()
  const openSettings = useContext(SettingsDialog)
  const searchLabel = i18n._({ id: 'shell.search', message: 'Search' })
  const settingsLabel = i18n._({ id: 'shell.settings', message: 'Settings' })
  const githubLabel = i18n._({ id: 'shell.github', message: 'GitHub' })

  return (
    <TopNav
      label={i18n._({ id: 'shell.moreTools', message: 'More tools' })}
      heading={
        <div className="astryx-topbar-brand">
          <Brand full />
        </div>
      }
      endContent={
        <HStack gap={2} align="center">
          <BackToLoad route={route} />
          <UnitsSwitch />
          <div className="astryx-desktop-only">
            <IconButton
              size="sm"
              variant="ghost"
              label={searchLabel}
              icon={<Search size={18} aria-hidden="true" />}
              aria-keyshortcuts={shortcutAriaKeys('search')}
              onClick={openSiteSearch}
            />
          </div>
          <SafetyBarButton />
          <ThemeSwitch />
          <div className="astryx-desktop-only">
            <HStack gap={1} align="center">
              <InstallButton />
              <IconButton
                size="sm"
                variant="ghost"
                label={settingsLabel}
                icon={<Settings size={18} aria-hidden="true" />}
                onClick={() => openSettings()}
              />
              <ReportIssueButton url={repository} onOpen={onReport} />
              <IconButton
                as="a"
                href={githubUrl}
                target="_blank"
                rel="noopener"
                size="sm"
                variant="ghost"
                label={githubLabel}
                icon={<GitHubIcon />}
              />
            </HStack>
          </div>
        </HStack>
      }
    />
  )
}

/** Greenfield Astryx AppShell with TopNav (including Metric/US units toggle), collapsible SideNav and window-scrolling main content. */
export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute()
  const [reporting, setReporting] = useState(false)
  const report = () => setReporting(true)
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
      <ResultsSkipLink />
      <SafetyDialog />
      <PreReleaseData />
      <ChunkReload />
      <div ref={shell} className="page-shell" data-width={tool ? 'tool' : undefined} data-frame={framed || undefined}>
        <AppShell
          height="auto"
          variant="section"
          contentPadding={0}
          topNav={<AppTopNav route={route} onReport={report} />}
          sideNav={<AppSideNav route={route} onReport={report} />}
        >
          <div id="main" tabIndex={-1} className="astryx-shell-main" data-width={tool ? 'tool' : undefined}>
            {children}
          </div>
        </AppShell>
      </div>
      <SearchAndShortcuts route={route} />
      {repository && (
        <ReportIssueDialog repository={repository} opened={reporting} onClose={() => setReporting(false)} />
      )}
    </>
  )
}
