import { Theme as AstryxTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { localStorageColorSchemeManager, mantineHtmlProps, useComputedColorScheme } from '@mantine/core'
import { colors } from '@rangefoundry/brand'
import albertSans from '@rangefoundry/brand/fonts/albert-sans-latin-wght-normal.woff2?url'
import { UiProvider } from '@rangefoundry/ui'
import uiCss from '@rangefoundry/ui/ui.css?url'
import { createRootRoute, HeadContent, Outlet, Scripts, useRouter, useRouterState } from '@tanstack/react-router'
import { LucideProvider } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { ConfirmHost } from '../components/confirm.tsx'
import { SettingsDialogProvider } from '../components/providers.tsx'
import { UnitsProvider } from '../components/units-settings.tsx'
import { startLanguage, useTranslation } from '../i18n/language.ts'
import { linguiOf } from '../i18n/lingui.ts'
import { decimalMark } from '../i18n/number.ts'
import { colorSchemeKey, colorSchemeScript, iconDefaults } from '../lib/theme.ts'
import { uiFont } from '../platform/fonts/ui.ts'
import { registerServiceWorker } from '../platform/service-worker.ts'
import appCss from '../styles.css?url'
import { AppError } from './-error.tsx'
import { Shell } from './-shell.tsx'
import { socialImage } from './-social-image.ts'

const colorSchemeManager = localStorageColorSchemeManager({ key: colorSchemeKey })

// Vite's base with its trailing slash: / or /workbench/
const base = import.meta.env.BASE_URL

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'RangeFoundry Workbench' },
      {
        name: 'description',
        content: 'A ballistics database with interior and exterior ballistics simulations.',
      },
      // the window bar of the installed app follows the system theme (--surface of the tokens)
      { name: 'theme-color', media: '(prefers-color-scheme: light)', content: colors.light.surface },
      { name: 'theme-color', media: '(prefers-color-scheme: dark)', content: colors.dark.surface },
      ...socialImage,
    ],
    links: [
      // ui's own rules before the app's: the app's styles bring Mantine's in cascade layers, the tokens and the font
      { rel: 'stylesheet', href: uiCss },
      { rel: 'stylesheet', href: appCss },
      // the UI face loads before the first paint: a swap after it shifts the text
      {
        rel: 'preload',
        href: albertSans,
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous' as const,
      },
      { rel: 'manifest', href: `${base}manifest.webmanifest` },
      { rel: 'icon', href: `${base}icon.png`, type: 'image/png', sizes: '512x512' },
      {
        rel: 'apple-touch-icon',
        href: `${base}apple-icon.png`,
        type: 'image/png',
        sizes: '180x180',
      },
    ],
  }),
  shellComponent: Document,
  component: Root,
  errorComponent: AppError,
})

/** Bridges Mantine's computed color scheme into Astryx's Theme provider and html[data-theme]. */
function AstryxBridge({ children }: { children: ReactNode }) {
  const scheme = useComputedColorScheme('light', { getInitialValueInEffect: true })
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', scheme)
  }, [scheme])
  return (
    <AstryxTheme theme={neutralTheme} mode={scheme}>
      {children}
    </AstryxTheme>
  )
}

// the providers sit in the shell, so the error page that replaces Root still has them
function Document({ children }: { children: ReactNode }) {
  // the stored language applies after mounting: the prerender and hydration are English
  useEffect(startLanguage, [])
  // one language for the views' own messages and the Lingui ones; number inputs write its decimal mark
  const { language } = useTranslation()
  return (
    <html lang="en" {...mantineHtmlProps} className={uiFont.variable}>
      <head>
        {/* oxlint-disable-next-line react/no-danger -- constant script, no user input */}
        <script dangerouslySetInnerHTML={{ __html: colorSchemeScript }} />
        <HeadContent />
      </head>
      <body>
        <UiProvider
          i18n={linguiOf(language)}
          decimalMark={decimalMark(language)}
          defaultColorScheme="auto"
          colorSchemeManager={colorSchemeManager}
        >
          <AstryxBridge>
            <LucideProvider {...iconDefaults}>
              <UnitsProvider>
                {/* first: its Escape listener is added before the page's dialogs add theirs */}
                <ConfirmHost />
                <SettingsDialogProvider>{children}</SettingsDialogProvider>
              </UnitsProvider>
            </LucideProvider>
          </AstryxBridge>
        </UiProvider>
        <Scripts />
      </body>
    </html>
  )
}

function Root() {
  // the ready signal of the browser specs
  useEffect(() => {
    document.documentElement.dataset.hydrated = ''
  }, [])
  const router = useRouter()
  useEffect(() => registerServiceWorker(() => void router.invalidate()), [router])
  return (
    <Shell>
      <RouteBar />
      <Outlet />
    </Shell>
  )
}

/** A thin bar at the window's top while a page takes more than 300 ms to load; a quick one shows nothing. */
function RouteBar() {
  const { t } = useTranslation()
  const pending = useRouterState({ select: (s) => s.status === 'pending' })
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!pending) {
      setShown(false)
      return
    }
    const timer = setTimeout(() => setShown(true), 300)
    return () => clearTimeout(timer)
  }, [pending])
  return shown ? <div className="route-bar" role="progressbar" aria-label={t('Loading the page')} /> : null
}
