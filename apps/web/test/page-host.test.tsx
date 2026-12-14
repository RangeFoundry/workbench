// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { BulletList } from '../src/components/bullet-list.tsx'
import { BulletRecordPage } from '../src/components/bullet-record-page.tsx'
import { CartridgeList } from '../src/components/cartridge-list.tsx'
import { CartridgeRecordPage } from '../src/components/cartridge-record-page.tsx'
import { CaseList } from '../src/components/case-list.tsx'
import { CaseRecordPage } from '../src/components/case-record-page.tsx'
import { CompetitionEvents } from '../src/components/competition-events.tsx'
import { DisciplineList, FederationList } from '../src/components/discipline-list.tsx'
import { DisciplineRecordPage } from '../src/components/discipline-record-page.tsx'
import { FederationRecordPage } from '../src/components/federation-record-page.tsx'
import { FirearmLibrary } from '../src/components/firearm-library.tsx'
import { GroupsPage } from '../src/components/groups-page.tsx'
import { LockerLoads } from '../src/components/locker-loads.tsx'
import { PowderList } from '../src/components/powder-list.tsx'
import { PowderRecordPage } from '../src/components/powder-record-page.tsx'
import { PrimerList } from '../src/components/primer-list.tsx'
import { PrimerRecordPage } from '../src/components/primer-record-page.tsx'
import { SessionSummary } from '../src/components/session-summary.tsx'
import { ShootingLog } from '../src/components/shooting-log.tsx'
import { TargetFaceList } from '../src/components/target-face-list.tsx'
import { TargetFaceRecordPage } from '../src/components/target-face-record-page.tsx'
import {
  bulletListData,
  cartridgeListData,
  caseListData,
  disciplineListData,
  federationListData,
  powderListData,
  primerListData,
  targetListData,
} from '../src/lib/list-page-data.ts'
import { type PageHost, PageHostProvider } from '../src/platform/page-host.tsx'
import { Providers } from './providers.tsx'

vi.mock('../src/components/use-record.ts', () => ({
  useRecord: (_kind: string, id: string) => ({
    state: { status: 'ok', data: { id, name: 'Test record', table: [], values: [] } },
    retry: () => {},
  }),
  useRead: () => ({ state: { status: 'loading' }, retry: () => {} }),
}))

const record = { id: 'test-record', name: 'Test record' }

/** Each page as the pane renders it: its address in the host and its route's props. */
const pages: [string, () => ReactNode][] = [
  ['/cartridges', () => <CartridgeList {...cartridgeListData([])} />],
  ['/bullets', () => <BulletList {...bulletListData([], [], [])} />],
  ['/powders', () => <PowderList {...powderListData([], [])} />],
  ['/primers', () => <PrimerList {...primerListData([], [])} />],
  ['/targets', () => <TargetFaceList {...targetListData([], [], [], [])} />],
  ['/disciplines', () => <DisciplineList {...disciplineListData([], [], [], [], [])} />],
  ['/federations', () => <FederationList {...federationListData([], [])} />],
  ['/cases', () => <CaseList {...caseListData([], [], [])} />],
  ['/loads', () => <LockerLoads />],
  ['/firearms', () => <FirearmLibrary />],
  ['/firearms/log', () => <ShootingLog />],
  ['/events', () => <CompetitionEvents types={[]} />],
  ['/cartridges/test-record', () => <CartridgeRecordPage {...record} />],
  ['/bullets/test-record', () => <BulletRecordPage {...record} fits={[]} />],
  ['/powders/test-record', () => <PowderRecordPage {...record} />],
  ['/primers/test-record', () => <PrimerRecordPage {...record} />],
  ['/targets/test-record', () => <TargetFaceRecordPage {...record} />],
  ['/disciplines/test-record', () => <DisciplineRecordPage {...record} />],
  ['/federations/test-record', () => <FederationRecordPage {...record} />],
  ['/cases/test-record', () => <CaseRecordPage {...record} />],
  ['/session', () => <SessionSummary />],
  ['/groups', () => <GroupsPage />],
]

// the workbench's own address, with a query a list would rewrite as its own filters
const workbench = '/workbench?q='

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('safety-ack', '6')
  // no server: a page's reads of data files find none
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
})

afterEach(() => {
  document.body.innerHTML = ''
})

it.each(pages)('renders %s in a 448 px host without changing the address', async (href, page) => {
  window.history.replaceState(null, '', workbench)
  const host: PageHost = { href, navigate: () => {} }
  const history = createMemoryHistory({ initialEntries: ['/workbench'] })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <Providers>
          <div style={{ width: '448px' }}>
            <PageHostProvider value={host}>{page()}</PageHostProvider>
          </div>
        </Providers>
      ),
    }),
    history,
  })
  const box = document.createElement('div')
  document.body.append(box)
  const root = createRoot(box)
  await act(async () => {
    await router.load()
    root.render(<RouterProvider router={router} />)
  })
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
  const shown = box.querySelector<HTMLElement>('div[style*="448px"]')
  expect(shown?.childElementCount).toBeGreaterThan(0)
  // the page's links to other pages of the app go to the host
  for (const link of shown?.querySelectorAll<HTMLAnchorElement>('a[href^="/"]') ?? []) await act(() => link.click())
  expect(window.location.pathname + window.location.search).toBe(workbench)
  expect(history.location.href).toBe('/workbench')
  act(() => root.unmount())
})
