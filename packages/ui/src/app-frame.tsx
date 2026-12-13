'use client'

import { useLingui } from '@lingui/react'
import { AppShell, Burger, Drawer, Group } from '@mantine/core'
import { useDisclosure, useMediaQuery } from '@mantine/hooks'
import { type MouseEvent, type ReactElement, type ReactNode, type RefObject, useEffect, useRef } from 'react'

/** The props of `AppFrame`. */
export interface AppFrameProps {
  /** The product's name or mark, as a link home. */
  brand: ReactNode
  /** The main navigation's links: a rail from 48em, a drawer the menu button opens below it. */
  navigation: ReactNode
  /** The few most used links in a bar at the window's foot below 48em, beside the drawer. */
  bar?: ReactNode
  /** Leaves the bar out, for a page with a bar of its own at its foot. */
  barHidden?: boolean
  /** Actions at the end of the top bar, such as settings. */
  end?: ReactNode
  /** The account menu of a surface with accounts; the offline apps leave it out. */
  account?: ReactNode
  /** Called once the drawer has closed and given the focus back to the menu button, so a dialog that a drawer control asked for opens after it. */
  onDrawerClosed?: () => void
  /** The page, with its page bar first. */
  children: ReactNode
}

/** The frame of every app: the top bar, the main navigation and the page. */
export function AppFrame({
  brand,
  navigation,
  bar,
  barHidden = false,
  end,
  account,
  onDrawerClosed,
  children,
}: AppFrameProps): ReactElement {
  const labels = useFrameLabels()
  const { opened, toggle, close, menuButton } = useNavDrawer()
  const footer = bar !== undefined && !barHidden
  return (
    <AppShell
      layout="alt"
      header={{ height: { base: 44, sm: 0 } }}
      navbar={{ width: '6.5rem', breakpoint: 'sm', collapsed: { mobile: true } }}
      footer={{ height: { base: 54, sm: 0 }, collapsed: !footer }}
      padding="md"
    >
      <TopBar
        brand={brand}
        end={end}
        account={account}
        opened={opened}
        toggle={toggle}
        menuButton={menuButton}
        menu={labels.menu}
      />
      {/* hidden below 48em, where the top bar and drawer hold the banner and links: one banner and one main navigation in the tree at any width */}
      <DesktopRail brand={brand} navigation={navigation} label={labels.navigation} end={end} account={account} />
      {footer && <FrameBar label={labels.bar}>{bar}</FrameBar>}
      <NavDrawer
        brand={brand}
        navigation={navigation}
        opened={opened}
        close={close}
        labels={labels}
        menuButton={menuButton}
        {...(onDrawerClosed && { onClosed: onDrawerClosed })}
      />
      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  )
}

/** The full-height rail from 48em: brand, main navigation and utility footer. */
function DesktopRail({
  brand,
  navigation,
  label,
  end,
  account,
}: Pick<AppFrameProps, 'brand' | 'navigation' | 'end' | 'account'> & { label: string }): ReactElement {
  return (
    <AppShell.Navbar component="header" className="ui-rail" p={4} visibleFrom="sm">
      <div className="ui-rail-brand">{brand}</div>
      <nav aria-label={label} className="ui-rail-nav">
        {navigation}
      </nav>
      {(end !== undefined || account !== undefined) && (
        <div className="ui-rail-end">
          {end}
          {account}
        </div>
      )}
    </AppShell.Navbar>
  )
}

/** The bar at the window's foot below 48em. */
function FrameBar({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <AppShell.Footer component="nav" aria-label={label} className="ui-bar" hiddenFrom="sm">
      {children}
    </AppShell.Footer>
  )
}

/** The names of the frame's controls and landmarks in the shown language. */
function useFrameLabels() {
  const { i18n } = useLingui()
  return {
    menu: i18n._({ id: 'ui.frame.menu', message: 'Navigation' }),
    navigation: i18n._({ id: 'ui.frame.navigation', message: 'Main' }),
    close: i18n._({ id: 'ui.frame.close', message: 'Close navigation' }),
    bar: i18n._({ id: 'ui.frame.bar', message: 'Sections' }),
  }
}

/** Whether the drawer is open, closed from 48em, and the menu button that opens it. */
function useNavDrawer() {
  const [opened, { toggle, close }] = useDisclosure(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  // the drawer is only hidden from 48em: left open there, its focus trap and scroll lock would stay
  const wide = useMediaQuery('(width >= 48em)')
  useEffect(() => {
    if (wide) close()
  }, [wide, close])
  return { opened, toggle, close, menuButton }
}

/** The top bar: the menu button below 48em, the brand, and the actions at its end. */
function TopBar({
  brand,
  end,
  account,
  opened,
  toggle,
  menuButton,
  menu,
}: Pick<AppFrameProps, 'brand' | 'end' | 'account'> & {
  opened: boolean
  toggle: () => void
  menuButton: RefObject<HTMLButtonElement | null>
  menu: string
}): ReactElement {
  return (
    <AppShell.Header px="md" hiddenFrom="sm">
      <Group h="100%" wrap="nowrap" gap="sm">
        <Burger
          ref={menuButton}
          hiddenFrom="sm"
          size="sm"
          className="ui-frame-button"
          opened={opened}
          onClick={toggle}
          aria-label={menu}
          aria-expanded={opened}
        />
        {brand}
        <Group ml="auto" wrap="nowrap" gap="xs">
          {end}
          {account}
        </Group>
      </Group>
    </AppShell.Header>
  )
}

// the focus moves as Mantine's return moves it, only when lost or still in the drawer: with motion the exit ends after a user may have moved it on
function afterExit(menuButton: HTMLElement | null, content: HTMLElement | null, onClosed: () => void) {
  const active = document.activeElement
  if (!active || active === document.body || content?.contains(active)) menuButton?.focus()
  onClosed()
}

/** The main navigation below 48em, in a drawer the menu button opens. */
function NavDrawer({
  brand,
  navigation,
  opened,
  close,
  onClosed,
  menuButton,
  labels,
}: Pick<AppFrameProps, 'brand' | 'navigation'> & {
  opened: boolean
  close: () => void
  onClosed?: () => void
  menuButton: RefObject<HTMLButtonElement | null>
  labels: { menu: string; navigation: string; close: string }
}): ReactElement {
  // a followed link in the drawer (the brand's too) closes it, also when a router changes the page without a reload, and so does a control opening a dialog
  const closeOnLink = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest('a, [aria-haspopup="dialog"]')) close()
  }
  const content = useRef<HTMLDivElement>(null)
  return (
    // Mantine's drawer traps the focus, closes on Escape and gives the focus back to the menu button
    <Drawer.Root
      opened={opened}
      onClose={close}
      size="xs"
      hiddenFrom="sm"
      {...(onClosed && {
        // under reduced motion the drawer leaves before Mantine gives the focus back, and a dialog opened then would return it to the body
        onExitTransitionEnd: () => afterExit(menuButton.current, content.current, onClosed),
      })}
    >
      <Drawer.Overlay />
      {/* named as the menu button that opens it; the navigation inside keeps the landmark's name */}
      <Drawer.Content ref={content} aria-label={labels.menu} onClick={closeOnLink}>
        {/* a div: a second <header> outside the top bar would be another banner landmark */}
        <Drawer.Header component="div">
          {brand}
          <Drawer.CloseButton className="ui-frame-button" aria-label={labels.close} data-autofocus />
        </Drawer.Header>
        <Drawer.Body component="nav" aria-label={labels.navigation}>
          {navigation}
        </Drawer.Body>
      </Drawer.Content>
    </Drawer.Root>
  )
}
