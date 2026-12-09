import { useLingui } from '@lingui/react'
import { Tabs } from '@mantine/core'
import { Fragment, useRef } from 'react'
import { useRouter } from '@/platform/navigation.ts'
import { useAddress } from '@/platform/page-host.tsx'
import { loadEnglish } from '../i18n/lingui.ts'
import { libraryOf, lockerTitle } from '../lib/sections.ts'
import sectionsEnglish from '../locales/en/lib/sections.json' with { type: 'json' }
import { useRoute } from './use-route.ts'
import { useTabInView } from './use-tab-in-view.ts'

loadEnglish(sectionsEnglish)

/** A tab keeps `q`, so one search follows the user across the kinds; manual activation, so the arrow keys move without opening each tab they pass. */
export function LibraryTabs() {
  const route = useRoute()
  const router = useRouter()
  const address = useAddress()
  const { i18n } = useLingui()
  const page = libraryOf(route)
  const list = useRef<HTMLDivElement>(null)
  useTabInView(list, route)
  if (!page?.tabs) return null
  return (
    <Tabs
      value={route}
      activateTabWithKeyboard={false}
      className="library-tabs"
      onChange={(href) => {
        if (!href || href === route) return
        // read at the click: the list keeps its search in the address without rendering again
        const q = new URLSearchParams(address.search()).get('q')
        router.push(q ? `${href}?${new URLSearchParams({ q })}` : href)
      }}
    >
      <Tabs.List ref={list} aria-label={i18n._(page.label)}>
        {page.tabs.map((tab, i) => (
          <Fragment key={tab.href}>
            {/* the tabs' own names say the rest: a heading in a tab list is no tab */}
            {tab.locker && !page.tabs?.[i - 1]?.locker && (
              <span className="library-tabs-group" aria-hidden="true">
                {i18n._(lockerTitle)}
              </span>
            )}
            <Tabs.Tab value={tab.href}>{i18n._(tab.label)}</Tabs.Tab>
          </Fragment>
        ))}
      </Tabs.List>
    </Tabs>
  )
}
