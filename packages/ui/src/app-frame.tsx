'use client'

import { useLingui } from '@lingui/react'
import { AppShell, Group } from '@mantine/core'
import type { ReactElement, ReactNode } from 'react'

/** The props of `AppFrame`. */
export interface AppFrameProps {
  /** The product's name or mark, as a link home. */
  brand: ReactNode
  /** The main places: links in the top bar from 48em, in a bar at the window's foot below it. */
  navigation: ReactNode
  /** Leaves the foot bar out, for a page with a bar of its own at its foot. */
  barHidden?: boolean
  /** Actions at the end of the top bar, such as search and settings. */
  end?: ReactNode
  /** The account menu of a surface with accounts; the offline apps leave it out. */
  account?: ReactNode
  /** The page, with its page bar first. */
  children: ReactNode
}

/** The frame of every app: a top bar of 40 px (44 px on a phone) with the main places, a bar of them at a phone's foot, and the page. */
export function AppFrame({
  brand,
  navigation,
  barHidden = false,
  end,
  account,
  children,
}: AppFrameProps): ReactElement {
  const { i18n } = useLingui()
  const label = i18n._({ id: 'ui.frame.navigation', message: 'Main' })
  return (
    <AppShell
      // ui.css sets the height: 44 px on a phone, 40 px from 48em, 48 px there under a coarse pointer
      header={{ height: 'var(--ui-top-height)' }}
      footer={{ height: { base: 54, sm: 0 }, collapsed: barHidden }}
      padding="md"
    >
      <AppShell.Header px="md">
        <Group h="100%" wrap="nowrap" gap="sm">
          {brand}
          {/* one main navigation in the tree at any width: here from 48em, at the foot below it */}
          <Group
            component="nav"
            aria-label={label}
            className="ui-top-nav"
            visibleFrom="sm"
            gap={0}
            wrap="nowrap"
          >
            {navigation}
          </Group>
          <Group ml="auto" wrap="nowrap" gap="xs">
            {end}
            {account}
          </Group>
        </Group>
      </AppShell.Header>
      {!barHidden && (
        <AppShell.Footer component="nav" aria-label={label} className="ui-bar" hiddenFrom="sm">
          {navigation}
        </AppShell.Footer>
      )}
      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  )
}
