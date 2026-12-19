import { Button } from '@astryxdesign/core/Button'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { useLingui } from '@lingui/react'
import { useClipboard, useMediaQuery } from '@mantine/hooks'
import { Check, Link as LinkIcon } from 'lucide-react'
import { type ReactNode, type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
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

/** Below 48em inputs and results switch via Astryx TabList; from 48em both panels sit side by side. */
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
  range?: ReactNode
  bar: (show: () => void) => ReactNode
  ref?: Ref<WorkspaceHandle>
  inputsLabel?: string
  resultsLabel?: string
  className?: string
  panel?: { id: string; labelledBy: string } | undefined
}) {
  const { i18n } = useLingui()
  const resultsLabel = i18n._({ id: 'workspace.results', message: 'Results' })
  const wide = useMediaQuery('(width >= 48em)')
  const flatPanel = wide ? ({ role: 'group' } as const) : ({ role: 'tabpanel' } as const)
  const [tab, setTab] = useState('inputs')
  useImperativeHandle(ref, () => ({ showInputs: () => setTab('inputs'), showRange: () => setTab('range') }), [])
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
      <div className="workspace-tabs">
        <div className="workspace-tablist">
          <TabList value={tab} onChange={(v) => setTab(v || 'inputs')} layout="fill" size="sm" hasDivider>
            <Tab
              value="inputs"
              panelId="workspace-panel-inputs"
              label={inputsLabel ?? i18n._({ id: 'workspace.inputs', message: 'Inputs' })}
            />
            <Tab value="results" panelId="workspace-panel-results" label={resultsName ?? resultsLabel} />
            {range && (
              <Tab
                value="range"
                panelId="workspace-panel-range"
                label={i18n._({ id: 'workspace.range', message: 'Range' })}
              />
            )}
          </TabList>
        </div>
        <div
          id="workspace-panel-inputs"
          className="workspace-inputs"
          style={wide || tab === 'inputs' ? undefined : { display: 'none' }}
          {...flatPanel}
        >
          {inputs}
        </div>
        <div
          id="workspace-panel-results"
          className="workspace-results"
          style={wide || tab === 'results' ? undefined : { display: 'none' }}
          {...flatPanel}
        >
          <section id="results" aria-label={resultsLabel} tabIndex={-1} {...scrollFocus} className="workspace-scroll">
            {results}
          </section>
        </div>
        {range && (
          <div
            id="workspace-panel-range"
            role="tabpanel"
            className="workspace-range"
            style={tab === 'range' ? undefined : { display: 'none' }}
          >
            {tab === 'range' && range}
          </div>
        )}
      </div>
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
      window.history.replaceState(window.history.state, '', `${window.location.pathname}#${query()}`)
      clipboard.copy(window.location.href)
    },
  }
}

/** In the bar's order; Copy link uses Astryx Button. */
export function Toolbar({
  search,
  file,
  after,
  link,
}: {
  search?: ReactNode
  file?: ReactNode
  after?: ReactNode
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
      <span className="bar-icon">
        <Button
          variant="secondary"
          size="sm"
          label={label}
          tooltip={label}
          icon={copied ? <Check size={16} aria-hidden="true" /> : <LinkIcon size={16} aria-hidden="true" />}
          onClick={copy}
        />
      </span>
      <CopyStatus copied={copied} error={error} />
      {after}
    </>
  )
}
