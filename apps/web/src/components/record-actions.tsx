import { useLingui } from '@lingui/react'
import { ActionIcon, Button, type ButtonProps, CopyButton, Popover, Tooltip, UnstyledButton } from '@mantine/core'
import { useClipboard } from '@mantine/hooks'
import {
  ArrowLeftRight,
  Check,
  Copy,
  FlaskConical,
  Info,
  Link as LinkIcon,
  Pencil,
  Plus,
  Printer,
  Target,
} from 'lucide-react'
import { type MouseEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import Link from '@/platform/link.tsx'
import { type UsedKind, useAddress, usePageHost } from '@/platform/page-host.tsx'
import { loadEnglish } from '../i18n/lingui.ts'
import { intoParam, readShownCartridge, readShownLoad, shownLoadEvent } from '../lib/open-loads.ts'
import { workbenchHref } from '../lib/query.ts'
import { controlSize, tipEvents } from '../lib/theme.ts'
import englishMessages from '../locales/en/components/record-actions.json' with { type: 'json' }
import { AppPopover, popoverWidth } from './app-popover.tsx'
import { TourButton } from './tour-button.tsx'
import { UnitsIconButton } from './units-settings.tsx'
import type { Kept } from './use-kept-draft.ts'

loadEnglish(englishMessages)

/** Drawn as a default Mantine button, or filled as the page's one primary action. */
export function LinkButton({
  href,
  size,
  icon,
  primary,
  className,
  tip,
  onClick,
  children,
}: {
  href: string
  size?: ButtonProps['size']
  icon?: ReactNode
  primary?: boolean
  className?: string
  /** Its name in a tooltip on hover and focus, for the class `bar-icon`, which shows the icon alone where the page bar is full. */
  tip?: string
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void
  children: ReactNode
}) {
  const button = (
    <Button
      component={Link}
      href={href}
      variant={primary ? 'filled' : 'default'}
      {...(size && { size })}
      leftSection={icon}
      className={className}
      {...(onClick && { onClick })}
    >
      {children}
    </Button>
  )
  return tip ? (
    <Tooltip label={tip} events={tipEvents}>
      {button}
    </Tooltip>
  ) : (
    button
  )
}

/** The name of the load shown in the workbench, updated across load switches and tabs. */
export function useShownLoad() {
  const [shown, setShown] = useState<string>()
  useEffect(() => {
    const read = () => setShown(readShownLoad())
    read()
    window.addEventListener(shownLoadEvent, read)
    window.addEventListener('storage', read)
    return () => {
      window.removeEventListener(shownLoadEvent, read)
      window.removeEventListener('storage', read)
    }
  }, [])
  return shown
}

/** The catalogue cartridge id of the load shown in the workbench, updated across load switches and tabs. */
export function useShownCartridge() {
  const [cartridge, setCartridge] = useState<string>()
  useEffect(() => {
    const read = () => setCartridge(readShownCartridge())
    read()
    window.addEventListener(shownLoadEvent, read)
    window.addEventListener('storage', read)
    return () => {
      window.removeEventListener(shownLoadEvent, read)
      window.removeEventListener('storage', read)
    }
  }, [])
  return cartridge
}

/** "Use in this load" over the open load's name, so a long name never squeezes the title. */
export function IntoLabel({ shown }: { shown: string }) {
  const { i18n } = useLingui()
  return (
    <span className="use-into-label">
      <span>{i18n._({ id: 'recordActions.useInThisLoad', message: 'Use in this load' })}</span>{' '}
      <span className="use-into-load" title={shown}>
        {shown}
      </span>
    </span>
  )
}

/** "Use in this load": with a load open in the workbench, `href` (a workbench link) goes into it first, and a second button starts a new load; in host mode the host's `onUse` puts it into the open load. `onClick` runs before the link is followed (a designer keeps its draft). */
export function UseInWorkbench({
  href,
  onClick,
  disabled,
}: {
  href: string
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void
  disabled?: boolean
}) {
  const { i18n } = useLingui()
  const onUse = usePageHost()?.onUse
  const shown = useShownLoad()
  const icon = <FlaskConical aria-hidden="true" />
  const [kind, id] = new URLSearchParams(href.split('?')[1]).entries().next().value ?? []
  const useHere = i18n._({ id: 'recordActions.useInWorkbench', message: 'Use in workbench' })
  const newLoad = i18n._({ id: 'recordActions.newLoad', message: 'Start a new load' })
  if (onUse && id)
    return (
      <Button
        variant="filled"
        leftSection={icon}
        className="use-into"
        disabled={!!disabled}
        onClick={() => onUse(kind as UsedKind, id)}
      >
        {shown ? <IntoLabel shown={shown} /> : useHere}
      </Button>
    )
  if (disabled)
    return (
      <Button variant="filled" leftSection={icon} className="use-into" disabled>
        {shown ? <IntoLabel shown={shown} /> : useHere}
      </Button>
    )
  if (!shown)
    return (
      <Button component={Link} href={href} variant="filled" leftSection={icon} {...(onClick && { onClick })}>
        {useHere}
      </Button>
    )
  return (
    <>
      <Button
        component={Link}
        href={`${href}&${intoParam}=open`}
        variant="filled"
        leftSection={icon}
        className="use-into"
        {...(onClick && { onClick })}
      >
        <IntoLabel shown={shown} />
      </Button>
      <LinkButton
        href={href}
        icon={<Plus aria-hidden="true" />}
        className="bar-icon"
        tip={newLoad}
        {...(onClick && { onClick })}
      >
        {newLoad}
      </LinkButton>
    </>
  )
}

/** A designer's "Use in this load": the browser's record once it is kept or being written (the link is followed once `flush` has written it; a refused write keeps the designer open), else the catalogue record it started from, unchanged; in the drawing's head, or with `phone` over the drawing below 48em. */
export function DesignHandoff({
  kind,
  kept,
  recordId,
  design,
  flush,
  phone = false,
}: {
  kind: 'bullet' | 'cartridge'
  kept: Kept
  recordId: string
  /** The design shown: the record it started from, and whether its base is gone (`locked`). */
  design: { origin?: { id: string } | undefined; locked?: unknown }
  flush: () => Promise<boolean>
  phone?: boolean
}) {
  /** The click that follows the link once the draft is written. */
  const written = useRef(false)
  const origin = design.origin?.id
  const href =
    kept === 'saved' || kept === 'saving'
      ? workbenchHref(kind, `user:${recordId}`)
      : kept === 'blank' && origin
        ? workbenchHref(kind, origin)
        : undefined
  if (!href) return null
  const follow = (e: MouseEvent<HTMLAnchorElement>) => {
    const again = written.current
    written.current = false
    // a new window opens at once
    if (again || e.metaKey || e.ctrlKey || e.shiftKey) {
      void flush()
      return
    }
    e.preventDefault()
    const link = e.currentTarget
    const to = link.href
    void flush().then((ok) => {
      // a designer left or shows another record meanwhile: its link must not override where the user went
      if (!ok || !link.isConnected || link.href !== to) return
      written.current = true
      link.click()
    })
  }
  const button = <UseInWorkbench href={href} onClick={follow} disabled={design.locked !== undefined} />
  return <div className={phone ? 'designer-phone-action' : 'designer-head-action'}>{button}</div>
}

/** "Open in shot groups", a target's primary action. */
export function ShotGroupsButton({ href }: { href: string }) {
  const { i18n } = useLingui()
  return (
    <LinkButton href={href} icon={<Target aria-hidden="true" />} primary>
      {i18n._({ id: 'recordActions.openInShotGroups', message: 'Open in shot groups' })}
    </LinkButton>
  )
}

/** One component, so the record pages' actions cannot drift: each where the record has one, the icon buttons named on hover and focus; the bullet comparison shows the icon buttons alone. */
export function RecordActions({
  compare,
  workbench,
  groups,
  design,
  more,
  tour,
}: {
  compare?: string | undefined
  workbench?: string | undefined
  groups?: string | undefined
  design?: string | undefined
  /** More links after Compare: the powder record's Tune from strings. */
  more?: ReactNode
  /** The Tour button of the record pages. */
  tour?: boolean
}) {
  const { i18n } = useLingui()
  const clipboard = useClipboard({ timeout: 2000 })
  const address = useAddress()
  const openInDesigner = i18n._({ id: 'recordActions.openInDesigner', message: 'Open in designer' })
  const compareThem = i18n._({ id: 'recordActions.compare', message: 'Compare' })
  return (
    <>
      {workbench && <UseInWorkbench href={workbench} />}
      {groups && <ShotGroupsButton href={groups} />}
      {design && (
        <LinkButton href={design} icon={<Pencil aria-hidden="true" />} className="bar-icon" tip={openInDesigner}>
          {openInDesigner}
        </LinkButton>
      )}
      {compare && (
        <LinkButton href={compare} icon={<ArrowLeftRight aria-hidden="true" />} className="bar-icon" tip={compareThem}>
          {compareThem}
        </LinkButton>
      )}
      {more}
      {tour && <TourButton page="record" />}
      <UnitsIconButton />
      {/* the name stays, so a copy moves nothing */}
      <Tooltip
        label={
          clipboard.copied
            ? i18n._({ id: 'recordActions.linkCopied', message: 'Link copied' })
            : i18n._({ id: 'recordActions.copyLink', message: 'Copy link' })
        }
        {...(clipboard.copied && { opened: true })}
      >
        <ActionIcon
          variant="default"
          aria-label={i18n._({ id: 'recordActions.copyLink', message: 'Copy link' })}
          onClick={() => clipboard.copy(address.url())}
        >
          <LinkIcon aria-hidden="true" />
        </ActionIcon>
      </Tooltip>
      <CopyStatus copied={clipboard.copied} error={clipboard.error} />
      <PrintButton />
    </>
  )
}

/** Hidden live region beside a Copy link button: says the result of a copy, empty otherwise. */
export function CopyStatus({ copied, error }: { copied: boolean; error: Error | null }) {
  const { i18n } = useLingui()
  return (
    <span role="status" className="visually-hidden">
      {copied
        ? i18n._({ id: 'recordActions.linkCopied', message: 'Link copied' })
        : error
          ? i18n._({ id: 'recordActions.copyFailed', message: 'Copy failed' })
          : ''}
    </span>
  )
}

/** Its name (or `hint`, what the print holds) on hover and focus, as the bars' other icon actions. */
export function PrintButton({
  onClick = () => window.print(),
  disabled,
  hint,
}: {
  onClick?: () => void
  /** Why nothing prints yet, shown as the tooltip; the button stays focusable, so it is read. */
  disabled?: string | false | undefined
  hint?: string
}) {
  const { i18n } = useLingui()
  const why = useId()
  const label = disabled || hint
  return (
    <>
      <Tooltip
        label={label ?? i18n._({ id: 'recordActions.print', message: 'Print' })}
        multiline={!!label}
        maw={label ? 320 : undefined}
      >
        <ActionIcon
          variant="default"
          aria-label={i18n._({ id: 'recordActions.print', message: 'Print' })}
          // aria-disabled, not disabled: a disabled button shows no tooltip and takes no focus
          {...(disabled && {
            'data-disabled': true,
            'aria-disabled': true,
            'aria-describedby': why,
          })}
          onClick={disabled ? undefined : onClick}
        >
          <Printer aria-hidden="true" />
        </ActionIcon>
      </Tooltip>
      {disabled && (
        <span id={why} className="visually-hidden">
          {disabled}
        </span>
      )}
    </>
  )
}

/** Hex digits of a SHA-256 shown on screen; the rest is in the tooltip and in print. */
const shortDigits = 12

/** A source file's hash, short, as a button that copies it; the full value on hover or focus. */
export function CopyHash({ hash }: { hash: string }) {
  const { i18n } = useLingui()
  return (
    <span className="hash">
      SHA-256{' '}
      <CopyButton value={hash} timeout={2000}>
        {({ copied, copy }) => (
          <Tooltip
            label={copied ? i18n._({ id: 'recordActions.copied', message: 'Copied' }) : hash}
            events={tipEvents}
            multiline
            classNames={{ tooltip: 'hash-tooltip' }}
          >
            <UnstyledButton
              className="hash-copy"
              aria-label={
                copied
                  ? i18n._({ id: 'recordActions.hashCopied', message: 'Hash copied' })
                  : i18n._({
                      id: 'recordActions.copyHash',
                      message: 'Copy hash {hash}',
                      values: { hash: hash.slice(0, shortDigits) },
                    })
              }
              onClick={copy}
            >
              {/* the rest stays in the text for print */}
              <code>
                {hash.slice(0, shortDigits)}
                <span className="hash-rest">{hash.slice(shortDigits)}</span>
              </code>
              {copied ? (
                <Check aria-hidden="true" className="screen-only" />
              ) : (
                <Copy aria-hidden="true" className="screen-only" />
              )}
            </UnstyledButton>
          </Tooltip>
        )}
      </CopyButton>
    </span>
  )
}

/** A drawing's legend and assumptions behind a button, so the figure keeps its height. */
export function DrawingNotes({ notes }: { notes: string[] }) {
  const { i18n } = useLingui()
  return (
    <AppPopover width={popoverWidth.notes} position="bottom-start" withArrow trapFocus>
      <Popover.Target>
        <Button
          variant="subtle"
          size={controlSize.row.button}
          leftSection={<Info aria-hidden="true" />}
          className="screen-only"
        >
          {i18n._({ id: 'recordActions.drawingNotes', message: 'Drawing notes' })}
        </Button>
      </Popover.Target>
      <Popover.Dropdown className="drawing-notes">
        {notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
      </Popover.Dropdown>
    </AppPopover>
  )
}
