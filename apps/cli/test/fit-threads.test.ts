import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPowders } from '../src/fit.ts'
import { fitThreads } from '../src/fit-threads.ts'
import { withoutEstimates } from '../src/records.ts'
import { readRows } from '../src/rows.ts'
import { records, rowsCsv, writeRows } from './fixture.ts'

const coarse = join(import.meta.dirname, 'fixtures/coarse-step-model.mjs')
const { interior } = await import(coarse)

/** Two powders in two training cartridges, each row printing a pressure 10 % over the model's. */
const rows = readRows(
  writeRows(
    rowsCsv(
      ['fixture-powder-fp40', 'fixture-powder-sp30'].flatMap((powder) =>
        [
          ['30-br', 2.0],
          ['30-br', 2.4],
          ['308-win', 2.2],
        ].map(([cartridge, charge]) => ({
          cartridge: cartridge as string,
          powder,
          charge: charge as number,
          velocity: 0.01,
          pressure: 1 / 1.1 - 1,
        })),
      ),
      records,
      interior,
    ),
  ),
).rows

describe('a fit on worker threads', { timeout: 300_000 }, () => {
  it.each([{ exponent: 'family', pressureSigma: 0.05 }, { energy: 'prior' }] as const)(
    'gives what it gives on one thread with %o',
    (options) => {
      const run = (threads?: ReturnType<typeof fitThreads>) =>
        JSON.stringify(
          fitPowders(rows, withoutEstimates(records), interior, { velocitySigma: 0.03, ...options, threads }),
        )
      const threaded = run(fitThreads(coarse))
      expect(Object.keys(JSON.parse(threaded).powders)).toEqual(['fixture-powder-fp40', 'fixture-powder-sp30'])
      expect(threaded).toBe(run())
    },
  )
})
