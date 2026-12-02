import { useLingui } from '@lingui/react'
import { Anchor, Button } from '@mantine/core'
import { useMergedRef } from '@mantine/hooks'
import { CircleQuestionMark, Info, TriangleExclamationPoint } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { msg } from '../i18n/translate.ts'
import { howCloseGuide } from '../lib/docs-url.ts'
import { controlSize } from '../lib/theme.ts'
import type { ResultNotesDialog } from './result-notes-dialog.tsx'
import { useScrolls } from './states.tsx'
import { useResult } from './workbench-context.ts'
import { type NoteKind, type Outcome, resultNotes } from './workbench-outcome.ts'

/** The icon and word of each kind, so color is never the only cue, and its group's heading. */
export const noteLooks: Record<
  NoteKind,
  { word: ReturnType<typeof msg>; group: ReturnType<typeof msg>; Icon: typeof Info }
> = {
  warning: { word: msg('Warning'), group: msg('Warnings'), Icon: TriangleExclamationPoint },
  message: { word: msg('Message'), group: msg('Messages'), Icon: CircleQuestionMark },
  note: { word: msg('Note'), group: msg('result\u0004Notes'), Icon: Info },
}

/** Whether an entry of `list` ends in an ellipsis: on a phone each note is one line (globals.css); `lines` remeasures when the notes change. */
function useCutEntry(list: HTMLElement | null, lines: string) {
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    if (!list) return
    const measure = () => setCut([...list.children].some((c) => c.scrollWidth > c.clientWidth))
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(list)
    return () => resize.disconnect()
  }, [list, lines])
  return cut
}

/** A box of fixed height, so a step, an input or a unit change moves nothing below; More opens each entry with its reason, the guide on how close a result is linked in its place without More. */
export function ResultNotes({ ok }: { ok: Extract<Outcome, { kind: 'ok' }> }) {
  const { warnings, system } = useResult()
  const { t, tn } = useTranslation()
  const { i18n } = useLingui()
  const notes = resultNotes(ok, warnings ?? [], system, t, i18n)
  const { ref, scrolls } = useScrolls()
  const [list, setList] = useState<HTMLElement | null>(null)
  const cut = useCutEntry(list, notes.map((n) => n.line).join('\n'))
  const listRef = useMergedRef(ref, setList)
  const more = useRef<HTMLButtonElement>(null)
  const [Dialog, setDialog] = useState<typeof ResultNotesDialog>()
  const [open, setOpen] = useState(false)
  const first = notes[0]
  const hasMore = scrolls || cut || notes.some((n) => n.text)
  return (
    <fieldset aria-label={t('Result notes')} className="result-notes screen-only">
      {/* the count and the most important entry, announced when a run brings a new warning */}
      <p className="visually-hidden" role={ok.announce ? 'status' : undefined}>
        {first &&
          `${tn(notes.length, '{count} result note', '{count} result notes')}: ${t(noteLooks[first.kind].word)}: ${first.line}`}
      </p>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a list that scrolls takes focus, so the keyboard can scroll it */}
      <ul ref={listRef} tabIndex={scrolls ? 0 : undefined} aria-label={t('Result notes')}>
        {notes.length === 0 && (
          <li className="result-notes-none">{t('No notes for this result.')}</li>
        )}
        {notes.map((n) => {
          const { word, Icon } = noteLooks[n.kind]
          return (
            <li key={`${n.kind}:${n.line}`} data-kind={n.kind}>
              <Icon size={14} aria-hidden="true" />
              <span className="message-label">{t(word)}:</span> {n.line}
            </li>
          )
        })}
      </ul>
      {/* More and the guide link share one cell as wide as the wider, so a swap changes no width and the list cannot start and stop scrolling over it; without a docs site More is alone, and only there when needed. */}
      {(hasMore || howCloseGuide) && (
        <div className="result-notes-control">
          <Button
            ref={more}
            data-hidden={hasMore ? undefined : true}
            variant="default"
            size={controlSize.row.button}
            aria-haspopup="dialog"
            onClick={() =>
              // a plain import() on first open keeps the dialog out of the route's first load
              Dialog
                ? setOpen(true)
                : import('./result-notes-dialog.tsx').then((m) => {
                    setDialog(() => m.ResultNotesDialog)
                    setOpen(true)
                  })
            }
          >
            {t('More ({count})', { count: notes.length })}
          </Button>
          {/* without More the dialog that links the guide is out of reach: the link in its place */}
          {howCloseGuide && (
            <Anchor
              data-hidden={hasMore ? true : undefined}
              href={howCloseGuide}
              target="_blank"
              rel="noopener"
              size="sm"
            >
              {t('How close a result is')}
            </Anchor>
          )}
        </div>
      )}
      {Dialog && (
        <Dialog
          notes={notes}
          opened={open}
          onClose={() => {
            setOpen(false)
            // the dialog mounts already open on first use, so it has no button to return to
            more.current?.focus()
          }}
        />
      )}
    </fieldset>
  )
}
