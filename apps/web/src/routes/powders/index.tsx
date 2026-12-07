import { createFileRoute } from '@tanstack/react-router'
import { PowderList } from '../../components/powder-list.tsx'
import { listHead } from '../-list-route.ts'
import { powderListPage } from '../-pages.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/powders/')({
  validateSearch: searchOf(),
  loader: powderListPage,
  head: () =>
    listHead(
      'Powders',
      'Propellants with form, base and a burn-rate order from fitted model parameters; each powder page lists the recorded properties with their sources.',
    ),
  component: PowdersPage,
})

function PowdersPage() {
  return <PowderList {...Route.useLoaderData()} />
}
