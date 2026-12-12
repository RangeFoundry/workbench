import { useLingui } from '@lingui/react'
import { ActionIcon, useComputedColorScheme, useMantineColorScheme } from '@mantine/core'
import { useMounted } from '@mantine/hooks'
import { Moon, Sun } from 'lucide-react'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/theme-switch.json' with { type: 'json' }

loadEnglish(englishMessages)

const label = /*i18n*/ { id: 'themeSwitch.dark', message: 'Dark theme' }
const shortLabel = /*i18n*/ { id: 'themeSwitch.short', message: 'Dark' }

/** Two-state light/dark switch; Mantine's light/dark-hidden classes pick the icon, so it is right before hydration. */
export function ThemeSwitch({ nav }: { nav?: boolean }) {
  const { setColorScheme } = useMantineColorScheme()
  const { i18n } = useLingui()
  const computed = useComputedColorScheme('light')
  // hydration keeps the server's attributes, so the stored scheme applies only after mounting
  const dark = useMounted() && computed === 'dark'
  if (nav)
    return (
      <button
        type="button"
        className="ui-nav-item"
        aria-label={i18n._(label)}
        aria-pressed={dark}
        title={i18n._(label)}
        onClick={() => setColorScheme(dark ? 'light' : 'dark')}
      >
        <Sun size={20} className="mantine-dark-hidden" aria-hidden="true" focusable="false" />
        <Moon size={20} className="mantine-light-hidden" aria-hidden="true" focusable="false" />
        <span>{i18n._(shortLabel)}</span>
      </button>
    )
  return (
    <ActionIcon
      variant="default"
      aria-label={i18n._(label)}
      aria-pressed={dark}
      title={i18n._(label)}
      onClick={() => setColorScheme(dark ? 'light' : 'dark')}
    >
      <Sun size={20} className="mantine-dark-hidden" aria-hidden="true" />
      <Moon size={20} className="mantine-light-hidden" aria-hidden="true" />
    </ActionIcon>
  )
}
