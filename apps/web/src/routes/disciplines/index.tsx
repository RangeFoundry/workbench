import { createFileRoute } from '@tanstack/react-router'
import { DisciplineList } from '../../components/discipline-list.tsx'
import { Loading } from '../../components/states.tsx'
import { listHead } from '../-list-route.ts'
import { disciplineListPage } from '../-pages.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/disciplines/')({
  validateSearch: searchOf(),
  loader: disciplineListPage,
  pendingComponent: () => <Loading what="disciplines" />,
  head: () =>
    listHead(
      'Disciplines',
      'Rule-book disciplines of the shooting federations with distance, category, caliber classes and the targets they are shot on, each with its sources.',
    ),
  component: DisciplinesPage,
})

function DisciplinesPage() {
  return <DisciplineList {...Route.useLoaderData()} />
}
