import { useRouter } from '@tanstack/react-router'
import type { AnchorHTMLAttributes, MouseEvent, Ref } from 'react'
import { usePageHost } from './page-host.tsx'

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string
  ref?: Ref<HTMLAnchorElement>
  replace?: boolean
  prefetch?: boolean | null
  onNavigate?: (event: { preventDefault: () => void }) => void
}

// Vite's base: empty or /workbench
const base = import.meta.env.BASE_URL.replace(/\/$/, '')

/** An app path as the site serves it: below the base path, with a trailing slash before any query or fragment (the prerendered pages are folders). */
const served = (path: string) => base + path.replace(/\/?(?=[?#]|$)/, '/')

/** A left click without a modifier on a link that opens in this tab, which the link handles itself. */
const inApp = (event: MouseEvent<HTMLAnchorElement>, anchor: AnchorHTMLAttributes<HTMLAnchorElement>) =>
  event.button === 0 &&
  !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) &&
  (!anchor.target || anchor.target === '_self') &&
  anchor.download === undefined

/** The app's link: a plain anchor, with no `aria-current` of the router's own link, navigating in the app on a plain click; in host mode the host follows it. */
export default function Link({
  href,
  replace = false,
  prefetch: _prefetch,
  onNavigate,
  onClick,
  children,
  ...anchor
}: LinkProps) {
  const router = useRouter()
  const host = usePageHost()
  if (!href.startsWith('/') || href.startsWith('//'))
    return (
      <a {...anchor} href={href} onClick={onClick}>
        {children}
      </a>
    )
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented || !inApp(event, anchor)) return
    event.preventDefault()
    let stay = false
    onNavigate?.({
      preventDefault: () => {
        stay = true
      },
    })
    if (stay) return
    if (host) host.navigate(href, replace)
    else {
      const target = served(href)
      // TanStack Router's buildLocation sets href === publicHref for `/`, colliding with `/workbench/` when basepath is `/workbench`
      if (base && target === router.state.location.href && router.state.location.publicHref !== target) {
        if (replace) router.history.replace(target)
        else router.history.push(target)
        void router.load()
      } else {
        // the router takes the base off an href, so an app path that starts like the base needs it on
        void router.navigate({ href: target, replace })
      }
    }
  }
  return (
    <a {...anchor} href={served(href)} onClick={follow}>
      {children}
    </a>
  )
}
