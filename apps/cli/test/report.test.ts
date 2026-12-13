import { describe, expect, it } from 'vitest'
import { compare, verify } from '../src/commands.ts'
import { compareTable, verifyTable } from '../src/report.ts'
import { rowsPath } from './data.ts'
import { recordRoots } from './fixture.ts'

const options = { rows: rowsPath, records: recordRoots, split: 'validation', final: false } as const
const line = (text: string, start: string) => text.split('\n').find((l) => l.startsWith(start))
const fit = {
  velocitySigma: 0.03,
  powders: 2,
  notFitted: {},
  exponent: { pooled: 0.8, families: { 'nc/ball': 0.75, 'nc/tubular': 0.85 } },
  energy: { factor: 0.94 },
  pressure: {
    sigma: 0.05,
    by: 'basis',
    factors: { cip: { factor: 1.0234, rows: 12 }, saami: { factor: 0.9, rows: 3 } },
  },
} as const
const fitPrinted = (name: string) => [
  `${name}exponent: pooled 0.8; nc/ball 0.75, nc/tubular 0.85`,
  `${name}energy: factor 0.94`,
  `${name}pressure: sigma 0.05, one factor per basis`,
  '  cip factor 1.023 (12 rows)',
  '  saami factor 0.900 (3 rows)',
]

describe('verifyTable', () => {
  it('prints fractions as percent with one decimal and leaves out the not used line when every row is used', async () => {
    const r = await verify(options, 'm3')
    const overall = {
      ...r.overall,
      rows: { ...r.overall.rows, used: 4, inSplit: 4, notUsed: {} },
      velocity: { median: 0.01234, p90: 0.05 },
      pressure: null,
      interval: { coverage: 1 },
    }
    const text = verifyTable({ ...r, overall, byFamily: {}, byPowder: {} })
    expect(text).not.toContain('not used')
    expect(line(text, 'all')?.split(/ +/)).toEqual(['all', '4/4', '1.2', '5.0', '-', '-', '100.0'])
  })

  it('marks a screen with the version of the build that evaluated it, and only a screen', async () => {
    const r = await verify(options, 'm3')
    expect(line(verifyTable(r), 'screen')).toBeUndefined()
    expect(line(verifyTable({ ...r, screen: { version: 'b0b0' } }), 'screen')).toContain('b0b0')
  })

  it('prints the exponents, energy-level factor and pressure factors of the fit, none without one', async () => {
    const r = await verify(options, 'm3')
    expect(
      verifyTable({ ...r, fit })
        .split('\n')
        .slice(1, 6),
    ).toEqual(fitPrinted(''))
    expect(verifyTable(r)).not.toMatch(/exponent:|energy: factor|pressure: sigma/)
  })
})

describe('compareTable', () => {
  it('signs a change of used rows and of each metric, and prints none as -', async () => {
    const r = await compare(options, 'm3', 'm3')
    const change = (usedRows: number, velocityMedian: number | null) => ({
      ...r.change,
      overall: { ...r.change.overall, usedRows, velocityMedian, velocityP90: -0.0005 },
      byFamily: {},
    })
    const cells = (usedRows: number, velocityMedian: number | null) =>
      line(compareTable({ ...r, change: change(usedRows, velocityMedian) }), 'all')?.split(/ +/)
    expect(cells(3, 0.0123)?.slice(0, 4)).toEqual(['all', '+3', '+1.23', '-0.05'])
    expect(cells(-2, null)?.slice(0, 3)).toEqual(['all', '-2', '-'])
    expect(cells(0, 0)?.slice(0, 3)).toEqual(['all', '0', '0.00'])
  })

  it('marks the side that is a screen', async () => {
    const r = await compare(options, 'm3', 'm3')
    const screened = (side: 'baseline' | 'candidate') =>
      compareTable({ ...r, [side]: { ...r[side], screen: { version: 'b0b0' } } })
    expect(line(compareTable(r), 'baseline screen')).toBeUndefined()
    expect(line(compareTable(r), 'candidate screen')).toBeUndefined()
    expect(line(screened('baseline'), 'baseline screen')).toContain('b0b0')
    expect(line(screened('baseline'), 'candidate screen')).toBeUndefined()
    expect(line(screened('candidate'), 'candidate screen')).toContain('b0b0')
  })

  it("prints each side's fit under its version, none for a side without one", async () => {
    const r = await compare(options, 'm3', 'm3')
    const lines = compareTable({ ...r, candidate: { ...r.candidate, fit } }).split('\n')
    expect(lines[1]).toMatch(/^candidate m3 {2}version /)
    expect(lines.slice(2, 7)).toEqual(fitPrinted('candidate '))
    expect(compareTable(r)).not.toMatch(/exponent:|energy: factor|pressure: sigma/)
  })

  it('prints the change of the estimated capacity rows on their own line, none without them', async () => {
    const r = await compare(options, 'm3', 'm3')
    const estimatedCapacity = { ...r.change.overall, usedRows: 1, velocityMedian: -0.0707 }
    const text = compareTable({ ...r, change: { ...r.change, estimatedCapacity } })
    expect(line(text, 'estimated capacity')?.split(/ +/).slice(2, 4)).toEqual(['+1', '-7.07'])
    expect(line(compareTable(r), 'estimated capacity')).toBeUndefined()
  })
})
