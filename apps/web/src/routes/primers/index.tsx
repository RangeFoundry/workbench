import { createFileRoute } from '@tanstack/react-router'
import { PrimerList } from '../../components/primer-list.tsx'
import { listHead } from '../-list-route.ts'
import { primerListPage } from '../-pages.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/primers/')({
  validateSearch: searchOf(),
  loader: primerListPage,
  head: () =>
    listHead(
      'Primers',
      'Primer products by manufacturer, with size, magnum flag, cup and priming compound, each with its sources.',
    ),
  component: PrimersPage,
})

function PrimersPage() {
  return <PrimerList {...Route.useLoaderData()} />
}
