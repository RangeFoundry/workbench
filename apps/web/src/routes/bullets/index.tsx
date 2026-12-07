import { createFileRoute } from '@tanstack/react-router'
import { BulletList } from '../../components/bullet-list.tsx'
import { listHead } from '../-list-route.ts'
import { bulletListPage } from '../-pages.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/bullets/')({
  validateSearch: searchOf(),
  loader: bulletListPage,
  head: () =>
    listHead(
      'Bullets',
      'Bullet diameters, masses, lengths and ballistic coefficients each with its source.',
    ),
  component: BulletsPage,
})

function BulletsPage() {
  return <BulletList {...Route.useLoaderData()} />
}
