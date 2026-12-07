import { CloseButton, Drawer } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { intoParam } from '../lib/open-loads.ts'
import { type LinkedRecords, linkedLoad } from '../lib/query.ts'
import { databaseTabs } from '../lib/sections.ts'
import { served } from '../platform/link.tsx'

/** The message a page in the pane sends its load for a followed workbench link. */
const useMessage = 'rangefoundry-pane-use'

/** The lists and records that open beside the load: the Database, the session summary and shot groups; their designers and editors are pages of their own. */
const paneRoots = [...databaseTabs.map((t) => t.href), '/session', '/groups']

const base = served('/').slice(0, -1)

/** The app path of a plain click on an in-app link that opens in the pane, else undefined. */
export function paneTarget(e: { target: EventTarget; button: number } & ModifierKeys) {
  const a = e.target instanceof Element ? e.target.closest('a[href]') : null
  if (!(a instanceof HTMLAnchorElement) || a.target || a.hasAttribute('download')) return
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const url = new URL(a.href)
  if (url.origin !== window.location.origin || !url.pathname.startsWith(base)) return
  const path = url.pathname.slice(base.length).replace(/(.)\/$/, '$1')
  const opens =
    paneRoots.some((r) => path === r || path.startsWith(`${r}/`)) &&
    !/\/(designer|editor|tune|compare|burn-rates)$/.test(path)
  return opens ? path + url.search : undefined
}

type ModifierKeys = { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }

const noSubscription = () => () => {}

/** Whether this page shows in the pane of a workbench of this app: it then leaves out the frame. */
export function useInPane() {
  return useSyncExternalStore(
    noSubscription,
    () => {
      try {
        return window.parent !== window && window.parent.location.origin === window.location.origin
      } catch {
        // another site's frame
        return false
      }
    },
    () => false,
  )
}

/** In the pane: a followed workbench link ("Put this bullet into …", "Start a new load") goes to the load beside it. */
export function usePaneLinks(inPane: boolean) {
  useEffect(() => {
    if (!inPane) return
    const follow = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (!(a instanceof HTMLAnchorElement) || e.button !== 0) return
      const url = new URL(a.href)
      if (url.origin !== window.location.origin || url.pathname !== `${base}/workbench/`) return
      e.preventDefault()
      e.stopPropagation()
      window.parent.postMessage({ type: useMessage, search: url.search }, window.location.origin)
    }
    document.addEventListener('click', follow, true)
    return () => document.removeEventListener('click', follow, true)
  }, [inPane])
}

/** The load's side of the pane: a record put into the shown load, or a new load with it. */
export function usePaneUse(putLinked: (link: LinkedRecords) => unknown) {
  const put = useRef(putLinked)
  put.current = putLinked
  useEffect(() => {
    const use = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== useMessage) return
      const query = new URLSearchParams(String(e.data.search))
      const link = linkedLoad(query)
      if (link?.kind !== 'records') return
      if (query.get(intoParam) === 'open') put.current(link)
      // a new load opens as from a record page: in a tab of its own
      else window.location.assign(served(`/workbench?${query}`))
    }
    window.addEventListener('message', use)
    return () => window.removeEventListener('message', use)
  }, [])
}

/** A list or record beside the load: over the page below 1520 px, docked beside it from there, so the load stays on screen. */
export function SidePane({ path, onClose }: { path: string; onClose: () => void }) {
  const { t } = useTranslation()
  const docked = useMediaQuery('(width >= 95em)')
  const [title, setTitle] = useState('')
  const close = useRef<HTMLButtonElement>(null)
  // docked, the pane takes the focus as the drawer does
  useEffect(() => {
    if (docked) close.current?.focus()
  }, [docked])
  const frame = (
    <iframe
      key={path}
      className="side-pane-frame"
      src={served(path)}
      title={title || t('Side pane')}
      onLoad={(e) => {
        // the page's title, also after a link followed inside the pane
        const doc = e.currentTarget.contentDocument
        if (!doc) return
        // the page's title without the app's name
        const read = () => setTitle(doc.title.replace(/ · RangeFoundry Workbench$/, ''))
        read()
        new MutationObserver(read).observe(doc.head, {
          subtree: true,
          childList: true,
          characterData: true,
        })
      }}
    />
  )
  if (!docked)
    return (
      <Drawer
        opened
        onClose={onClose}
        position="right"
        size="28rem"
        title={title}
        closeButtonProps={{ 'aria-label': t('Close the pane') }}
        classNames={{ body: 'side-pane-body' }}
      >
        {frame}
      </Drawer>
    )
  return (
    <aside className="side-pane" aria-label={title || t('Side pane')}>
      <div className="side-pane-head">
        <h2>{title}</h2>
        <CloseButton ref={close} aria-label={t('Close the pane')} onClick={onClose} />
      </div>
      {frame}
    </aside>
  )
}
