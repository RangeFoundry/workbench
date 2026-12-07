import { createFileRoute } from '@tanstack/react-router'
import { Loading } from '../../components/states.tsx'
import { TargetFaceList } from '../../components/target-face-list.tsx'
import { listHead } from '../-list-route.ts'
import { targetListPage } from '../-pages.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/targets/')({
  validateSearch: searchOf(),
  loader: targetListPage,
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
