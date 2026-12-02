import { useLingui } from '@lingui/react'
import {
  ActionIcon,
  Anchor,
  AppShellHeader,
  AppShellNavbar,
  AppShellSection,
  Badge,
  Box,
  Burger,
  Divider,
  Drawer,
  Group,
  NavLink,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { useDisclosure, useHotkeys, useMediaQuery } from '@mantine/hooks'
import { useContext, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { docsAddress, noDocs, repositoryAddress, sourceAddress } from '@/platform/build-env.ts'
import dynamic from '@/platform/dynamic.tsx'
import Image from '@/platform/image.tsx'
import Link from '@/platform/link.tsx'
import dark from '../assets/ballistics-dark.svg'
import light from '../assets/ballistics-light.svg'
import { loadEnglish } from '../i18n/lingui.ts'
import { alphaNote } from '../lib/alpha.ts'
import { docsUrl } from '../lib/docs-url.ts'
import { repositoryUrl } from '../lib/repository-url.ts'
import { pageCoversRoute, sections } from '../lib/sections.ts'
import { shortcutAriaKeys } from '../lib/shortcuts.ts'
import englishMessages from '../locales/en/components/site-header.json' with { type: 'json' }
import alphaEnglish from '../locales/en/lib/alpha.json' with { type: 'json' }
import sectionsEnglish from '../locales/en/lib/sections.json' with { type: 'json' }
import { useBarEnd } from './bar-end.ts'
import { DocsLink } from './docs-link.tsx'
import { InstallButton } from './install-button.tsx'
import { NavIcon } from './nav-icons.tsx'
import { ReportIssueButton, ReportIssueDialog } from './report-issue.tsx'
import { RepositoryLink } from './repository-link.tsx'
import { SafetyBarButton } from './safety-dialog.tsx'
import { searchHost, siteSearchEvent } from './search-host.ts'
import { SettingsDialog } from './settings-dialog.ts'
import { openShortcuts, ShortcutsHelp, useShortcuts } from './shortcuts.tsx'
import { ThemeSwitch } from './theme-switch.tsx'
import { useRoute } from './use-route.ts'

loadEnglish(englishMessages, alphaEnglish, sectionsEnglish)

const navigationLabel = /*i18n*/ { id: 'shell.navigation', message: 'Navigation' }
const mainLabel = /*i18n*/ { id: 'shell.main', message: 'Main' }
const searchLabel = /*i18n*/ { id: 'shell.search', message: 'Search' }
const settingsLabel = /*i18n*/ { id: 'shell.settings', message: 'Settings' }

// the search loads on its first use, so pages ship without it
const SiteSearch = dynamic(() => import('./site-search.tsx').then((m) => m.SiteSearch))

const name = 'RangeFoundry Workbench'

// no link without it
const repository = repositoryUrl(repositoryAddress)
const docs = docsUrl(docsAddress, undefined, noDocs)

type Section = (typeof sections)[number]

/** The theme's wordmark picked by CSS before hydration as in `ThemeSwitch`, the alpha badge laid over its foot so it takes no room in the bar (globals.css); `full` shows the whole wordmark, else its mark. */
export function Brand({ onClick, full }: { onClick?: () => void; full?: boolean }) {
  const note = useId()
  const { i18n } = useLingui()
  return (
    <>
      <Tooltip label={i18n._(alphaNote)} position="bottom-start" transitionProps={{ duration: 0 }}>
        <Anchor
          component={Link}
          href="/"
          display="flex"
          {...(onClick && { onClick })}
          className={full ? 'brand brand-full' : 'brand'}
          aria-describedby={note}
        >
          <Image src={light} alt={name} width={113} height={40} className="mantine-dark-hidden" />
          <Image src={dark} alt={name} width={113} height={40} className="mantine-light-hidden" />
          <Badge component="span" size="xs" variant="filled" className="alpha-badge">
            Alpha
          </Badge>
        </Anchor>
      </Tooltip>
      {/* the tooltip renders only while open: screen readers get the note from here */}
      <span id={note} className="visually-hidden">
        {i18n._(alphaNote)}
      </span>
    </>
  )
}

/** A page link: in the sidebar (`rail`) an icon button whose tooltip, by pointer and keyboard, gives the label that stays its name; in the phone drawer a Mantine `NavLink` with its icon and label. */
function PageLink({
  href,
  label,
  route,
  rail,
  onOpen,
  onNavigate,
  hint,
  icon: iconName = href,
}: {
  /** The page, or the icon's name for a button (`settings`, `search`). */
  href: string
  label: string
  route: string
  rail: boolean
  /** A button opening a dialog over the page (Settings, Search) instead of a link to `href`. */
  onOpen?: (() => void) | undefined
  /** Called when the link is followed (the drawer closes). */
  onNavigate?: (() => void) | undefined
  /** The key in the rail's tooltip (Ctrl K). */
  hint?: string
  /** The icon's name when it is not `href`. */
  icon?: string
}) {
  const current = !onOpen && pageCoversRoute(href, route)
  const icon = <NavIcon name={iconName} />
  // the same look either way: a link to `href`, or a button opening the dialog
  const root = (props: object) =>
    onOpen ? (
      <button type="button" {...props} onClick={onOpen} aria-haspopup="dialog" />
    ) : (
      <Link {...props} href={href} {...(onNavigate && { onClick: onNavigate })} />
    )
  if (!rail)
    return (
      <NavLink
        renderRoot={root}
        label={label}
        leftSection={icon}
        active={current}
        aria-current={current ? 'page' : undefined}
      />
    )
  return (
    <Tooltip
      label={hint ? `${label} (${hint})` : label}
      position="right"
      transitionProps={{ duration: 0 }}
    >
      <ActionIcon
        renderRoot={root}
        size="xl"
        variant={current ? 'light' : 'subtle'}
        {...(!current && { color: 'gray' })}
        aria-label={label}
        aria-current={current ? 'page' : undefined}
        aria-keyshortcuts={hint && shortcutAriaKeys('search')}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  )
}

/** A section's links under its label; in the sidebar's rail the label is left to screen readers. */
function SectionLinks({
  section,
  route,
  rail,
  onNavigate,
}: {
  section: Section
  route: string
  rail: boolean
  onNavigate?: (() => void) | undefined
}) {
  // the sidebar stays in the document beside the drawer: ids of their own
  const id = useId()
  const { i18n } = useLingui()
  return (
    <div>
      <Text
        id={id}
        size="xs"
        fw={500}
        c="dimmed"
        mb={4}
        className={rail ? 'visually-hidden' : undefined}
      >
        {i18n._(section.title)}
      </Text>
      <Stack
        component="ul"
        aria-labelledby={id}
        gap={0}
        m={0}
        p={0}
        align={rail ? 'center' : 'stretch'}
        style={{ listStyle: 'none' }}
      >
        {section.pages.map((p) => (
          <li key={p.href}>
            <PageLink
              href={p.href}
              label={i18n._(p.label)}
              icon={p.icon}
              route={route}
              rail={rail}
              onNavigate={onNavigate}
            />
          </li>
        ))}
      </Stack>
    </div>
  )
}

/** Settings and Search open as dialogs over the page, so the page and its inputs stay, and Ctrl+K opens Search on every page; the rail follows Mantine UI's NavbarMinimal. */
export function SiteHeader() {
  const route = useRoute()
  const { i18n } = useLingui()
  const [opened, { toggle, close }] = useDisclosure(false)
  // the drawer is only hidden by CSS from 75em: left open, its scroll lock and focus trap would stay
  const wide = useMediaQuery('(width >= 75em)')
  useEffect(() => {
    if (wide) close()
  }, [wide, close])
  const openSettings = useContext(SettingsDialog)
  const [reporting, setReporting] = useState(false)
  // each request opens the site search; the workbench opens its own (`searchHost`)
  const [searches, setSearches] = useState(0)
  const openSearch = () => {
    if (searchHost.page) return searchHost.page()
    // the page is still hydrating after the header: its own search opens once it has mounted
    if (route === '/workbench') searchHost.wanted = true
    else setSearches((n) => n + 1)
  }
  // the page's own search field (home)
  useEffect(() => {
    window.addEventListener(siteSearchEvent, openSearch)
    return () => window.removeEventListener(siteSearchEvent, openSearch)
  })
  // also from a field, as the workbench's; there its own search takes the keys
  useHotkeys([['mod+K', () => searchHost.page || openSearch()]], [])
  // Ctrl+K is bound above, also inside a dialog
  useShortcuts({ search: null, help: openShortcuts })
  // from the drawer a dialog opens once the drawer has closed and given focus back to its button
  const afterDrawer = useRef<(() => void) | undefined>(undefined)
  const fromDrawer = (then: () => void) => () => {
    afterDrawer.current = then
    close()
  }
  // from 75em the page bar sits in the top bar before these (globals.css), so in its end slot they follow its actions in the keyboard order as on screen
  const shownEnd = useBarEnd()
  const barEnd = wide ? shownEnd : null
  const topEnd = (
    <div className="top-end">
      {/* a slot kept while nothing is offered, so an offer moves nothing; from 75em Install is at the sidebar's foot, which leaves the page bar its width */}
      <Box hiddenFrom="lg" className="install-slot">
        <InstallButton position="bottom" />
      </Box>
      <Box hiddenFrom="lg">
        <SafetyBarButton iconOnly />
      </Box>
      <ReportIssueButton url={repository} onOpen={() => setReporting(true)} />
      <RepositoryLink url={sourceAddress} />
      <ThemeSwitch />
    </div>
  )
  return (
    <>
      <AppShellHeader px="md">
        <Group h="100%" wrap="nowrap">
          {/* the box is the size plus spacing xs: 28 gives the bar's 36 px */}
          <Burger
            hiddenFrom="lg"
            size={28}
            opened={opened}
            onClick={toggle}
            aria-label={i18n._(navigationLabel)}
            aria-expanded={opened}
          />
          <Brand full={route === '/'} />
          {/* from 75em the page bar sits between the wordmark and these (globals.css) */}
          {barEnd ? createPortal(topEnd, barEnd) : topEnd}
        </Group>
      </AppShellHeader>
      <AppShellNavbar component="div" visibleFrom="lg" p="sm" className="sidebar">
        {/* hidden below 75em, so one navigation "Main" is in the tree at any width; the foot (Install, Settings) sits outside the box of scrolling links, so it stays in view and nothing pressed at the box's edge makes it scroll (globals.css) */}
        <AppShellSection grow component="nav" aria-label={i18n._(mainLabel)} className="rail">
          <Stack gap="xs" className="rail-links">
            <Stack gap={0} align="center">
              <PageLink
                href="search"
                label={i18n._(searchLabel)}
                route={route}
                rail
                onOpen={openSearch}
                hint="Ctrl K"
              />
            </Stack>
            {sections.map((s) => (
              <SectionLinks key={s.title.id} section={s} route={route} rail />
            ))}
          </Stack>
          <Stack gap="xs" align="center" pt="sm" className="rail-foot">
            <Divider w="100%" />
            {/* a kept slot, so an offer moves nothing */}
            <div className="install-slot">
              <InstallButton position="right" />
            </div>
            <PageLink
              href="settings"
              label={i18n._(settingsLabel)}
              route={route}
              rail
              onOpen={() => openSettings()}
            />
            <DocsLink url={docs} />
          </Stack>
        </AppShellSection>
      </AppShellNavbar>
      <Drawer.Root
        opened={opened}
        onClose={close}
        size="xs"
        hiddenFrom="lg"
        onExitTransitionEnd={() => {
          afterDrawer.current?.()
          afterDrawer.current = undefined
        }}
      >
        <Drawer.Overlay />
        {/* named by its own label: the wordmark's alpha badge and note would join a title's name */}
        <Drawer.Content aria-label={i18n._(navigationLabel)}>
          {/* a div: a second <header> outside the page header would be another banner landmark */}
          <Drawer.Header component="div">
            <Brand onClick={close} />
            {/* focus starts here: on the wordmark it would open the alpha tooltip over the links */}
            <Drawer.CloseButton
              aria-label={i18n._({ id: 'shell.closeNavigation', message: 'Close navigation' })}
              data-autofocus
            />
          </Drawer.Header>
          <Drawer.Body>
            {/* the sidebar's list with the current page marked, rows 44 px high */}
            <Stack component="nav" aria-label={i18n._(mainLabel)} gap="md" className="drawer-nav">
              <PageLink
                href="search"
                label={i18n._(searchLabel)}
                route={route}
                rail={false}
                onOpen={fromDrawer(openSearch)}
              />
              {sections.map((s) => (
                <SectionLinks
                  key={s.title.id}
                  section={s}
                  route={route}
                  rail={false}
                  onNavigate={close}
                />
              ))}
              <Divider />
              <PageLink
                href="settings"
                label={i18n._(settingsLabel)}
                route={route}
                rail={false}
                onOpen={fromDrawer(() => openSettings())}
              />
              <ReportIssueButton
                url={repository}
                drawer
                onOpen={fromDrawer(() => setReporting(true))}
              />
              <DocsLink url={docs} drawer />
              <RepositoryLink url={sourceAddress} drawer />
            </Stack>
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Root>
      {repository && (
        <ReportIssueDialog
          repository={repository}
          opened={reporting}
          onClose={() => setReporting(false)}
        />
      )}
      {searches > 0 && <SiteSearch request={searches} />}
      <ShortcutsHelp />
    </>
  )
}
