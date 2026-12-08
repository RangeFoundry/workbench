import { Accordion } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { type FocusEvent, type ReactNode, useLayoutEffect, useState } from 'react'

type GridSection = { key: string; title: string; content: ReactNode }

/** The help of a focused field: its label and its description, as screen readers get them. */
export function helpOf(el: Element) {
  const label = (el as HTMLInputElement).labels?.[0]?.textContent
  const text = (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => (id ? document.getElementById(id)?.textContent : ''))
    .filter(Boolean)
    .join(' ')
  return label && text ? `${label}: ${text}` : undefined
}

/** The focused field's help, read again after each commit: an edit or a language switch changes its text. */
export function useFocusedHelp() {
  const [focused, setFocused] = useState<Element>()
  const [help, setHelp] = useState<string>()
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs after every commit by design; the state changes only when the text does
  useLayoutEffect(() => {
    const text = focused && helpOf(focused)
    if (text !== help) setHelp(text)
  })
  return {
    help,
    onFocus: (e: FocusEvent) => setFocused(e.target),
    onBlur: () => setFocused(undefined),
  }
}

/** An Accordion only on phones; `message` sits under the head and scrolls with the fields; the foot's reserved line shows the focused field's help (a tap focuses too) and keeps its height, so nothing moves. */
export function PropertyGrid({
  title,
  head,
  sections,
  message,
}: {
  title?: string
  /** Above the sections, such as the start-from search. */
  head?: ReactNode
  sections: GridSection[]
  message?: string | undefined
}) {
  const phone = useMediaQuery('(width < 48em)', false, { getInitialValueInEffect: false })
  const { help, onFocus, onBlur } = useFocusedHelp()
  return (
    <div className="prop-form page-panel" onFocus={onFocus} onBlur={onBlur}>
      {title && (
        <div className="page-panel-head">
          <h2 className="page-panel-title record-heading">{title}</h2>
        </div>
      )}
      {head}
      {message && <p className="grid-message">{message}</p>}
      {phone ? (
        <Accordion
          multiple
          defaultValue={sections.map((s) => s.key)}
          order={title ? 3 : 2}
          className="panels"
        >
          {sections.map((s) => (
            <Accordion.Item key={s.key} value={s.key}>
              <Accordion.Control>{s.title}</Accordion.Control>
              <Accordion.Panel>{s.content}</Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      ) : (
        sections.map((s) => {
          const Heading = title ? 'h3' : 'h2'
          return (
            <div key={s.key}>
              <Heading className="prop-head">{s.title}</Heading>
              {s.content}
            </div>
          )
        })
      )}
      {/* the help repeats the field's description, which screen readers have already */}
      <p className="grid-help">{help && <span aria-hidden="true">{help}</span>}</p>
    </div>
  )
}
