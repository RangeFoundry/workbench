import type { TargetFace } from '@rangefoundry/schema'
import { createFileRoute } from '@tanstack/react-router'
import { Loading } from '../../components/states.tsx'
import { TargetFaceList } from '../../components/target-face-list.tsx'
import type { FederationListItem } from '../../lib/disciplines.ts'
import type { DisciplineSummary, MappingSummary } from '../../lib/face-disciplines.ts'
import { targetListData } from '../../lib/list-page-data.ts'
import { readList } from '../-data.ts'
import { listHead } from '../-list-route.ts'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/targets/')({
  validateSearch: searchOf(),
  loader: async () => {
    const l = await readList<{
      faces: TargetFace[]
      mappings: MappingSummary[]
      federations: FederationListItem[]
      disciplines: DisciplineSummary[]
    }>('targets')
    return targetListData(l.faces, l.mappings, l.federations, l.disciplines)
  },
  pendingComponent: () => <Loading what="target faces" />,
  head: () =>
    listHead(
      'Targets',
      'Rule-book targets with ring diameters, black area, distances and the disciplines shot on them, each with its sources.',
    ),
  component: TargetsPage,
})

function TargetsPage() {
  return <TargetFaceList {...Route.useLoaderData()} />
}
