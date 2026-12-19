import { Layout, LayoutContent, LayoutPanel } from '@astryxdesign/core/Layout'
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

/** Unified Astryx Layout across all viewports (no hydration tree swap): side-by-side split from 62em, stacked 48em–62em, and Astryx TabList below 48em, with window-only scrolling. */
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
  const inputsTabLabel = inputsLabel ?? i18n._({ id: 'workspace.inputs', message: 'Inputs' })
  const resultsTabLabel = resultsName ?? resultsLabel
  const rangeTabLabel = i18n._({ id: 'workspace.range', message: 'Range' })
  // Only ARIA roles change on wide viewports; layout geometry is pure CSS so SSR and first paint match with zero CLS.
  const wide = useMediaQuery('(width >= 48em)')
  const panelRole = wide ? 'group' : 'tabpanel'
  const [tab, setTab] = useState('inputs')
  const baseId = useId()
  const inputsPanelId = `${baseId}-inputs`
  const resultsPanelId = `${baseId}-results`
  const rangePanelId = `${baseId}-range`

  useImperativeHandle(ref, () => ({ showInputs: () => setTab('inputs'), showRange: () => setTab('range') }), [])
  // from 48em both panels show and the tab list is gone: a Range tab left open would hide
  useEffect(() => {
    if (!range) return
    const mq = matchMedia('(width >= 48em)')
    const leave = () => mq.matches && setTab((open) => (open === 'range' ? 'inputs' : open))
    mq.addEventListener('change', leave)
    return () => mq.removeEventListener('change', leave)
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
      <Layout
        height="auto"
        padding={0}
        className="astryx-workbench-layout"
        header={
          <div className="workspace-tablist">
            <TabList role="tablist" layout="fill" hasDivider value={tab} onChange={setTab}>
              <Tab value="inputs" label={inputsTabLabel} panelId={inputsPanelId} />
              <Tab value="results" label={resultsTabLabel} panelId={resultsPanelId} />
              {range && <Tab value="range" label={rangeTabLabel} panelId={rangePanelId} />}
            </TabList>
          </div>
        }
        start={
          <LayoutPanel
            width="var(--astryx-inputs-width, 21rem)"
            hasDivider
            isScrollable={false}
            padding={0}
            role={panelRole}
            className="workspace-inputs astryx-workbench-inputs"
          >
            <div id={inputsPanelId}>{inputs}</div>
          </LayoutPanel>
        }
        content={
          <LayoutContent
            isScrollable={false}
            padding={0}
            role={panelRole}
            className="workspace-results astryx-workbench-results"
          >
            <section id="results" aria-label={resultsLabel} tabIndex={-1} {...scrollFocus} className="workspace-scroll">
              <div id={resultsPanelId}>{results}</div>
            </section>
          </LayoutContent>
        }
      />
      {range && (
        <div id={rangePanelId} role="tabpanel" className="workspace-range">
          {tab === 'range' && range}
        </div>
      )}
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
