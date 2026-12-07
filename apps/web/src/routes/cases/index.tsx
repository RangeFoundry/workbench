import { createFileRoute } from '@tanstack/react-router'
import { CaseList } from '../../components/case-list.tsx'
import { listHead } from '../-list-route.ts'
import { caseListPage } from '../-pages.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/cases/')({
  validateSearch: searchOf(),
  loader: caseListPage,
  head: () =>
    listHead(
      'Brass',
      'Brass by cartridge, with material, primer pocket, flash hole, mass and the water capacity the manufacturer states, each with its sources.',
    ),
  component: CasesPage,
})

function CasesPage() {
  return <CaseList {...Route.useLoaderData()} />
}
