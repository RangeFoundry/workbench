import 'fake-indexeddb/auto'
import { type LadderRecord, userRecord } from '@rangefoundry/schema'
import { expect, it } from 'vitest'
import { blankFirearm } from '../src/lib/firearm.ts'
import { addDayRounds, changeRecords, rangeDayRef, roundOfferOf } from '../src/lib/range-loads.ts'
import { putRecords, storedRecord } from '../src/platform/user-store.ts'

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

it('refuses a typed count for an offer whose balance another tab changed meanwhile', async () => {
  const day = rangeDayRef(loadId, '2026-12-08')
  await putRecords([
    userRecord.parse({
      kind: 'firearm',
      id: firearmId,
      name: 'Rifle',
      saved: '2026-12-01T10:00:00Z',
      data: { ...blankFirearm(), name: 'Rifle', roundCount: 100 },
    }),
  ])
  const a = { firearm: firearmId, name: 'Rifle', day, total: 5, shots: 5 }
  const b = { ...a, total: 6, shots: 6 }
  expect(await addDayRounds(a, 5)).toBe(105)
  expect(await addDayRounds(b, 6)).toBeUndefined()
  expect(await addDayRounds({ ...b, shots: 1 }, 1)).toBe(106)
})

it("replays a stale tab's added shot but refuses its change of a shot another tab wrote meanwhile", async () => {
  const shot = (value: number) => ({ velocity: { value } })
  const step = (...values: number[]) => ({
    kind: 'charge' as const,
    value: 2.5,
    strings: [{ shots: values.map(shot) }],
  })
  const data = { origin: 'user' as const, charge: { value: 2.5 } }
  await putRecords([
    userRecord.parse({
      kind: 'load',
      id: loadId,
      name: 'L',
      saved: '2026-12-01T10:00:00Z',
      data: { ...data, ladderRecords: [step(800, 810)] },
    }),
  ])
  // this tab still shows only its own shot 810
  const shown = {
    value: loadId,
    name: 'L',
    data: { ...data, ladderRecords: [step(810)] },
    id: loadId,
    draft: undefined,
  }
  const shots = async () => {
    const r = userRecord.parse(await storedRecord(loadId))
    return r.kind === 'load' ? r.data.ladderRecords?.[0]?.strings?.[0]?.shots.map((x) => x.velocity.value) : []
  }
  const withoutFirst = (rs: LadderRecord[]) =>
    rs.map((r) => ({ ...r, strings: (r.strings ?? []).map((s) => ({ shots: s.shots.slice(1) })) }))
  await expect(changeRecords(shown, withoutFirst)).rejects.toThrow()
  expect(await shots()).toEqual([800, 810])
  await changeRecords(shown, (rs) =>
    rs.map((r) => ({ ...r, strings: (r.strings ?? []).map((s) => ({ shots: [...s.shots, shot(820)] })) })),
  )
  expect(await shots()).toEqual([800, 810, 820])
})
