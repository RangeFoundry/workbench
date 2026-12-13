import { parseShotView, stringifyRangeFoundryJson } from '@rangefoundry/importers'
import { describe, expect, it } from 'vitest'
import { readSessions } from '../src/lib/chrono.ts'
import {
  appendSessionWorkspace,
  buildSessionWorkspace,
  maxSessionStrings,
  rereadSessionWorkspace,
  setShotExclusion,
  setStringBulletMass,
  setStringNote,
  workspaceToChronoImport,
} from '../src/lib/session-workspace.ts'
import { bulletMetrics, seriesOutlierAdvice, shotsNeededTargets, stringStats } from '../src/lib/string-stats.ts'

const shotViewA = [
  '"Load A 42.0gr"',
  '#,SPEED (FPS),Δ AVG (FPS),KE (FT-LB),POWER FACTOR (KGR⋅FT/S),TIME,CLEAN BORE,COLD BORE,SHOT NOTES',
  '1, 2800.0, -2.0, , , 2:10:05 PM, , X, "" ',
  '2, 2810.5, 8.5, , , 2:10:31 PM, , , "" ',
  '3, 2795.5, -6.5, , , 2:10:58 PM, , , "" ',
  '-,,,,,,',
  'AVERAGE SPEED,2802.0,,,,,,,',
  'STD DEV,6.3,,,,,,,',
  'SPREAD,15.0,,,,,,,',
  'SESSION NOTE,"",,,,,,,',
  '-,,,,,,',
  'DATE, "March 3, 2026 at 2:09 PM",,,,,',
  'All shots included in the calculations,,,,,,,',
].join('\n')

const shotViewB = [
  '"Load B 42.5gr"',
  '#,SPEED (FPS),Δ AVG (FPS),KE (FT-LB),POWER FACTOR (KGR⋅FT/S),TIME,CLEAN BORE,COLD BORE,SHOT NOTES',
  '1, 2840.0, 0.0, , , 2:20:05 PM, , , "" ',
  '2, 2842.0, 2.0, , , 2:20:31 PM, , , "" ',
  '3, 2838.0, -2.0, , , 2:20:58 PM, , , "" ',
  '-,,,,,,',
  'AVERAGE SPEED,2840.0,,,,,,,',
  'STD DEV,1.6,,,,,,,',
  'SPREAD,4.0,,,,,,,',
  'SESSION NOTE,"",,,,,,,',
  '-,,,,,,',
  'DATE, "March 3, 2026 at 2:20 PM",,,,,',
  'All shots included in the calculations,,,,,,,',
].join('\n')

describe('readSessions', () => {
  it('reads valid ShotView files and skips broken files with their error', async () => {
    const files = [
      new File([shotViewA], 'a.csv', { type: 'text/csv' }),
      new File(['not,a,chrono\n1,2,3'], 'broken.csv', { type: 'text/csv' }),
      new File([shotViewB], 'b.csv', { type: 'text/csv' }),
    ]
    const results = await readSessions(files, 'm/s')
    expect(results).toHaveLength(3)
    expect(results[0]?.ok).toBe(true)
    expect(results[1]?.ok).toBe(false)
    expect(results[2]?.ok).toBe(true)
    if (results[0]?.ok) expect(results[0].data.stringLabels).toEqual(['Load A 42.0gr'])
    if (results[2]?.ok) expect(results[2].data.stringLabels).toEqual(['Load B 42.5gr'])
  })
})

describe('session-workspace mutations and export', () => {
  it('merges files, appends files, updates exclusions, notes and bullet mass, and exports ChronoImport', () => {
    const a = parseShotView(shotViewA, { fileName: 'a.csv' })
    const b = parseShotView(shotViewB, { fileName: 'b.csv' })
    const w0 = buildSessionWorkspace(
      [{ fileName: 'a.csv', data: a }],
      [{ fileName: 'broken.csv', reason: 'not recognized' }],
      new Date('2026-03-03T12:00:00.000Z'),
      '3f1c2b4e-9a7d-4c1e-8b25-6d0f4a9e7c13',
    )
    expect(w0.record.data.strings).toHaveLength(1)
    expect(w0.record.data.strings[0]?.sourceFile).toBe('a.csv')
    expect(w0.skipped).toHaveLength(1)

    const w1 = appendSessionWorkspace(w0, [{ fileName: 'b.csv', data: b }], [], new Date('2026-03-03T12:01:00.000Z'))
    expect(w1.record.data.strings).toHaveLength(2)
    expect(w1.record.data.strings[1]?.sourceFile).toBe('b.csv')
    const w1RolledBack = appendSessionWorkspace(
      w1,
      [{ fileName: 'b.csv', data: b }],
      [],
      new Date('2026-03-03T11:59:00.000Z'),
    )
    expect(w1RolledBack.record.saved).toBe('2026-03-03T12:01:00.001Z')

    const sameTick = new Date('2026-03-03T12:01:00.000Z')
    const w2 = setShotExclusion(w1, 0, 1, 'flyer', sameTick)
    expect(w2.record.saved).toBe('2026-03-03T12:01:00.001Z')
    expect(w2.record.data.strings[0]?.shots[1]?.excluded).toBe('flyer')
    const w2Blank = setShotExclusion(w2, 0, 1, '   ')
    expect(w2Blank.record.data.strings[0]?.shots[1]?.excluded).toBe(true)
    const w2Restored = setShotExclusion(w2Blank, 0, 1, undefined)
    expect(w2Restored.record.data.strings[0]?.shots[1]?.excluded).toBeUndefined()

    const w3 = setStringNote(w2, 0, 'Light headwind ', sameTick)
    expect(w3.record.saved).toBe('2026-03-03T12:01:00.002Z')
    expect(w3.record.data.strings[0]?.note).toBe('Light headwind ')
    const w3Cleared = setStringNote(w3, 0, '  ')
    expect(w3Cleared.record.data.strings[0]?.note).toBeUndefined()

    const w4 = setStringBulletMass(w3, 0, 10.886)
    expect(w4.record.data.strings[0]?.bulletMass?.value).toBeCloseTo(10.886, 3)
    const w4Cleared = setStringBulletMass(w4, 0, 0)
    expect(w4Cleared.record.data.strings[0]?.bulletMass).toBeUndefined()

    const exported = workspaceToChronoImport(w4)
    expect(exported.session.strings).toHaveLength(2)
    expect(exported.session.strings[0]?.shots[1]?.excluded).toBe('flyer')
    expect(exported.session.strings[0]?.note).toBe('Light headwind ')
    expect(exported.session.strings[0]?.bulletMass?.value).toBeCloseTo(10.886, 3)
    expect(exported.session.strings[0]?.sourceFile).toBe('a.csv')
    expect(exported.stringLabels[0]).toBe('Load A 42.0gr')
    const jsonText = stringifyRangeFoundryJson(exported)
    expect(jsonText).toContain('"bulletMass": 10.886')
    expect(jsonText).toContain('"sourceFile": "a.csv"')
    expect(jsonText).toContain('"note": "Light headwind "')
  })

  it('preserves edits on reread and rejects combined sessions over the schema string limit', () => {
    const a = parseShotView(shotViewA, { fileName: 'a.csv' })
    const b = parseShotView(shotViewB, { fileName: 'b.csv' })
    const base = buildSessionWorkspace(
      [
        { fileName: 'a.csv', data: a },
        { fileName: 'b.csv', data: b },
      ],
      [],
      new Date('2026-03-03T12:00:00.000Z'),
    )
    const edited = setStringBulletMass(setStringNote(setShotExclusion(base, 0, 1, 'flyer'), 0, 'Windy'), 0, 10.886)
    const reread = rereadSessionWorkspace(edited, [
      { fileName: 'a.csv', data: a },
      { fileName: 'b.csv', data: b },
    ])
    expect(reread.record.data.strings[0]?.shots[1]?.excluded).toBe('flyer')
    expect(reread.record.data.strings[0]?.note).toBe('Windy')
    expect(reread.record.data.strings[0]?.bulletMass?.value).toBeCloseTo(10.886, 3)

    const huge = Array.from({ length: maxSessionStrings + 1 }, () => ({ fileName: 'a.csv', data: a }))
    expect(() => buildSessionWorkspace(huge)).toThrow()
  })
})

describe('string-stats analysis helpers', () => {
  it('computes mean interval, outlier advice, bullet metrics and shots needed', () => {
    const shots = [
      { velocity: { value: 850 } },
      { velocity: { value: 851 } },
      { velocity: { value: 849 } },
      { velocity: { value: 850.5 } },
      { velocity: { value: 895 } },
    ]
    const st = stringStats(shots)
    expect(st?.meanInterval).toBeDefined()
    expect(st?.standardDeviationInterval).toBeDefined()

    const advice = seriesOutlierAdvice(shots)
    expect(advice?.shotNumber).toBe(5)
    expect(advice?.outlier).toBe(true)
    expect(advice?.standardDeviationWithout).toBeLessThan(st?.standardDeviation ?? 999)

    // below 3 active shots returns undefined advice
    expect(seriesOutlierAdvice(shots.slice(0, 2))).toBeUndefined()

    const energy = bulletMetrics(0.010886217, 850)
    expect(energy?.energyJ).toBeCloseTo(3932.6, 0)
    expect(energy?.powerFactor).toBeGreaterThan(400)
    expect(energy?.minimumImpulse).toBeGreaterThan(900)
    expect(bulletMetrics(undefined, 850)).toBeUndefined()
    expect(bulletMetrics(0, 850)).toBeUndefined()

    const targets = shotsNeededTargets(0.95)
    expect(targets.sd).toBe(26)
    expect(targets.mean).toBe(18)
  })
})
