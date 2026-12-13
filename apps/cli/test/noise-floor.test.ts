import { describe, expect, it } from 'vitest'
import { noiseFloor } from '../scripts/noise-floor.mts'
import type { Row, SourceClass } from '../src/rows.ts'
import { records } from './fixture.ts'

/** A training row (308-win) of one load per `charge`, printed by `table` of `sourceClass` at `velocity`. */
const row = (table: string | undefined, sourceClass: SourceClass, charge: number, velocity: number): Row => ({
  line: 0,
  cartridge: '308-win',
  bullet: 'fixture-bullet-168',
  powder: 'fixture-powder-fp40',
  charge,
  velocity,
  barrel: 600,
  ...(table !== undefined && { table }),
  sourceClass,
})

const charges = [2.0, 2.1, 2.2, 2.3, 2.4]

describe('noiseFloor', () => {
  it('reports the relative velocity difference of each source pair per class pair, from five pairs on', () => {
    const rows = charges.flatMap((charge) => [
      // a source printing a load twice counts with the mean of its velocities
      row('maker-a', 'maker-tested', charge, 790),
      row('maker-a', 'maker-tested', charge, 810),
      // 2 % above the maker: |800 - 816| / 808
      row('lab-b', 'independent', charge, 816),
      row(undefined, 'other', charge, 700),
    ])
    // a lone pair of maker-tested sources, too few to print
    rows.push(row('maker-c', 'maker-tested', 3.0, 800), row('maker-d', 'maker-tested', 3.0, 800))
    // a validation cartridge's load is never read
    rows.push({ ...row('maker-a', 'maker-tested', 2.0, 800), cartridge: '308-match' })
    const r = noiseFloor(rows, records)
    expect(r.rows).toEqual({ training: 22, withoutSource: 5, notAtMuzzle: 0 })
    expect(r.byClassPair).toEqual({
      'maker-tested/independent': { loads: 5, pairs: 5, median: 16 / 808, p90: 16 / 808 },
    })
    expect(r.overall).toMatchObject({ loads: 6, pairs: 6, median: 16 / 808 })
  })
})
