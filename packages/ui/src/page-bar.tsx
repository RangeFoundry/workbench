'use client'

import { useLingui } from '@lingui/react'
import { ActionIcon, Tooltip } from '@mantine/core'
import { useMediaQuery, useMounted } from '@mantine/hooks'
import { Ellipsis } from 'lucide-react'
import {
  type Context,
  type CSSProperties,
  createContext,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'

/** Tooltip events: hover, keyboard focus and touch, so the whole text reaches every input. */
const tipEvents = { hover: true, focus: true, touch: true }

/**
 * The page bar's status line, for an action that shows its state there (the app's File menu portals into it):
 * undefined outside a bar, null until the line is mounted.
 */
export const BarStatus: Context<HTMLElement | null | undefined> = createContext<HTMLElement | null | undefined>(
  undefined,
)

/**
 * A status of the page bar, such as a list's count: a live region only once mounted, as a streamed copy React has
 * not swapped in yet (a hidden `S:` segment) holds no second status. `widest`, the longest text it can show, sets
 * its width from 48em, so what follows never moves.
 */
export function BarCount({ children, widest }: { children: ReactNode; widest?: string | undefined }): ReactElement {
  return (
    <span
      role={useMounted() ? 'status' : undefined}
      className="bar-count"
      style={widest ? countWidth(widest) : undefined}
    >
      {children}
    </span>
  )
}

/** The width `--count-w` (the app's stylesheet) that `widest` takes. */
const countWidth = (widest: string): CSSProperties & { '--count-w': string } => ({ '--count-w': `${widest.length}ch` })

/** Shows the text of `box`'s innermost elements joined by spaces and keeps it current; the File menu portals into it. */
function watchText(box: HTMLElement, show: (text: string) => void) {
  const read = () =>
    show(
      Array.from(box.querySelectorAll('*'))
        .filter((e) => e.childElementCount === 0)
        // `data-full`: the whole text of a leaf shown shortened
        .map((e) => e.getAttribute('data-full') ?? e.textContent?.trim())
        .filter(Boolean)
        .join(' '),
    )
  read()
  const watch = new MutationObserver(read)
  watch.observe(box, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-full'],
  })
  return () => watch.disconnect()
}

/** The whole text of `box`, kept current. */
function useWholeText(box: HTMLElement | null) {
  const [text, setText] = useState('')
  useEffect(() => (box ? watchText(box, setText) : undefined), [box])
  return text
}

/** The panel's actions: the folded ones first, in their own box `foldId` (the app's stylesheet). */
const withFold = (fold: ReactNode, actions: ReactNode, foldId: string) => (
  <>
    {fold && (
      <div id={foldId} className="page-bar-fold">
        {fold}
      </div>
    )}
    {actions}
  </>
)

/** The bar's h1; `short` in its place below 48em, `hydrated` the page's e2e ready signal. */
function PageTitle({
  title,
  short,
  hidden,
  hydrated,
}: {
  title: string
  short: string | undefined
  hidden: boolean
  hydrated: boolean
}) {
  return (
    <h1 title={title} className={hidden ? 'visually-hidden' : undefined} data-hydrated={hydrated || undefined}>
      {short && short !== title ? (
        <>
          <span className="page-title-long">{title}</span>
          <span className="page-title-short">{short}</span>
        </>
      ) : (
        title
      )}
    </h1>
  )
}

/** The bar's state that the app's stylesheet reads: the phone panel open, one action only, folded actions. */
const barState = (open: boolean, actions: ReactNode, single: boolean, fold: ReactNode) => ({
  'data-open': open || undefined,
  'data-single': (actions && single) || undefined,
  'data-fold': (actions && fold && !single) || undefined,
})

/** The props of `PageBar`. */
export interface PageBarProps {
  /** The page's only h1, already in the language shown. */
  title: string
  /** The h1 for screen readers only: the home page shows the wordmark instead. */
  titleHidden?: boolean
  /** The h1 below 48em, where the bar has room for little more than a name (a powder's without its manufacturer, which the strip's first card names). */
  short?: string | undefined
  /** Beside the title: the workbench's open loads, a record's standard badges. */
  after?: ReactNode
  /** The status line's own content, such as a list's count in a `BarCount`. */
  status?: ReactNode
  /** The page's actions, the primary one first. */
  actions?: ReactNode
  /** Folded behind "Page actions" from 48em to 75em, where `actions` stay in the bar (a designer's Undo, Redo and New); one instance at every width. */
  fold?: ReactNode
  /** One action only: below 75em it shows as itself in the bar, not behind "Page actions". */
  single?: boolean
  /** Holds the box of the bar that replaces it, so nothing moves: the status row and the Page actions slot, empty and not shown. */
  reserve?: boolean | undefined
  /** After the actions on every page, such as the app's units switch. */
  end?: ReactNode
}

/** An action chosen in the panel closes it, a menu item in its portal too, not one that opens a menu or a dialog, which returns to it, nor an aria-disabled one, whose tooltip says why. */
const closesPanel = (target: EventTarget) => {
  const t = target instanceof Element ? target.closest('button, [role="menuitem"]') : null
  return t !== null && !t.hasAttribute('aria-haspopup') && t.getAttribute('aria-disabled') !== 'true'
}

/** Calls `close` on a press outside `root` and the menus and dialogs it opened. */
function closeOnPressOutside(root: RefObject<HTMLElement | null>, close: () => void) {
  const outside = (e: PointerEvent) => {
    const t = e.target instanceof Element ? e.target : null
    if (!t || root.current?.contains(t) || t.closest('[role="menu"], [role="dialog"]')) return
    close()
  }
  document.addEventListener('pointerdown', outside)
  return () => document.removeEventListener('pointerdown', outside)
}

/** The phone panel's state: it closes on a press outside the bar and the menus and dialogs it opened, and on Escape, which returns to the toggle. */
function usePanel() {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => (open ? closeOnPressOutside(root, () => setOpen(false)) : undefined), [open])
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // not from a menu's portalled dropdown: that one closes itself
    if (e.key !== 'Escape' || !open || !(e.target instanceof Node && e.currentTarget.contains(e.target))) return
    e.preventDefault()
    setOpen(false)
    toggle.current?.focus()
  }
  return { open, setOpen, toggle, root, onKeyDown }
}

/** The status line, which the actions' state portals into: `line` and `setLine` its element. */
function StatusLine({
  status,
  reserve,
  line,
  setLine,
}: {
  status: ReactNode
  reserve: boolean
  line: HTMLElement | null
  setLine: (line: HTMLDivElement | null) => void
}) {
  const full = useWholeText(line)
  return (
    // the line wraps; a shortened part's whole text on hover and tap and in the name, as its words are no Tab stop
    <Tooltip label={full} events={tipEvents} multiline maw={320} disabled={!full}>
      <div className="page-bar-status" ref={setLine} role="note" aria-label={full || undefined}>
        {/* the File menu's state text sets the line height of a final status: the same class here */}
        {status ?? (reserve ? <span className="file-state">{'\u00a0'}</span> : undefined)}
      </div>
    </Tooltip>
  )
}

/** The actions behind the "Page actions" toggle below 75em, the folded ones from 48em. */
function PanelActions({
  actions,
  fold,
  line,
  panel,
}: {
  actions: ReactNode
  fold: ReactNode
  line: HTMLElement | null
  panel: ReturnType<typeof usePanel>
}) {
  const { i18n } = useLingui()
  const { open, setOpen, toggle } = panel
  const id = useId()
  const foldId = `${id}-fold`
  // from 48em to 75em only the folded actions are behind the toggle (the app's stylesheet, `data-fold`)
  const foldShown = useMediaQuery('screen and (width >= 48em) and (width < 75em)', false, {
    getInitialValueInEffect: true,
  })
  return (
    <>
      <ActionIcon
        ref={toggle}
        className="page-bar-toggle"
        variant="default"
        aria-label={i18n._({ id: 'ui.pageBar.actions', message: 'Page actions' })}
        aria-expanded={open}
        // what it shows and hides: the folded box where the other actions stay in the bar
        aria-controls={Boolean(fold) && foldShown ? foldId : id}
        onClick={() => setOpen((o) => !o)}
      >
        <Ellipsis size={20} aria-hidden="true" />
      </ActionIcon>
      <div
        id={id}
        role="presentation"
        className="page-bar-actions"
        // React events bubble through portals, so a menu item in its dropdown closes the panel too
        onClick={(e) => {
          if (open && closesPanel(e.target)) setOpen(false)
        }}
      >
        <BarStatus value={line}>{withFold(fold, actions, foldId)}</BarStatus>
      </div>
    </>
  )
}

/**
 * The top of every page: its title, its status line and its actions, in the order primary, Open, Save, Export,
 * Units, Copy link, Print. Below 75em "Page actions" shows them in a panel, one instance at every width, so no menu
 * or form is mounted twice. The app styles it through its class names (`page-bar`, `page-bar-title`,
 * `page-bar-status`, `page-bar-actions`, `page-bar-toggle`, `page-bar-fold`, `page-title-long`, `page-title-short`,
 * `bar-count`, `file-state`, `visually-hidden`) and its `data-open`, `data-single` and `data-fold` attributes.
 */
export function PageBar({
  title,
  short,
  after,
  status,
  actions,
  fold,
  single = false,
  reserve = false,
  titleHidden = false,
  end,
}: PageBarProps): ReactElement {
  const [line, setLine] = useState<HTMLDivElement | null>(null)
  const panel = usePanel()
  const mounted = useMounted()
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape closes the phone panel, also from its toggle
    <div
      ref={panel.root}
      className="page-bar"
      {...barState(panel.open, actions, single, fold)}
      onKeyDown={panel.onKeyDown}
    >
      <div className="page-bar-title">
        {/* `data-hydrated`: the e2e ready signal of the page, which hydrates after the layout */}
        <PageTitle title={title} short={short} hidden={titleHidden} hydrated={mounted} />
        {after}
      </div>
      <StatusLine status={status} reserve={reserve} line={line} setLine={setLine} />
      {actions && single && (
        <div className="page-bar-actions">
          <BarStatus value={line}>{actions}</BarStatus>
        </div>
      )}
      {actions && !single && <PanelActions actions={actions} fold={fold} line={line} panel={panel} />}
      {reserve && <ActionIcon className="page-bar-toggle" variant="default" style={{ visibility: 'hidden' }} />}
      {end !== undefined && <div className="page-bar-tail">{end}</div>}
    </div>
  )
}
