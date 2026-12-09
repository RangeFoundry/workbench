import { describe, expect, it } from 'vitest'
import { powderCoverage } from '../../src/catalog/powder-coverage.ts'

describe('powderCoverage', () => {
  it('counts shotshell-only powders apart, with or without an interior model', () => {
    expect(
      powderCoverage([
        { interior: {}, scope: ['rifle'] },
        { interior: {}, scope: ['handgun', 'shotgun'] },
        { interior: {} },
        { scope: ['handgun'] },
        { interior: {}, scope: ['shotgun'] },
        { scope: ['shotgun'] },
      ]),
    ).toEqual({ modelled: 3, unmodelled: 1, shotshell: 2 })
  })
})
