import { createFileRoute } from '@tanstack/react-router'
import { DisciplineList } from '../../components/discipline-list.tsx'
import { Loading } from '../../components/states.tsx'
import type {
  CaliberClassSummary,
  DisciplineRecord,
  FederationListItem,
} from '../../lib/disciplines.ts'
import type { MappingSummary } from '../../lib/face-disciplines.ts'
import { disciplineListData } from '../../lib/list-page-data.ts'
import { readList } from '../-data.ts'
import { listHead } from '../-list-route.ts'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/disciplines/')({
  validateSearch: searchOf(),
  loader: async () => {
    const l = await readList<{
      disciplines: DisciplineRecord[]
      federations: FederationListItem[]
      mappings: MappingSummary[]
      classes: CaliberClassSummary[]
      faces: { id: string; name: string }[]
    }>('disciplines')
    return disciplineListData(l.disciplines, l.federations, l.mappings, l.classes, l.faces)
  },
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
