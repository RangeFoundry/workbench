import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readDataFolder } from '../../../src/data-sets/chambersim/run.ts'
import { parseSource, type SourceFiles } from '../../../src/data-sets/chambersim/source-schema.ts'

const fixture = readDataFolder(join(import.meta.dirname, 'fixture-a', 'data'))

/** Fixture A with the first record of `projectiles/hornady.json` changed by `change`. */
function withHornady(change: (records: Record<string, unknown>[]) => void): SourceFiles {
  const records = JSON.parse(fixture.projectiles.get('hornady.json') ?? '[]')
  change(records)
  const projectiles = new Map(fixture.projectiles).set('hornady.json', JSON.stringify(records))
  return { ...fixture, projectiles }
}

describe('parseSource', () => {
  it('reads fixture A', () => {
    const { projectiles, propellants } = parseSource(fixture)
    expect([projectiles.length, propellants.length]).toEqual([10, 2])
  })

  it('stops on an unknown column', () => {
    const files = withHornady((r) => Object.assign(r[0] ?? {}, { gcolor: 'red' }))
    expect(() => parseSource(files)).toThrow(/projectiles\/hornady\.json: 0: .*"gcolor"/)
  })

  it('stops on a value of the wrong type', () => {
    const files = withHornady((r) => Object.assign(r[0] ?? {}, { gmass: '168' }))
    expect(() => parseSource(files)).toThrow(/projectiles\/hornady\.json: 0\.gmass: /)
  })

  it('stops on a record whose maker and name repeat an earlier one', () => {
    const files = withHornady((r) => r.push({ ...r[1] }))
    expect(() => parseSource(files)).toThrow(
      'projectiles/hornady.json: 4: duplicate key ["Hornady","Test .308 150 gr"] of projectiles/hornady.json: 1',
    )
  })

  it('stops when the license file no longer names CC BY-SA 4.0', () => {
    expect(() => parseSource({ ...fixture, license: '# All rights reserved\n' })).toThrow(
      'data/LICENSE.md: does not name the license https://creativecommons.org/licenses/by-sa/4.0/',
    )
  })
})
