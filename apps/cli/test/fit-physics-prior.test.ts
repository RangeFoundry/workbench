import { interior } from '@rangefoundry/ballistics'
import { describe, expect, it } from 'vitest'
import { speedClassBurnForm } from '../src/burn-form-prior.ts'
import { fitPowders, withFit } from '../src/fit.ts'
import { readRows } from '../src/rows.ts'
import { fp40 } from './fit-rows.ts'
import { records, rowsCsv, writeRows } from './fixture.ts'

const base = records.powders.get(fp40)
if (!base?.interior) throw new Error('missing fixture powder')
const baseInterior = base.interior
const { thermochemistry: _, ...plainBase } = base

const powderWith = (overrides: {
  vivacity: number
  grainForm?: 'extruded' | 'ball' | 'flake'
  scope?: ('rifle' | 'handgun')[]
}) => ({
  grainForm: overrides.grainForm,
  scope: overrides.scope,
  interior: { ...baseInterior, vivacity: { value: overrides.vivacity } },
})

const pressureSpecs = [
  { cartridge: '30-br', powder: fp40, charge: 2.0, velocity: 0, pressure: 0 },
  { cartridge: '30-br', powder: fp40, charge: 2.4, velocity: 0, pressure: 0 },
  { cartridge: '308-win', powder: fp40, charge: 2.2, velocity: 0, pressure: 0 },
]

describe('speedClassBurnForm', () => {
  it('assigns degressive, progressive ball, magnum carbine and standard rifle forms', () => {
    expect(speedClassBurnForm(powderWith({ vivacity: 2.8, grainForm: 'extruded', scope: ['handgun'] }))).toEqual({
      kind: 'twoStage',
      a: { value: -0.45 },
      m: 0.5,
      q: 0.5,
      z1: 0.8,
    })
    expect(speedClassBurnForm(powderWith({ vivacity: 1.7, grainForm: 'flake', scope: ['handgun'] }))).toEqual({
      kind: 'twoStage',
      a: { value: -0.45 },
      m: 0.5,
      q: 0.5,
      z1: 0.8,
    })
    expect(speedClassBurnForm(powderWith({ vivacity: 0.65, grainForm: 'ball', scope: ['rifle'] }))).toEqual({
      kind: 'twoStage',
      a: { value: 1.0 },
      m: 0.5,
      q: 0.5,
      z1: 0.68,
    })
    expect(
      speedClassBurnForm(powderWith({ vivacity: 1.3, grainForm: 'extruded', scope: ['handgun', 'rifle'] })),
    ).toEqual({
      kind: 'twoStage',
      a: { value: 1.5 },
      m: 0.5,
      q: 0.5,
      z1: 0.68,
    })
    expect(speedClassBurnForm(powderWith({ vivacity: 0.55, grainForm: 'extruded', scope: ['rifle'] }))).toEqual({
      kind: 'twoStage',
      a: { value: 0.15 },
      m: 0.5,
      q: 0.5,
      z1: 0.8,
    })
  })
})

describe('fitPowders physics priors and direct pressure', () => {
  it('uses published heatOfExplosion as own energy prior when thermochemistry is absent', () => {
    const heat = 3.8e6
    const makeHeatRecords = (energy: number, vivacity: number) => ({
      ...records,
      powders: new Map([
        [
          fp40,
          {
            ...plainBase,
            heatOfExplosion: { value: heat },
            interior: { ...baseInterior, energy: { value: energy }, vivacity: { value: vivacity } },
          },
        ],
      ]),
    })
    const { rows } = readRows(writeRows(rowsCsv(pressureSpecs, makeHeatRecords(0.9 * heat, 0.62))))
    const fit = fitPowders(rows, makeHeatRecords(3.1e6, 0.7), interior, { velocitySigma: 0.03, energy: 'prior' })
    expect(fit.energy?.priors).toEqual({ own: 1, byBase: 0, pooled: 0 })
    expect(fit.energy?.factor).toBe(0.9)
    expect(fit.powders[fp40]?.energy?.prior).toBe('own')
    expect(fit.powders[fp40]?.energy?.value).toBeCloseTo(0.9 * heat, 6)
  })

  it('applies speed-class burn form and direct unit pressure factors when requested', () => {
    const priorForm = speedClassBurnForm(base)
    const truth = {
      ...records,
      powders: new Map(records.powders).set(fp40, {
        ...base,
        interior: { ...baseInterior, vivacity: { value: 0.68 }, burnForm: priorForm },
      }),
    }
    const { rows } = readRows(writeRows(rowsCsv(pressureSpecs, truth)))
    const fit = fitPowders(rows, records, interior, {
      velocitySigma: 0.03,
      pressureSigma: 0.1,
      directPressure: true,
      burnForm: 'speed-class',
    })
    expect(fit.powders[fp40]?.burnForm).toEqual(priorForm)
    expect(fit.pressure?.factors).toEqual({ unstated: { factor: 1, rows: 3 } })
    const laid = withFit(records, fit)
    expect(laid.powders.get(fp40)?.interior?.burnForm).toEqual(priorForm)
    expect(laid.powders.get(fp40)?.interior?.vivacity.value).toBeCloseTo(0.68, 2)
  })
})
