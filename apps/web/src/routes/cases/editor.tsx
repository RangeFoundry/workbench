import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useRouter } from '@/platform/navigation.ts'
import { useAddress } from '@/platform/page-host.tsx'
import { titleTemplate } from '../../lib/title-template.ts'
import { PlaceholderPage } from '../-placeholder.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/cases/editor')({
  validateSearch: searchOf('record'),
  head: () => ({ meta: [{ title: titleTemplate.replace('%s', 'Brass') }, { name: 'robots', content: 'noindex' }] }),
  component: CaseEditorMoved,
})

/** The brass group editor's old address: `/cases` opens the group of `?record=` beside its list. */
function CaseEditorMoved() {
  const router = useRouter()
  const address = useAddress()
  useEffect(() => router.replace(`/cases${address.search()}`), [router, address])
  return <PlaceholderPage />
}
