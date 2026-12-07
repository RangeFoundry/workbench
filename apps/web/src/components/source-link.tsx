import { useLingui } from '@lingui/react'
import type { Source } from '@rangefoundry/schema'
import { loadEnglish } from '../i18n/lingui.ts'
import { sourceTitle } from '../lib/confidence.ts'
import englishMessages from '../locales/en/components/source-link.json' with { type: 'json' }

loadEnglish(englishMessages)

export { sourceTitle }

/** A source title, linked when it has a URL, and its page. */
export function SourceLink({ source }: { source: Source }) {
  const { i18n } = useLingui()
  const title = sourceTitle(source, i18n)
  return (
    <>
      {source.url ? <a href={source.url}>{title}</a> : title}
      {source.page &&
        i18n._({ id: 'sourceLink.page', message: ', page {page}', values: { page: source.page } })}
    </>
  )
}
