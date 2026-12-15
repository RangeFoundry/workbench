import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { fit, verify } from '../src/commands.ts'
import { fp40, options } from './fit-rows.ts'
import { cliRoot, fixtureRoot, recordRoots, records, rowsCsv, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(await original<typeof import('@rangefoundry/catalog-files')>()),
)

const sp30 = 'fixture-powder-sp30'
// sp30's record energy is 3.7e6 J/kg and its thermochemistry gives 1.0e6 / (1.25 - 1) = 4.0e6, so a center on either misses 4.6e6
const root = mkdtempSync(join(tmpdir(), 'cli-records-'))
cpSync(cliRoot, root, { recursive: true })
const path = join(root, `powders/${sp30}.json`)
writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), heatOfExplosion: { value: 4.6e6 } }))
const roots = [recordRoots[0] as string, fixtureRoot, root]

/** Three rows each, printed at the record energies, too few to separate energy from burn coefficient. */
const rows = writeRows(
  rowsCsv(
    [sp30, fp40].flatMap((powder) =>
      [
        ['30-br', 2.0],
        ['30-br', 2.4],
        ['308-win', 2.2],
      ].map(([cartridge, charge]) => ({
        cartridge: cartridge as string,
        powder,
        charge: charge as number,
        velocity: 0,
      })),
    ),
    records,
  ),
)
const demo = { ...options, rows, records: roots }

describe('--energy published', { timeout: 120_000 }, () => {
  it('fits the energy of a powder with a heat of explosion under a prior centered on it, and only the burn coefficient of one without', async () => {
    const r = await fit({ ...demo, energy: 'published' })
    expect(r.energyPublished).toEqual({ sigma: 0.05, powders: 1 })
    expect(r.powders[sp30]?.energy?.prior).toBe('published')
    expect(Math.abs((r.powders[sp30]?.energy?.value ?? 0) / 4.6e6 - 1)).toBeLessThan(0.01)
    expect(r.powders[fp40]?.energy).toBeUndefined()
    expect(r.powders[fp40]?.vivacity.value).toBeGreaterThan(0)
  })

  it('screens a fit with --energy published under the version of a full run with it', async () => {
    const saved = writeRows(JSON.stringify(await fit({ ...demo, energy: 'published' })), 'fit.json')
    const on = { ...demo, split: 'training' } as const
    const full = await verify({ ...on, params: 'fit-on-training', energy: 'published' })
    expect((await verify({ ...on, fit: saved })).screen?.version).toBe(full.modelVersion)
  })
})
