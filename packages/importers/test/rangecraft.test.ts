import { expect, it } from 'vitest'
import { parseChrono, type Workbook } from '../src/index.ts'
import { rangecraft } from './fixtures.ts'
import { refusal } from './refusal.ts'

const rows = rangecraft.split('\n').map((l) => l.split(','))

it('reads a CSV into one string with its bullet mass in g and the cold bore flag', () => {
  const r = parseChrono(rangecraft)
  expect(r?.format).toBe('rangecraft-csv')
  expect(r?.session.device).toEqual({ kind: 'doppler-radar', manufacturerName: 'Athlon', model: 'Rangecraft' })
  expect(r?.session.strings).toEqual([
    {
      shots: [
        { velocity: { value: 776.4, raw: '776.4 MPS' }, coldBore: true },
        { velocity: { value: 780.8, raw: '780.8 MPS' } },
      ],
      bulletMass: { value: 11.534206, raw: '178.0 gr' },
    },
  ])
  expect(r?.session.note).toBe('Rangecraft bore flags: shot 1 cold bore')
  expect(r?.stringLabels).toEqual(['Test load E'])
})

it('reads a workbook into one string per worksheet with a header row', () => {
  const book: Workbook = {
    worksheets: [
      { name: '251108092125877', rows },
      { name: 'Other', rows: [['Notes']] },
      { name: '251108101500000', rows: rows.map((r) => (r[0] === '2' ? ['2', '790.0'] : r)) },
    ],
  }
  const r = parseChrono(book)
  expect(r?.format).toBe('rangecraft-xlsx')
  expect(r?.session.strings.map((s) => s.shots.map((shot) => shot.velocity.value))).toEqual([
    [776.4, 780.8],
    [776.4, 790],
  ])
})

it('takes the date option as the session date of a workbook', () => {
  const r = parseChrono({ worksheets: [{ name: 'Session', rows }] }, { date: '2026-11-08' })
  expect(r?.session.date).toBe('2026-11-08')
})

it('refuses text without a SHOT # header row', () => {
  expect(refusal(() => parseChrono('Shot,Speed\n1,2800', {}, 'rangecraft-csv'))).toEqual({
    code: 'notRangecraft',
    params: { header: 'SHOT #' },
  })
})
