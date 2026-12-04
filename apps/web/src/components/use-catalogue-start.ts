import type { MessageDescriptor } from '@lingui/core'
import { useCallback, useRef } from 'react'

/** The line shown in place of a design a catalogue record does not start. */
export interface LoadNote {
  loadNote: MessageDescriptor
}

/** How a designer starts from a catalogue record. */
export interface CatalogueStart<D> {
  /** The design of a catalogue record, or the line shown when it does not start one; throws when it cannot be read. */
  load: (id: string) => Promise<D | LoadNote>
  loadingText: MessageDescriptor
  failText: MessageDescriptor
}

/** `start(id)` says `loadingText`, then hands the record's design to `show` and clears the line, else says the load note or `failText`; a later start, or `cancel`, drops an earlier one still loading. */
export function useCatalogueStart<D>(
  setup: CatalogueStart<D>,
  say: (line: MessageDescriptor | undefined) => void,
  show: (design: D) => unknown,
) {
  const latest = useRef({ setup, say, show })
  latest.current = { setup, say, show }
  const started = useRef<object>(undefined)

  const start = useCallback(async (id: string) => {
    const { setup, say, show } = latest.current
    const token = {}
    started.current = token
    say(setup.loadingText)
    try {
      const design = await setup.load(id)
      if (started.current !== token) return
      if (typeof design === 'object' && design !== null && 'loadNote' in design)
        return say(design.loadNote)
      await show(design)
      say(undefined)
    } catch {
      if (started.current === token) say(setup.failText)
    }
  }, [])
  const cancel = useCallback(() => {
    started.current = undefined
  }, [])
  return { start, cancel }
}
