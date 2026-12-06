import { expect, it } from 'vitest'
import { parseChrono } from '../src/index.ts'
import { labRadarClassic, labRadarLx } from './fixtures.ts'
import { refusal } from './refusal.ts'

it('reads a classic semicolon export by its V0 column, not the statistics above it', () => {
  const r = parseChrono(labRadarClassic)
  expect(r?.format).toBe('labradar-csv')
  expect(r?.session.device).toEqual({ kind: 'doppler-radar', manufacturerName: 'LabRadar' })
  expect(r?.session.strings.map((s) => s.shots.map((shot) => shot.velocity))).toEqual([
    [
      { value: 853.44, raw: '2800,00 fps' },
      { value: 856.6404, raw: '2810,50 fps' },
      { value: 852.0684, raw: '2795,50 fps' },
    ],
  ])
  expect(r?.warnings).toEqual([])
})

it('reads an LX comma export by its V0.00m column, not the statistics after the shots', () => {
  const r = parseChrono(labRadarLx)
  expect(r?.format).toBe('labradar-csv')
  expect(r?.session.strings.map((s) => s.shots.map((shot) => shot.velocity))).toEqual([
    [
      { value: 850.5, raw: '850.5 m/s' },
      { value: 848, raw: '848.0 m/s' },
    ],
  ])
  expect(r?.velocityUnits).toEqual([{ unit: 'm/s', source: 'file' }])
})

it('refuses text without a LabRadar velocity column', () => {
  expect(refusal(() => parseChrono('Shot ID,Speed\n1,2800', {}, 'labradar-csv'))).toEqual({
    code: 'notLabRadar',
    params: { columns: ['V0', 'V0.00m'] },
  })
})
