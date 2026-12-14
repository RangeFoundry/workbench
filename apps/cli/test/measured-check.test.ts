import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runMeasuredCheck } from '../scripts/measured-check.mts'
import type { InteriorModel } from '../src/evaluate.ts'
import { recordRoots } from './fixture.ts'

/** Every load gives 800 m/s and 3000 bar, so each error follows from the printed value alone. */
const fixed = (() => ({ valid: true, muzzleVelocity: 800, peakBreechPressure: 3e8 })) as unknown as InteriorModel

const header =
  'powder,caliber,bullet,bullet_gr,bullet_dia_mm,bullet_len_mm,tail_type,col_mm,barrel_mm,charge_g,velocity_ms,pressure_bar'
const synthetic = [
  'Fixture FP40,Fixture .308,Test BTHP,168,7.82,31,2,71,600,2.8,1000,2500',
  'Fixture FP40,Fixture .308,Test FMJ,150,7.82,29,0,71,600,2.8,800,',
  'Nobody N1,Fixture .308,Test FMJ,150,7.82,29,0,71,600,2.8,800,',
]

describe('measured check', () => {
  const dirs: string[] = []
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true })
  })

  it('scores every row with stand-in bullets, by powder, and counts the refused rows', () => {
    const folder = mkdtempSync(join(tmpdir(), 'measured-'))
    dirs.push(folder)
    writeFileSync(join(folder, 'loads.csv'), [header, ...synthetic].join('\n'))
    writeFileSync(
      join(folder, 'map.json'),
      JSON.stringify({
        source: { title: 'Synthetic loads', url: 'https://example.org/loads', license: 'CC0-1.0' },
        files: ['loads.csv'],
        cartridges: { 'Fixture .308': '308-win' },
        powders: { 'fixture fp40': 'fixture-powder-fp40' },
        caseVolumeGrains: {},
      }),
    )
    const result = runMeasuredCheck(folder, recordRoots, fixed)
    expect(result.overall).toEqual({
      loads: 3,
      velocity: { rows: 2, median: 10, p90: 18, bias: -10 },
      pressure: { rows: 1, median: 20, p90: 20, bias: 20 },
    })
    expect(Object.keys(result.byPowder)).toEqual(['Nobody N1', 'fixture-powder-fp40'])
    expect(result.refused).toEqual({ unknownPowder: 1 })
  })
})
