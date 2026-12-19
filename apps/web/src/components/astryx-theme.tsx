import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { useComputedColorScheme } from '@mantine/core'
import type { ReactNode } from 'react'

/** Astryx's components in the scheme the app's own switch picks: as the root Theme it writes `<html data-theme>`, which the brand tokens read too. */
export function AstryxTheme({ children }: { children: ReactNode }) {
  const mode = useComputedColorScheme('light')
  return (
    <Theme theme={neutralTheme} mode={mode}>
      {children}
    </Theme>
  )
}
