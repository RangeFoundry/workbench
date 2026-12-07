import { createFileRoute } from '@tanstack/react-router'
import { BulletRecordPage } from '../../components/bullet-record-page.tsx'
import { NotFoundPage } from '../-not-found.tsx'
import { bulletRecordPage } from '../-pages.tsx'
import { recordHead } from '../-record.tsx'

export const Route = createFileRoute('/bullets/$id')({
  loader: ({ params }) => bulletRecordPage(params.id),
  head: ({ loaderData }) => recordHead(loaderData),
  component: BulletRoute,
  notFoundComponent: NotFoundPage,
})

function BulletRoute() {
  const { title, fits } = Route.useLoaderData()
  return <BulletRecordPage id={Route.useParams().id} name={title} fits={fits} />
}
