import type { LadderRecord, UserRecord } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { savedSteps, stepKey, withStoredRecords } from '../src/lib/ladder-records.ts'

const loadRecord = (ladderRecords?: LadderRecord[]): UserRecord => ({
  kind: 'load',
  id: '2392880e-2b81-4ea6-971b-ca8f779e6f76',
  name: 'Club load',
  saved: '2026-12-01T00:00:00.000Z',
  data: { origin: 'user', cartridge: 'catalogue:308-win', ...(ladderRecords && { ladderRecords }) },
})

const step = (value: number, note: string): LadderRecord => ({ kind: 'charge', value, note })
const recordsOf = (r: UserRecord) => (r.kind === 'load' ? r.data.ladderRecords : undefined)

describe('withStoredRecords', () => {
  it("keeps a step another tab linked since the load opened, and this tab's own edit of a step", () => {
    const opened = [step(2.4, 'opened'), step(2.5, 'opened')]
    const own = loadRecord([step(2.4, 'edited here'), step(2.5, 'opened')])
    const stored = loadRecord([
      step(2.4, 'linked there'),
      step(2.5, 'linked there'),
      step(2.6, 'new'),
    ])
    expect(recordsOf(withStoredRecords(own, stored, opened))).toEqual([
      step(2.4, 'edited here'),
      step(2.5, 'linked there'),
      step(2.6, 'new'),
    ])
  })

  it('drops a step another tab cleared and this tab left as opened', () => {
    const opened = [step(2.4, 'opened'), step(2.5, 'opened')]
    const own = loadRecord([step(2.4, 'opened'), step(2.5, 'edited here')])
    const stored = loadRecord([step(2.5, 'opened')])
    expect(recordsOf(withStoredRecords(own, stored, opened))).toEqual([step(2.5, 'edited here')])
  })

  it('keeps an edit undone in another key order as unchanged', () => {
    const opened = [{ kind: 'charge' as const, value: 2.4, date: '2026-12-01', note: 'opened' }]
    const own = loadRecord([{ kind: 'charge', value: 2.4, note: 'opened', date: '2026-12-01' }])
    const stored = loadRecord([step(2.4, 'linked there')])
    expect(recordsOf(withStoredRecords(own, stored, opened))).toEqual([step(2.4, 'linked there')])
  })

  it('leaves a load without step records without them', () => {
    const own = loadRecord()
    expect(withStoredRecords(own, { ...own }, [])).toBe(own)
  })

  it('returns the record as it is when the store holds nothing new', () => {
    const own = loadRecord([step(2.4, 'edited here')])
    expect(withStoredRecords(own, loadRecord([step(2.4, 'opened')]), [step(2.4, 'opened')])).toBe(
      own,
    )
  })
})

describe('savedSteps', () => {
  it('keys the steps of a saved charge ladder as the workbench keys its run', () => {
    const load = {
      origin: 'user' as const,
      charge: { value: 2.4 },
      analysis: { ladder: { stepCount: 3, step: 0.012959782, direction: 'down' as const } },
    }
    expect(savedSteps(load)).toEqual([
      { kind: 'charge', value: 2.4 },
      { kind: 'charge', value: 2.387040218 },
      { kind: 'charge', value: 2.374080436 },
    ])
    // the workbench runs the second step at 2.4 g less one step, in kg
    expect(stepKey('charge', 0.0024 - 0.012959782e-3)).toEqual({
      kind: 'charge',
      value: 2.387040218,
    })
  })
})
