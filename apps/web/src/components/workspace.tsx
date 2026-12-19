import { Tab, TabList } from '@astryxdesign/core/TabList'
import { useLingui } from '@lingui/react'
import { Button } from '@mantine/core'
import { useClipboard, useMediaQuery } from '@mantine/hooks'
import { Check, Link as LinkIcon } from 'lucide-react'
import { type ReactNode, type Ref, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/workspace.json' with { type: 'json' }
import { CopyStatus } from './record-actions.tsx'
import { useScrollFocus } from './scroll-region.tsx'

loadEnglish(englishMessages)

export type WorkspaceHandle = {
  /** Opens the Inputs tab; call it inside `flushSync` to focus a field right after. */
  showInputs: () => void
  /** Opens the phone Range tab. */
  showRange: () => void
}

/** Below 48em the two are tabs with a readout bar under the inputs; from 48em CSS hides the tab list and shows both panels, side by side from 62em (`workbench.css`). */
export function Workspace({
  inputs,
  results,
  range,
  bar,
  ref,
  inputsLabel,
  resultsLabel: resultsName,
  className,
  panel,
}: {
  inputs: ReactNode
  results: ReactNode
  /** A third tab below 48em, the phone range view; mounted while its tab is open. */
  range?: ReactNode
  /** Readout bar of the phone layout, under the inputs and the results; `show` opens the Results tab and focuses it, and does nothing from the Range tab. */
  bar: (show: () => void) => ReactNode
  ref?: Ref<WorkspaceHandle>
  /** Name of the inputs tab below 48em, already translated; Inputs when absent. */
  inputsLabel?: string
  /** Name of the results tab below 48em, already translated; Results when absent. The results region keeps the name Results. */
  resultsLabel?: string
  className?: string
  /** The panel of an outer tab, which it shows. */
  panel?: { id: string; labelledBy: string } | undefined
}) {
  const { i18n } = useLingui()
  const resultsLabel = i18n._({ id: 'workspace.results', message: 'Results' })
  // from 48em CSS hides the phone tab list and shows both panels side by side, so they are layout groups rather than nested tabpanels
  const wide = useMediaQuery('(width >= 48em)')
  const flatPanel = wide ? ({ role: 'group' } as const) : undefined
  const [tab, setTab] = useState('inputs')
  const id = useId()
  // inline, as Mantine did: from 48em `workbench.css` shows both panels over it
  const panelOf = (value: string) => ({
    id: `${id}-${value}`,
    role: 'tabpanel',
    'aria-labelledby': `${id}-${value}-tab`,
    style: tab === value ? undefined : { display: 'none' },
  })
  useImperativeHandle(ref, () => ({ showInputs: () => setTab('inputs'), showRange: () => setTab('range') }), [])
  // from 48em both panels show and the tab list is gone: a Range tab left open would hide
  useEffect(() => {
    if (!range) return
    const wide = matchMedia('(width >= 48em)')
    const leave = () => wide.matches && setTab((open) => (open === 'range' ? 'inputs' : open))
    wide.addEventListener('change', leave)
    return () => wide.removeEventListener('change', leave)
  }, [range])
  const region = useRef<HTMLElement>(null)
  const scrollFocus = useScrollFocus(resultsLabel, region)
  const show = useCallback(() => {
    flushSync(() => setTab('results'))
    region.current?.focus()
  }, [])
  // from the "Skip to results" link of the layout; handled, so the link stays on the page
  useEffect(() => {
    const onShow = (e: Event) => {
      e.preventDefault()
      show()
    }
    window.addEventListener('show-results', onShow)
    // the link was pressed before this listener existed, or the page was opened at #results; out of the effect, as `flushSync` does not flush inside one
    const frame = window.location.hash === '#results' ? requestAnimationFrame(show) : undefined
    return () => {
      window.removeEventListener('show-results', onShow)
      if (frame !== undefined) cancelAnimationFrame(frame)
    }
  }, [show])
  return (
    <div
      className={className ? `workspace ${className}` : 'workspace'}
      data-phone-tab={tab}
      {...(panel && { id: panel.id, role: 'tabpanel', 'aria-labelledby': panel.labelledBy })}
    >
      <div className="workspace-tabs">
        <TabList value={tab} onChange={setTab} role="tablist" layout="fill" className="workspace-tablist">
          {(
            [
              ['inputs', inputsLabel ?? i18n._({ id: 'workspace.inputs', message: 'Inputs' })],
              ['results', resultsName ?? resultsLabel],
              ...(range ? [['range', i18n._({ id: 'workspace.range', message: 'Range' })]] : []),
            ] as const
          ).map(([value, label]) => (
            <Tab key={value} value={value} label={label} id={`${id}-${value}-tab`} panelId={`${id}-${value}`} />
          ))}
        </TabList>
        <div className="workspace-inputs" {...panelOf('inputs')} {...flatPanel}>
          {inputs}
        </div>
        <div className="workspace-results" {...panelOf('results')} {...flatPanel}>
          {/* scrolls on its own from 62em, so it takes focus for keyboard scrolling */}
          <section
            id="results"
            aria-label={resultsLabel}
            // the skip link focuses it; a tab stop only while it scrolls
            tabIndex={-1}
            {...scrollFocus}
            className="workspace-scroll"
          >
            {results}
          </section>
        </div>
        {range && (
          <div className="workspace-range" {...panelOf('range')}>
            {tab === 'range' && range}
          </div>
        )}
      </div>
      {/* Run on the Range tab keeps it open, so the next shot goes on there */}
      <div className="workspace-bar">{bar(tab === 'range' ? () => {} : show)}</div>
    </div>
  )
}

/** In the address bar's fragment, which never reaches the server or its logs, and on the clipboard; `copied` for 2 s. */
export function useCopyLink(query: () => string) {
  const clipboard = useClipboard({ timeout: 2000 })
  return {
    copied: clipboard.copied,
    error: clipboard.error,
    copy: () => {
      // the address bar keeps the link where the clipboard is not allowed (plain http)
      window.history.replaceState(window.history.state, '', `${window.location.pathname}#${query()}`)
      clipboard.copy(window.location.href)
    },
  }
}

/** In the bar's order; from 75em Search, Copy link and Print show as icons, named by their text. */
export function Toolbar({
  search,
  file,
  after,
  link,
}: {
  /** The workbench's record search button. */
  search?: ReactNode
  /** Open and Save (`FileMenu`). */
  file?: ReactNode
  /** Print. */
  after?: ReactNode
  /** The page's `useCopyLink`, shared with the other controls that copy the link. */
  link: ReturnType<typeof useCopyLink>
}) {
  const { i18n } = useLingui()
  const { copied, error, copy } = link
  const label = copied
    ? i18n._({ id: 'workspace.linkCopied', message: 'Link copied' })
    : i18n._({ id: 'workspace.copyLink', message: 'Copy link' })
  return (
    <>
      {file}
      {search}
      <Button
        variant="default"
        className="bar-icon"
        title={label}
        leftSection={copied ? <Check size={18} aria-hidden="true" /> : <LinkIcon size={18} aria-hidden="true" />}
        onClick={copy}
      >
        {label}
      </Button>
      <CopyStatus copied={copied} error={error} />
      {after}
    </>
  )
}
