import { nth } from '@rangefoundry/statistics'
import { describe, expect, it } from 'vitest'
import { dragTables } from '../src/drag-tables.ts'

describe('dragTables', () => {
  it('rises in Mach with positive drag coefficients', () => {
    for (const table of Object.values(dragTables)) {
      for (const [, cd] of table) expect(cd).toBeGreaterThan(0)
      table.slice(1).forEach(([mach], k) => expect(mach).toBeGreaterThan(nth(table, k)[0]))
    }
  })
})
