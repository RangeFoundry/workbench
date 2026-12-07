import { createFileRoute } from '@tanstack/react-router'
import { FederationList } from '../../components/discipline-list.tsx'
import { listHead } from '../-list-route.ts'
import { federationListPage } from '../-pages.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/federations/')({
  validateSearch: searchOf(),
  loader: federationListPage,
  head: () =>
    listHead(
      'Federations',
      'Shooting federations with their rule books and the disciplines and targets read from them.',
    ),
  component: FederationsPage,
})

function FederationsPage() {
  return <FederationList {...Route.useLoaderData()} />
}
