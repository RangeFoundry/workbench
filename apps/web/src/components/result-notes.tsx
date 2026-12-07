import { useLingui } from '@lingui/react'
import { ActionIcon, Anchor, Button } from '@mantine/core'
import { CircleQuestionMark, Info, TriangleExclamationPoint } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { msg } from '../i18n/translate.ts'
import { howCloseGuide } from '../lib/docs-url.ts'
import { specText } from '../lib/field-spec.ts'
import { interiorFields } from '../lib/interior-input.ts'
import { controlSize } from '../lib/theme.ts'
import type { WarningField } from '../lib/warning-field.ts'
import { useResult } from './workbench-context.ts'
import { type NoteKind, noteKinds, type Outcome, type ResultNote } from './workbench-outcome.ts'

/** The icon and word of each kind, so color is never the only cue. */
const noteLooks: Record<NoteKind, { word: ReturnType<typeof msg>; Icon: typeof Info }> = {
  warning: { word: msg('Warning'), Icon: TriangleExclamationPoint },
  message: { word: msg('Message'), Icon: CircleQuestionMark },
  note: { word: msg('Note'), Icon: Info },
}

/** The name of the input a note concerns, as its card labels it. */
function useFieldName() {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  return (field: WarningField) => {
    if (field === 'model') return t('Model parameters')
    if (field === 'bulletLength') return t('Bullet length')
    const spec = interiorFields.find((s) => s.key === field)
    return spec ? specText(spec.label, i18n) : field
  }
}

/** The way to the input a note concerns, named as its card labels it. */
function FieldButton({ field }: { field: WarningField }) {
  const { focusField } = useResult()
  const { t } = useTranslation()
  const fieldName = useFieldName()
  return (
    <Button
      variant="default"
      size={controlSize.row.button}
      // starts with the visible text (WCAG 2.5.3)
      aria-label={t('{field}: go to the field', { field: fieldName(field) })}
      onClick={() => focusField(field)}
    >
      {fieldName(field)}
    </Button>
  )
}

/** One note of the open list: its sentence, the way to the input it concerns, and its reason on demand. */
function NoteEntry({ note }: { note: ResultNote }) {
  const { t } = useTranslation()
  const [reason, setReason] = useState(false)
  const id = useId()
  const { word, Icon } = noteLooks[note.kind]
  const { field } = note
  return (
    <li data-kind={note.kind}>
      <Icon size={14} aria-hidden="true" />
      <span id={`${id}-line`} className="result-note-line">
        <span className="message-label">{t(word)}:</span> {note.line}
      </span>
      {(field || note.text) && (
        <span className="result-note-actions">
          {field && <FieldButton field={field} />}
          {note.text && (
            <ActionIcon
              variant="default"
              size={controlSize.row.icon}
              aria-label={t('Reason')}
              aria-describedby={`${id}-line`}
              aria-expanded={reason}
              aria-controls={`${id}-reason`}
              onClick={() => setReason((v) => !v)}
            >
              <Info size={14} aria-hidden="true" />
            </ActionIcon>
          )}
        </span>
      )}
      {note.text && (
        <p id={`${id}-reason`} className="result-note-reason" hidden={!reason}>
          {note.text}
        </p>
      )}
    </li>
  )
}

/** The line's text: the first warning's sentence, said when a run brings it, else the counts. */
function LineText({
  notes,
  counts,
  announce,
}: {
  notes: ResultNote[]
  counts: string[]
  announce: boolean
}) {
  const { t, tn } = useTranslation()
  const first = notes[0]
  // a warning is said by its visible line
  if (first?.kind === 'warning')
    return (
      <span
        className="result-notes-counts"
        role={announce ? 'status' : undefined}
        // the whole sentence on hover where a low window cuts the line (globals.css)
        title={`${t('Warning')}: ${first.line}`}
      >
        <span className="message-label">{t('Warning')}:</span> {first.line}
      </span>
    )
  return (
    <>
      {/* the count and the most important entry, announced when a run brings a new one */}
      <p className="visually-hidden" role={announce ? 'status' : undefined}>
        {first &&
          `${tn(notes.length, '{count} result note', '{count} result notes')}: ${t(noteLooks[first.kind].word)}: ${first.line}`}
      </p>
      <span className="result-notes-counts">
        {first ? counts.join(', ') : t('No notes for this result.')}
      </span>
    </>
  )
}

/** One line with the first warning's sentence, else the count of each kind at a fixed height, so a step, an input or a unit change moves nothing below; Show opens every note in the page flow under it. */
export function ResultNotes({ ok }: { ok: Extract<Outcome, { kind: 'ok' }> }) {
  const { resultNotes: notes = [] } = useResult()
  const { t, tn } = useTranslation()
  const [open, setOpen] = useState(false)
  const id = useId()
  const first = notes[0]
  const warning = first?.kind === 'warning' ? first : undefined
  const [warnings, messages, plain] = noteKinds.map(
    (kind) => notes.filter((n) => n.kind === kind).length,
  )
  const counts = [
    warnings ? tn(warnings, '{count} warning', '{count} warnings') : '',
    messages ? tn(messages, '{count} message', '{count} messages') : '',
    plain ? tn(plain, '{count} note', '{count} notes') : '',
  ].filter(Boolean)
  const Icon = noteLooks[first?.kind ?? 'note'].Icon
  return (
    <>
      <div
        role="group"
        aria-label={t('Result notes')}
        className="result-notes screen-only"
        data-kind={first?.kind}
        data-warnings={warnings}
        data-messages={messages}
        data-notes={plain}
      >
        <Icon size={16} aria-hidden="true" />
        <LineText notes={notes} counts={counts} announce={ok.announce} />
        {warning?.field && <FieldButton field={warning.field} />}
        {first ? (
          <Button
            variant="default"
            size={controlSize.row.button}
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((v) => !v)}
          >
            {open
              ? t('Hide')
              : warning
                ? t('Show all ({count})', { count: notes.length })
                : t('Show')}
          </Button>
        ) : (
          // without a note there is no list for the guide to end: the link stands in the line
          howCloseGuide && (
            <Anchor href={howCloseGuide} target="_blank" rel="noopener" size="sm">
              {t('How close a result is')}
            </Anchor>
          )
        )}
      </div>
      <ul
        id={id}
        className="result-notes-list screen-only"
        aria-label={t('Result notes')}
        hidden={!open || !first}
      >
        {notes.map((n) => (
          <NoteEntry key={`${n.kind}:${n.line}`} note={n} />
        ))}
        {howCloseGuide && (
          <li className="result-notes-guide">
            <Anchor href={howCloseGuide} target="_blank" rel="noopener" size="sm">
              {t('How close a result is')}
            </Anchor>
          </li>
        )}
      </ul>
    </>
  )
}
