import { useLingui } from '@lingui/react'
import { Anchor } from '@mantine/core'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/repository-link.json' with { type: 'json' }

loadEnglish(englishMessages)

/** The source code's link in Settings, About; nothing without a URL. */
export function RepositoryLink({ url }: { url?: string | undefined }) {
  const { i18n } = useLingui()
  if (!url) return null
  return (
    <Anchor href={url} size="sm">
      {i18n._({ id: 'repositoryLink.label', message: 'Source code on GitHub' })}
    </Anchor>
  )
}
