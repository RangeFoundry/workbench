import { describe, expect, it, vi } from 'vitest'
import { fit } from '../src/commands.ts'
import { fp40, options, patchedRoot, sp20, sparse } from './fit-rows.ts'
import { fixtureRoot, recordRoots, records, rowsCsv, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(await original<typeof import('@rangefoundry/catalog-files')>()),
)

describe('--energy published', { timeout: 120_000 }, () => {
  it("fits a powder's energy under a prior on its published heat and leaves a powder without one at its record energy", async () => {
    // sp20's rows are printed at its record 3.7e6 J/kg, which three velocities do not separate from its burn coefficient, so the prior on 4.0e6 sets the energy
    const reference = [
      ['30-br', 2.0],
      ['308-win', 2.2],
      ['30-06-spring', 2.4],
    ].map(([cartridge, charge]) => ({ cartridge: cartridge as string, charge: charge as number, velocity: 0 }))
    const rows = writeRows(rowsCsv([...sparse, ...reference], records))
    const heat = patchedRoot({
      [sp20]: (powder) => {
        powder.heatOfExplosion = { value: 4.0e6 }
      },
    })
    const r = await fit({
      ...options,
      rows,
      records: [recordRoots[0] as string, fixtureRoot, heat],
      energy: 'published',
    })
    expect(r.energyPublished).toEqual({ sigma: 0.05, powders: 1 })
    expect(r.powders[sp20]?.energy?.prior).toBe('published')
    expect(r.powders[sp20]?.energy?.value).toBeCloseTo(4.0e6, -4)
    expect(r.powders[fp40]?.energy).toBeUndefined()
  })
})
