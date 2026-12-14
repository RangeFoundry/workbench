import { createFileRoute } from '@tanstack/react-router'
import { LockerLoads } from '../components/locker-loads.tsx'
import { listHead } from './-list-route.ts'

export const Route = createFileRoute('/loads')({
  head: () =>
    listHead(
      'Saved loads',
      'Your saved loads by cartridge, with their firearm and sessions, kept in this browser; open one on the workbench, export it or print its box label.',
    ),
  component: LockerLoads,
})
