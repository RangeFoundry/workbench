import { CloseButton } from '@mantine/core'
import {
  Fragment,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from '../i18n/language.ts'
import { whenAllowed } from '../lib/navigation-guard.ts'
import { basePath } from '../platform/build-env.ts'
import { useRouter } from '../platform/navigation.ts'
import { PageHostProvider, type UsedKind } from '../platform/page-host.tsx'
import { pageAt } from '../routes/-pages.tsx'
import { focusBack } from './focus-back.ts'
import { routeOf } from './use-route.ts'

/** The record, list, session or groups page that an app link of the workbench opens beside it, drawn in place: `onClickCapture` goes on the element whose links open it, `pane` after it. */
export function useSidePane(onUse: (kind: UsedKind, id: string) => void, enabled: boolean) {
  const router = useRouter()
  const [href, setHref] = useState<string>()
  const opener = useRef<HTMLElement | null>(null)
  // a hosted page with unsaved changes asks first, as leaving the page does; the workbench's own question stays for leaving the workbench
  const close = useCallback(
    () =>
      whenAllowed(() => {
        setHref(undefined)
        focusBack(opener.current)
      }, true),
    [],
  )
  const leave = useCallback(
    (to: string) =>
      whenAllowed(() => {
        setHref(undefined)
        router.push(to)
      }),
    [router],
  )
  const shownHref = useRef(href)
  shownHref.current = href
  const navigate = useCallback(
    (to: string) => {
      // a new query of the same page, such as a list's filters, keeps the page and its changes
      if (pathOf(to) === pathOf(shownHref.current ?? '')) return setHref(to)
      return pageAt(to) ? whenAllowed(() => setHref(to), true) : leave(to)
    },
    [leave],
  )
  const onClickCapture = useCallback(
    (event: MouseEvent) => {
      if (!enabled || event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element).closest('a[href]')
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self')) return
      if (link.hasAttribute('download') || link.origin !== window.location.origin) return
      if (!link.pathname.startsWith(basePath)) return
      const to = link.pathname.slice(basePath.length) + link.search
      // a link to the page itself, such as a list's own record (`/cases?record=`), stays in the page
      if (!pageAt(to) || routeOf(pathOf(to)) === routeOf(window.location.pathname.slice(basePath.length))) return
      // before the link's own handler, which leaves a prevented click alone
      event.preventDefault()
      opener.current = link
      setHref(to)
    },
    [enabled],
  )
  const pane = href && <SidePane href={href} navigate={navigate} close={close} failed={leave} onUse={onUse} />
  return { pane, onClickCapture }
}

const pathOf = (href: string) => href.replace(/[?#].*/, '')

// an open dialog or tour takes Escape for itself, also with the focus lost to the body
const closesPane = (event: globalThis.KeyboardEvent) =>
  event.key === 'Escape' &&
  !event.defaultPrevented &&
  !event.isComposing &&
  !document.querySelector('[aria-modal="true"]')

function SidePane({
  href,
  navigate,
  close,
  failed,
  onUse,
}: {
  href: string
  navigate: (href: string) => void
  close: () => void
  /** A page that cannot be drawn here, such as a record that does not exist, opens as the page itself. */
  failed: (href: string) => void
  onUse: (kind: UsedKind, id: string) => void
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLElement>(null)
  const path = pathOf(href)
  const [shown, setShown] = useState<{ path: string; page: ReactNode }>()
  const latest = useRef(href)
  latest.current = href
  useEffect(() => {
    let live = true
    pageAt(path)?.().then(
      (page) => live && setShown({ path, page }),
      () => live && failed(latest.current),
    )
    return () => {
      live = false
    }
  }, [path, failed])
  // each page shown takes the focus, as a page the window opens does
  useEffect(() => {
    if (shown) ref.current?.focus()
  }, [shown])
  const host = useMemo(() => ({ href, navigate, onUse }), [href, navigate, onUse])
  // also with the focus lost to the body, as when an action the focus was on goes away
  useEffect(() => {
    const escape = (event: globalThis.KeyboardEvent) => {
      const at = document.activeElement
      if (!closesPane(event) || (at && at !== document.body)) return
      event.preventDefault()
      close()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [close])
  // not an Escape a control took (an open list keeps Mantine's own marker until it renders), nor one from a dialog or menu in a portal
  const escape = (event: KeyboardEvent) => {
    const at = event.target as Element
    if (!closesPane(event.nativeEvent) || !ref.current?.contains(at)) return
    if (at.getAttribute('data-mantine-stop-propagation') === 'true') return
    event.preventDefault()
    close()
  }
  return (
    <aside
      ref={ref}
      className="side-pane"
      aria-label={t('Side pane')}
      aria-busy={shown?.path !== path || undefined}
      tabIndex={-1}
      onKeyDown={escape}
    >
      <div className="side-pane-head">
        <CloseButton aria-label={t('Close')} onClick={close} />
      </div>
      <div className="side-pane-body">
        <PageHostProvider value={host}>
          <Fragment key={shown?.path}>{shown?.page}</Fragment>
        </PageHostProvider>
      </div>
    </aside>
  )
}
