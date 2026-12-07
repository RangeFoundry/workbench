import { createFileRoute } from '@tanstack/react-router'
import { CartridgeList } from '../../components/cartridge-list.tsx'
import { listHead } from '../-list-route.ts'
import { cartridgeListPage } from '../-pages.tsx'
import { searchOf } from '../-search.ts'

export const Route = createFileRoute('/cartridges/')({
  validateSearch: searchOf(),
  loader: cartridgeListPage,
  head: () =>
    listHead(
      'Cartridges',
      'CIP cartridge and chamber dimensions and maximum pressures, each with its source document.',
    ),
  component: CartridgesPage,
})

function CartridgesPage() {
  return <CartridgeList {...Route.useLoaderData()} />
}
