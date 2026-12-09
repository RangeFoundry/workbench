import 'fake-indexeddb/auto'
import { userRecord } from '@rangefoundry/schema'
import { expect, it } from 'vitest'
import { blankFirearm } from '../src/lib/firearm.ts'
import { addDayRounds, rangeDayRef, roundOfferOf } from '../src/lib/range-loads.ts'
import { putRecords } from '../src/platform/user-store.ts'

const firearmId = '0b6f2a4e-1c3d-4e5f-8a7b-9c0d1e2f3a4b'
const loadId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const string = (n: number) => ({ shots: Array.from({ length: n }, () => ({ velocity: { value: 850 } })) })

it('offers the newest range day the count lacks, adds the rounds typed with sighters, and counts that day once', async () => {
  await putRecords([
    userRecord.parse({
      kind: 'firearm',
      id: firearmId,
      name: 'Rifle',
      saved: '2026-12-01T10:00:00Z',
      data: {
        ...blankFirearm(),
        name: 'Rifle',
        roundCount: 100,
        countedSessions: [
          { session: rangeDayRef(loadId, '2026-12-08'), rounds: 5 },
          { session: rangeDayRef(loadId, '2026-12-09'), rounds: 3 },
        ],
      },
    }),
  ])
  const data = {
    origin: 'user' as const,
    firearm: `user:${firearmId}`,
    charge: { value: 2.5 },
    ladderRecords: [
      { kind: 'charge' as const, value: 2.5, date: '2026-12-08', strings: [string(10)] },
      { kind: 'charge' as const, value: 2.52, date: '2026-12-09', strings: [string(3)] },
    ],
  }
  const offer = await roundOfferOf({ value: loadId, name: 'L', data, id: loadId, draft: undefined })
  expect(offer).toEqual({
    firearm: firearmId,
    name: 'Rifle',
    day: rangeDayRef(loadId, '2026-12-08'),
    total: 10,
    shots: 5,
  })
  if (!offer) throw new Error('no offer')
  expect(await addDayRounds(offer, 8)).toBe(108)
  expect(await addDayRounds(offer, 8)).toBeUndefined()
})
