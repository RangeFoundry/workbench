import { Button } from '@astryxdesign/core/Button'
import { InputGroup, InputGroupText } from '@astryxdesign/core/InputGroup'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from '../i18n/language.ts'
import { msg } from '../i18n/translate.ts'
import { type Lots, noteText } from '../lib/load-notes.ts'
import { Message } from './states.tsx'
import { useLoad, useResult } from './workbench-context.ts'

const lotLabels = {
  powder: msg('Powder lot'),
  primer: msg('Primer lot'),
  case: msg('Case lot'),
  bullet: msg('Bullet lot'),
} as const

const addLabels = {
  powder: msg('Add lot for the powder'),
  primer: msg('Add lot for the primer'),
  case: msg('Add lot for the case'),
  bullet: msg('Add lot for the bullet'),
} as const

/** The lot under its component's record choice: an empty one stays behind Add lot until asked for. */
export function LotField({ lot, head = false }: { lot: keyof Lots; head?: boolean }) {
  const { t } = useTranslation()
  const {
    loadNotes: { lots, setLots },
  } = useLoad()
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const added = useRef(false)
  useEffect(() => {
    if (!open || !added.current) return
    added.current = false
    input.current?.focus()
  }, [open])
  const hidden = !open && !lots[lot].trim()
  const anchor = useRef<HTMLSpanElement>(null)
  const [headEl, setHeadEl] = useState<Element | null>(null)
  useLayoutEffect(() => {
    if (head && hidden) setHeadEl(anchor.current?.closest('.panel')?.querySelector('.panel-head') ?? null)
  }, [head, hidden])
  const add = () => {
    added.current = true
    setOpen(true)
  }
  if (hidden && head)
    return (
      <span ref={anchor} hidden>
        {headEl &&
          createPortal(
            <span className="lot-head-add">
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus size={14} aria-hidden="true" />}
                label={t(addLabels[lot])}
                onClick={add}
              >
                {t('Lot')}
              </Button>
            </span>,
            headEl,
          )}
      </span>
    )
  if (hidden)
    return (
      <div className="lot-row">
        <span className="lot-add">
          <Button
            variant="ghost"
            size="sm"
            icon={<Plus size={14} aria-hidden="true" />}
            label={t(addLabels[lot])}
            onClick={add}
          >
            {t('Add lot')}
          </Button>
        </span>
      </div>
    )
  return (
    <div className="lot-row">
      <div className="lot-field">
        <InputGroup label={t(lotLabels[lot])} isLabelHidden size="sm">
          <InputGroupText>{t('Lot')}</InputGroupText>
          <TextInput
            ref={input}
            size="sm"
            label={t(lotLabels[lot])}
            isLabelHidden
            aria-label={t(lotLabels[lot])}
            value={lots[lot]}
            onChange={(next) => setLots({ ...lots, [lot]: next.slice(0, 200) })}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
          />
        </InputGroup>
      </div>
    </div>
  )
}

/** The lot numbers of the load, saved with it and kept with each chronograph session. */
export function LoadLots() {
  const { t } = useTranslation()
  const {
    loadNotes: { lots, setLots },
  } = useLoad()
  return (
    <fieldset className="load-lots">
      <legend>{t('Lots')}</legend>
      <div className="field-row">
        {(['powder', 'primer', 'case', 'bullet'] as const).map((lot) => (
          <TextInput
            key={lot}
            size="sm"
            label={t(lotLabels[lot])}
            value={lots[lot]}
            onChange={(next) => setLots({ ...lots, [lot]: next.slice(0, 200) })}
          />
        ))}
      </div>
    </fieldset>
  )
}

/** `session` (a reference) shows that session's alone; a note is dismissed for its session. */
export function SessionNotes({ session }: { session?: string }) {
  const { t } = useTranslation()
  const { loadNotes, system } = useResult()
  const notes = loadNotes.notes.filter((n) => session === undefined || n.session === session)
  if (notes.length === 0) return null
  return (
    <div className="session-notes">
      {notes.map((n) => (
        <Message key={`${n.session} ${n.rule}`} severity="info" announce={false}>
          {noteText(n, loadNotes.sessionName, system, t)}
          <div style={{ marginTop: 'var(--space-xs)' }}>
            <Button
              variant="secondary"
              size="sm"
              label={t('Dismiss the note on {session}: {rule}', {
                session: loadNotes.sessionName(n.session),
                rule: n.rule,
              })}
              onClick={() => loadNotes.dismiss(n.session, n.rule)}
            >
              {t('Dismiss')}
            </Button>
          </div>
        </Message>
      ))}
    </div>
  )
}
