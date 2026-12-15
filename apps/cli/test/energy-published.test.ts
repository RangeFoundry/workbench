import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { fit } from '../src/commands.ts'
import { fp40, options, sp20 } from './fit-rows.ts'
import { cliRoot, fixtureRoot, recordRoots, records, rowsCsv, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(await original<typeof import('@rangefoundry/catalog-files')>()),
)

/** A copy of the CLI record root in which sp20 publishes a heat of explosion of 4.0e6 J/kg. */
function withHeat(): string {
  const root = mkdtempSync(join(tmpdir(), 'cli-records-'))
  cpSync(cliRoot, root, { recursive: true })
  const path = join(root, `powders/${sp20}.json`)
  const powder = JSON.parse(readFileSync(path, 'utf8'))
  powder.heatOfExplosion = { value: 4.0e6 }
  writeFileSync(path, JSON.stringify(powder))
  return root
}

const loads = (powder: string, charges: readonly [string, number][]) =>
  charges.map(([cartridge, charge]) => ({ cartridge, powder, charge, velocity: 0 }))

describe('--energy published', { timeout: 120_000 }, () => {
  it("fits a powder's energy under a prior on its published heat and leaves a powder without one at its record energy", async () => {
    // sp20's rows are printed at its record 3.7e6 J/kg, which three velocities do not separate from its burn coefficient, so the prior on 4.0e6 sets the energy
    const sparse = loads(sp20, [
      ['30-br', 2.0],
      ['30-br', 2.4],
      ['308-win', 2.2],
    ])
    const reference = loads(fp40, [
      ['30-br', 2.0],
      ['308-win', 2.2],
      ['30-06-spring', 2.4],
    ])
    const rows = writeRows(rowsCsv([...sparse, ...reference], records))
    const r = await fit({
      ...options,
      rows,
      records: [recordRoots[0] as string, fixtureRoot, withHeat()],
      energy: 'published',
    })
    expect(r.energyPublished).toEqual({ sigma: 0.05, powders: 1 })
    expect(r.powders[sp20]?.energy?.prior).toBe('published')
    expect(r.powders[sp20]?.energy?.value).toBeCloseTo(4.0e6, -4)
    expect(r.powders[fp40]?.energy).toBeUndefined()
  })
})
