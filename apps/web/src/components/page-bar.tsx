import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { type PageBarProps, PageBar as UiPageBar } from '@rangefoundry/ui'
import { useEffect } from 'react'
import { usePageHost } from '@/platform/page-host.tsx'
import { titleTemplate } from '../lib/title-template.ts'
import { UnitsSwitch } from './units-switch.tsx'

/** ui's `PageBar` with the app's title (a record's name as published, or a catalogue message the tab title follows) and, from 48em, the units switch at its end. */
export function PageBar({
  title: given,
  translated,
  ...bar
}: Omit<PageBarProps, 'title'> &
  (
    | {
        /** The h1: a record's name, as published. */
        title: string
        translated?: false
      }
    | {
        /** The h1: a message of the catalogue (a list's title), which the language shown translates. */
        title: MessageDescriptor
        translated: true
      }
  )) {
  const { i18n } = useLingui()
  const title = translated ? i18n._(given) : given
  const hosted = usePageHost() !== undefined
  // React writes the head's English title back after hydration: keep the tab in the language shown; a page in a host leaves the tab to the host
  useEffect(() => {
    if (!translated || hosted) return
    const wanted = titleTemplate.replace('%s', title)
    const keep = () => {
      if (document.title !== wanted) document.title = wanted
    }
    keep()
    const head = new MutationObserver(keep)
    head.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => head.disconnect()
  }, [translated, title, hosted])
  return <UiPageBar title={title} {...bar} end={<UnitsSwitch />} />
}
