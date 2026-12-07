import { createFileRoute } from '@tanstack/react-router'
import { GroupsPage } from '../components/groups-page.tsx'
import { listHead } from './-list-route.ts'
import { searchOf } from './-search.ts'

export const Route = createFileRoute('/groups')({
  validateSearch: searchOf('face', 'event', 'units'),
  head: () =>
    listHead(
      'Shot groups',
      'Shot groups on a target photo or a drawn target: calibration with perspective, shots, points of aim and group statistics, kept in this browser.',
    ),
  component: GroupsPage,
})
