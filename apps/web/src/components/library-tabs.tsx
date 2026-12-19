import { Tab, TabList } from '@astryxdesign/core/TabList'
import { useLingui } from '@lingui/react'
import { useRouter } from '@/platform/navigation.ts'
import { useAddress } from '@/platform/page-host.tsx'
import { loadEnglish } from '../i18n/lingui.ts'
import { libraryOf } from '../lib/sections.ts'
import sectionsEnglish from '../locales/en/lib/sections.json' with { type: 'json' }
import { useRoute } from './use-route.ts'

loadEnglish(sectionsEnglish)

/** A navigation strip that keeps the current tab in view; a tab keeps `q`, so one search follows the user across the kinds. */
export function LibraryTabs() {
  const route = useRoute()
  const router = useRouter()
  const address = useAddress()
  const { i18n } = useLingui()
  const page = libraryOf(route)
  if (!page?.tabs) return null
  return (
    <div className="library-tabs">
      <TabList
        value={route}
        aria-label={i18n._(page.label)}
        onChange={(href) => {
          if (href === route) return
          // read at the click: the list keeps its search in the address without rendering again
          const q = new URLSearchParams(address.search()).get('q')
          router.push(q ? `${href}?${new URLSearchParams({ q })}` : href)
        }}
      >
        {page.tabs.map((tab) => (
          <Tab key={tab.href} value={tab.href} label={i18n._(tab.label)} />
        ))}
      </TabList>
    </div>
  )
}
