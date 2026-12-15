import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { refit, verify } from '../src/commands.ts'
import { type RefitResult, refitResult } from '../src/result.ts'
import { recordRoots, records, rowsCsv, type Spec, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(await original<typeof import('@rangefoundry/catalog-files')>()),
)

/** Planted at least 2 grid steps from today's 4.2 bar, 1.3 per percent, rifle jacketed 29.2 MPa and handgun lead 24.3 MPa. */
const truth = {
  ...records,
  constants: { stress: 7, oversize: 2.5, startPressure: { 'rifle/jacketed': 40, 'handgun/lead': 18 } },
}

const training = ['30-br', '308-win', '30-06-spring', '6-5-creedmoor']

// the rows of 30-br print the pressure of the planted truth, so the refit's pressure rows leave the planted constants where they are
const printsPressure = (cartridge: string) =>
  cartridge === '30-br' ? { pressure: 0, pressureBasis: 'transducer' } : {}

const specs: Spec[] = [
  ...training.flatMap((cartridge) =>
    [2.0, 2.2, 2.4, 2.6].map((charge) => ({ cartridge, charge, velocity: 0, ...printsPressure(cartridge) })),
  ),
  ...training.flatMap((cartridge) =>
    [2.0, 2.2, 2.4].map((charge) => ({
      cartridge,
      charge,
      bullet: 'fixture-bullet-358-158-cast',
      barrel: 120,

      velocity: 0,
    })),
  ),
  // validation rows, and rows of a powder only the validation and test splits name, which the refit never reads
  { cartridge: '308-match', charge: 2.2, velocity: 0 },
  { cartridge: '308-match', charge: 2.4, velocity: 0 },
  { cartridge: '308-match', charge: 2.2, bullet: 'fixture-bullet-358-158-cast', barrel: 120, velocity: 0 },
  { cartridge: '308-match', powder: 'fixture-powder-sp20', charge: 2.2, velocity: 0.2 },
  { cartridge: '307-win', powder: 'fixture-powder-sp20', charge: 2.4, velocity: 0.2 },
]

const validate = new Ajv2020({ allErrors: true, strict: false }).compile(
  JSON.parse(readFileSync(join(import.meta.dirname, '../schema/result.schema.json'), 'utf8')),
)

// the procedure does not depend on the model's step, and the core model's default step would take the test past CI's limit
const coarse = join(import.meta.dirname, 'fixtures/coarse-step-model.mjs')
const { interior } = await import(coarse)

const options = { rows: writeRows(rowsCsv(specs, truth, interior)), records: recordRoots, seed: 7 }

/** A path to write a saved result to, in a new folder. */
const savedPath = () => join(writeRows('', 'unused'), '../refit.json')

/** `r` with the record powders and resistance and only its handgun lead start pressure, set to 30 MPa. */
function leadOnly(r: RefitResult) {
  const { resistance, startPressure } = r.constants
  const lead = startPressure['handgun/lead']
  if (!lead) throw new Error('no handgun lead start pressure')
  return {
    ...r,
    powders: {},
    notFitted: {},
    constants: {
      ...r.constants,
      resistance: {
        ...resistance,
        stress: { ...resistance.stress, value: resistance.stress.today },
        oversize: { ...resistance.oversize, value: resistance.oversize.today },
      },
      startPressure: { 'handgun/lead': { ...lead, value: 30 } },
    },
  }
}

describe('refit', () => {
  let r: RefitResult
  // one refit runs hundreds of powder fits, so every check reads the same result
  beforeAll(async () => {
    r = refitResult.parse(await refit(options, coarse))
  }, 900_000)

  it('recovers planted constants within one grid step from the training rows only', () => {
    const { resistance, startPressure } = r.constants
    expect(Math.abs(resistance.stress.value - 7)).toBeLessThanOrEqual(1)
    expect(Math.abs(resistance.oversize.value - 2.5)).toBeLessThanOrEqual(0.5)
    expect(Math.abs((startPressure['rifle/jacketed']?.value ?? 0) - 40)).toBeLessThanOrEqual(1)
    expect(Math.abs((startPressure['handgun/lead']?.value ?? 0) - 18)).toBeLessThanOrEqual(1)
    expect(Object.keys(startPressure).toSorted()).toEqual(['handgun/lead', 'rifle/jacketed'])
    expect(Object.keys(r.powders)).toEqual(['fixture-powder-fp40'])
    expect(r.notFitted).toEqual({ 'fixture-powder-sp20': 'noUsableRow' })
  })

  it('fits the printed pressures of the training rows with the velocities', () => {
    expect(r.pressure?.factors.transducer?.rows).toBe(4)
  })

  it('writes the seed and an interval around each start pressure, in the committed schema', () => {
    const [low, high] = r.constants.startPressure['rifle/jacketed']?.interval ?? [Number.NaN, Number.NaN]
    expect(low).toBeLessThanOrEqual(40)
    expect(high).toBeGreaterThanOrEqual(40)
    expect(r.seed).toBe(7)
    expect(validate(r), JSON.stringify(validate.errors)).toBe(true)
  })

  it('is evaluated by verify --fit with its constants', async () => {
    const path = savedPath()
    writeFileSync(path, JSON.stringify(r))
    const screened = await verify({ ...options, split: 'validation', final: false, fit: path }, coarse)
    expect(screened.byPowder['fixture-powder-fp40']?.velocity?.median).toBeLessThan(0.002)
    const recorded = await verify({ ...options, split: 'validation', final: false }, coarse)
    expect(recorded.byPowder['fixture-powder-fp40']?.velocity?.median).toBeGreaterThan(0.004)
  })

  it('lays the start pressure of a cell over the rows of that cell only', async () => {
    const only = leadOnly(r)
    const path = savedPath()
    writeFileSync(path, JSON.stringify(only))
    const perRow = { ...options, split: 'validation' as const, final: false, perRow: true }
    const velocities = async (fit?: string) =>
      new Map(((await verify({ ...perRow, fit }, coarse)).rows ?? []).map((e) => [e.row, e.velocity]))
    const [before, after] = [await velocities(), await velocities(path)]
    expect([...before].filter(([row, v]) => after.get(row) !== v).map(([row]) => row)).toEqual([30])
  })
})
