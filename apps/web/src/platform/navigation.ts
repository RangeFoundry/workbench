import { useLocation, useRouter as useStartRouter } from '@tanstack/react-router'
import { useMemo } from 'react'
import { whenAllowed } from '../lib/navigation-guard.ts'
import { basePath } from './build-env.ts'
import { hostAddress, usePageHost } from './page-host.tsx'

/** Strips `basePath` when the router's public href carries it (including SPA `_shell.html` hydration under a non-empty base). */
const pathWithoutBase = (location: { pathname: string; publicHref?: string }) => {
  if (!basePath) return location.pathname
  const pub = (location.publicHref ?? location.pathname).split(/[?#]/, 1)[0] ?? location.pathname
  return pub === basePath || pub.startsWith(`${basePath}/`) ? pub.slice(basePath.length) || '/' : location.pathname
}

/** The path below the base path; the host's page in host mode. */
export function usePathname() {
  const host = usePageHost()
  const pathname = useLocation({ select: pathWithoutBase })
  return host ? hostAddress(host).pathname : pathname
}

/** The query; the host's page's in host mode. */
export function useSearchParams() {
  const host = usePageHost()
  const routed = useLocation({ select: (location) => location.searchStr })
  const search = host ? hostAddress(host).search : routed
  return useMemo(() => new URLSearchParams(search), [search])
}

/** The methods the views call; `push` and `replace` ask the navigation guard's questions first, `refresh` runs the loaders again; in host mode `push` and `replace` go to the host. */
export function useRouter() {
  const router = useStartRouter()
  const host = usePageHost()
  return useMemo(
    () => ({
      // the router takes the base off an href, so an app path that starts like the base needs it on
      push: (href: string) =>
        host
          ? host.navigate(href, false)
          : whenAllowed(() => {
              const target = basePath + href.replace(/\/?(?=[?#]|$)/, '/')
              if (basePath && target === router.state.location.href && router.state.location.publicHref !== target) {
                router.history.push(target)
                void router.load()
              } else void router.navigate({ href: basePath + href })
            }),
      replace: (href: string) =>
        host
          ? host.navigate(href, true)
          : whenAllowed(() => {
              const target = basePath + href.replace(/\/?(?=[?#]|$)/, '/')
              if (basePath && target === router.state.location.href && router.state.location.publicHref !== target) {
                router.history.replace(target)
                void router.load()
              } else void router.navigate({ href: basePath + href, replace: true })
            }),
      back: () => router.history.back(),
      refresh: () => void router.invalidate(),
    }),
    [router, host],
  )
}
