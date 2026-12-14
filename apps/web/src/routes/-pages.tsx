import type { Bullet, EventType, TargetFace } from '@rangefoundry/schema'
import type { ReactNode } from 'react'
import type { BulletSummary, CartridgeSummary, CaseSummary, PowderSummary } from '../lib/api-types.ts'
import { fitsOf } from '../lib/bullet-fit.ts'
import type { CaliberClassSummary, DisciplineRecord, FederationListItem } from '../lib/disciplines.ts'
import type { DisciplineSummary, MappingSummary } from '../lib/face-disciplines.ts'
import {
  bulletListData,
  cartridgeListData,
  caseListData,
  disciplineListData,
  federationListData,
  powderListData,
  primerListData,
  targetListData,
} from '../lib/list-page-data.ts'
import { readCatalogue, readList, readRecord, readRecords } from './-data.ts'
import { loadRecord } from './-record.tsx'

export const cartridgeListPage = async () =>
  cartridgeListData((await readCatalogue()).cartridges().items as CartridgeSummary[])

export async function bulletListPage() {
  const c = await readCatalogue()
  return bulletListData(
    c.bullets().items as BulletSummary[],
    c.cartridges().items as CartridgeSummary[],
    c.manufacturers().items,
  )
}

export async function powderListPage() {
  const c = await readCatalogue()
  return powderListData(c.powders().items as PowderSummary[], c.manufacturers().items)
}

export async function primerListPage() {
  const c = await readCatalogue()
  return primerListData(c.primers().items, c.manufacturers().items)
}

export async function targetListPage() {
  const l = await readList<{
    faces: TargetFace[]
    mappings: MappingSummary[]
    federations: FederationListItem[]
    disciplines: DisciplineSummary[]
  }>('targets')
  return targetListData(l.faces, l.mappings, l.federations, l.disciplines)
}

export async function disciplineListPage() {
  const l = await readList<{
    disciplines: DisciplineRecord[]
    federations: FederationListItem[]
    mappings: MappingSummary[]
    classes: CaliberClassSummary[]
    faces: { id: string; name: string }[]
  }>('disciplines')
  return disciplineListData(l.disciplines, l.federations, l.mappings, l.classes, l.faces)
}

export async function federationListPage() {
  const c = await readCatalogue()
  return federationListData(c.federations().items as FederationListItem[], c.disciplines().items as DisciplineSummary[])
}

export async function caseListPage() {
  const c = await readCatalogue()
  return caseListData(
    c.cases().items as CaseSummary[],
    c.cartridges().items as CartridgeSummary[],
    c.manufacturers().items,
  )
}

export const eventsPage = async () => readRecords<EventType>('event-types', (await readCatalogue()).eventTypes().items)

export async function bulletRecordPage(id: string) {
  // after loadRecord, which checks the id that becomes part of a file path
  const head = await loadRecord('bullets', id)
  const [bullet, catalogue] = await Promise.all([readRecord('bullets', id) as Promise<Bullet>, readCatalogue()])
  const cartridges = catalogue.cartridges().items as CartridgeSummary[]
  return { ...head, fits: fitsOf(bullet.diameter?.value, cartridges) }
}

/** Reads a page's data and its module, then draws it. */
type Draw = (id: string) => Promise<ReactNode>

const lists: Record<string, Draw> = {
  cartridges: async () => {
    const [{ CartridgeList }, data] = await Promise.all([
      import('../components/cartridge-list.tsx'),
      cartridgeListPage(),
    ])
    return <CartridgeList {...data} />
  },
  bullets: async () => {
    const [{ BulletList }, data] = await Promise.all([import('../components/bullet-list.tsx'), bulletListPage()])
    return <BulletList {...data} />
  },
  powders: async () => {
    const [{ PowderList }, data] = await Promise.all([import('../components/powder-list.tsx'), powderListPage()])
    return <PowderList {...data} />
  },
  primers: async () => {
    const [{ PrimerList }, data] = await Promise.all([import('../components/primer-list.tsx'), primerListPage()])
    return <PrimerList {...data} />
  },
  targets: async () => {
    const [{ TargetFaceList }, data] = await Promise.all([
      import('../components/target-face-list.tsx'),
      targetListPage(),
    ])
    return <TargetFaceList {...data} />
  },
  disciplines: async () => {
    const [{ DisciplineList }, data] = await Promise.all([
      import('../components/discipline-list.tsx'),
      disciplineListPage(),
    ])
    return <DisciplineList {...data} />
  },
  federations: async () => {
    const [{ FederationList }, data] = await Promise.all([
      import('../components/discipline-list.tsx'),
      federationListPage(),
    ])
    return <FederationList {...data} />
  },
  cases: async () => {
    const [{ CaseList }, data] = await Promise.all([import('../components/case-list.tsx'), caseListPage()])
    return <CaseList {...data} />
  },
  firearms: async () => {
    const { FirearmLibrary } = await import('../components/firearm-library.tsx')
    return <FirearmLibrary />
  },
  loads: async () => {
    const { LockerLoads } = await import('../components/locker-loads.tsx')
    return <LockerLoads />
  },
  'firearms/log': async () => {
    const { ShootingLog } = await import('../components/shooting-log.tsx')
    return <ShootingLog />
  },
  events: async () => {
    const [{ CompetitionEvents }, types] = await Promise.all([
      import('../components/competition-events.tsx'),
      eventsPage(),
    ])
    return <CompetitionEvents types={types} />
  },
  session: async () => {
    const { SessionSummary } = await import('../components/session-summary.tsx')
    return <SessionSummary />
  },
  groups: async () => {
    const { GroupsPage } = await import('../components/groups-page.tsx')
    return <GroupsPage />
  },
}

const records: Record<string, Draw> = {
  cartridges: async (id) => {
    const [{ CartridgeRecordPage }, { name }] = await Promise.all([
      import('../components/cartridge-record-page.tsx'),
      loadRecord('cartridges', id),
    ])
    return <CartridgeRecordPage id={id} name={name} />
  },
  bullets: async (id) => {
    const [{ BulletRecordPage }, { title, fits }] = await Promise.all([
      import('../components/bullet-record-page.tsx'),
      bulletRecordPage(id),
    ])
    return <BulletRecordPage id={id} name={title} fits={fits} />
  },
  powders: async (id) => {
    const [{ PowderRecordPage }, { title }] = await Promise.all([
      import('../components/powder-record-page.tsx'),
      loadRecord('powders', id),
    ])
    return <PowderRecordPage id={id} name={title} />
  },
  primers: async (id) => {
    const [{ PrimerRecordPage }, { title }] = await Promise.all([
      import('../components/primer-record-page.tsx'),
      loadRecord('primers', id),
    ])
    return <PrimerRecordPage id={id} name={title} />
  },
  targets: async (id) => {
    const [{ TargetFaceRecordPage }, { name }] = await Promise.all([
      import('../components/target-face-record-page.tsx'),
      loadRecord('target-faces', id),
    ])
    return <TargetFaceRecordPage id={id} name={name} />
  },
  disciplines: async (id) => {
    const [{ DisciplineRecordPage }, { name }] = await Promise.all([
      import('../components/discipline-record-page.tsx'),
      loadRecord('disciplines', id),
    ])
    return <DisciplineRecordPage id={id} name={name} />
  },
  federations: async (id) => {
    const [{ FederationRecordPage }, { name }] = await Promise.all([
      import('../components/federation-record-page.tsx'),
      loadRecord('federations', id),
    ])
    return <FederationRecordPage id={id} name={name} />
  },
  cases: async (id) => {
    const [{ CaseRecordPage }, { title }] = await Promise.all([
      import('../components/case-record-page.tsx'),
      loadRecord('cases', id),
    ])
    return <CaseRecordPage id={id} name={title} />
  },
}

/** The routes beside a kind's record route (`bullets/compare`, `powders/tune`), which no record id can take. */
const tools = new Set(['burn-rates', 'compare', 'designer', 'editor', 'tune'])

/** The record, list, session or groups page of an app path such as `/bullets/x?q=1`, as a host draws it in place; undefined for any other page. */
export function pageAt(href: string): (() => Promise<ReactNode>) | undefined {
  const path = href.replace(/[?#].*/, '').replace(/^\/|\/$/g, '')
  const list = Object.hasOwn(lists, path) ? lists[path] : undefined
  if (list) return () => list('')
  const [kind, id, more] = path.split('/')
  const record = kind && Object.hasOwn(records, kind) ? records[kind] : undefined
  return record && id && !tools.has(id) && !more ? () => record(id) : undefined
}
