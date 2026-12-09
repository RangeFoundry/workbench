import { createContext, useContext, useMemo } from 'react'
import type { Attach, StepKey } from '../lib/ladder-records.ts'
import { basePath } from './build-env.ts'

/** The kinds of record "Use in this load" takes. */
export type UsedKind = 'cartridge' | 'bullet' | 'powder'

/** A view that renders a page in place, such as a side pane: the page's address is the host's state, and the window's address stays the host's own. */
export interface PageHost {
  /** The page's address below the base path, such as `/bullets?q=308`. */
  href: string
  /** Follows an in-app link of the page; `replace` when the page rewrites its own address, such as a list's filters. */
  navigate: (href: string, replace: boolean) => void
  /** "Use in this load": puts the record into the load the host has open. */
  onUse?: (kind: UsedKind, id: string) => void
}

/** The open load as Link to load offers it: its name, its steps and how a step takes what is linked. */
export interface RangeTarget {
  name: string
  steps: { key: StepKey; label: string }[]
  attach: (key: StepKey, a: Attach) => void
}

/** Link to load: the load the workbench has open, for its side pane and its own Groups tab. */
export const OpenRangeTarget = createContext<RangeTarget | undefined>(undefined)

const PageHostContext = createContext<PageHost | undefined>(undefined)

/** Renders its pages in host mode. */
export const PageHostProvider = PageHostContext.Provider

/** The host of a page rendered in place; undefined on a route. */
export const usePageHost = () => useContext(PageHostContext)

/** A host's address as a `URL`, whose origin is a placeholder: only the path and query are read. */
export const hostAddress = (host: PageHost) => new URL(host.href, 'https://host.invalid')

/** The page's address, read and rewritten by `useAddress`. */
export type Address = ReturnType<typeof useAddress>

/** The page's address read when an effect or event runs, its whole URL for a link to it, and its query rewritten without a navigation: the window's on a route, the host's in host mode. */
export function useAddress() {
  const host = usePageHost()
  return useMemo(
    () =>
      host
        ? {
            pathname: () => hostAddress(host).pathname,
            search: () => hostAddress(host).search,
            replaceSearch: (search: string) => host.navigate(`${hostAddress(host).pathname}${search}`, true),
            // the served form: the prerendered pages are folders
            url: () => {
              const { pathname, search } = hostAddress(host)
              return `${window.location.origin}${basePath}${pathname.replace(/\/?$/, '/')}${search}`
            },
          }
        : {
            pathname: () => window.location.pathname.slice(basePath.length),
            search: () => window.location.search,
            replaceSearch: (search: string) =>
              window.history.replaceState(
                window.history.state,
                '',
                `${window.location.pathname}${search}${window.location.hash}`,
              ),
            url: () => window.location.href,
          },
    [host],
  )
}
