import { createFileRoute } from '@tanstack/react-router'
import { CompetitionEvents } from '../components/competition-events.tsx'
import { listHead } from './-list-route.ts'
import { eventsPage } from './-pages.tsx'
import { searchOf } from './-search.ts'

export const Route = createFileRoute('/events')({
  validateSearch: searchOf(),
  loader: eventsPage,
  head: () =>
    listHead(
      'Competition events',
      'Your competition events with ring series or practical stages and their totals, kept in this browser; print an event, export CSV and JSON.',
    ),
  component: EventsPage,
})

function EventsPage() {
  return <CompetitionEvents types={Route.useLoaderData()} />
}
