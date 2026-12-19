import { describe, expect, it } from 'vitest'
import { withoutLow } from '../src/lib/visible-rows.ts'

const rows = [
  { id: 'a', confidence: 'high' as const },
  { id: 'b', confidence: 'low' as const },
  { id: 'c', confidence: 'low' as const },
  { id: 'd' },
]

describe('withoutLow', () => {
  it('hides low-confidence rows by default', () => {
    expect(withoutLow(rows, false, () => false).map((r) => r.id)).toEqual(['a', 'd'])
  })

  it('shows them after the opt-in', () => {
    expect(withoutLow(rows, true, () => false).map((r) => r.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('keeps a low row the user saved or picked', () => {
    expect(withoutLow(rows, false, (r) => r.id === 'c').map((r) => r.id)).toEqual(['a', 'c', 'd'])
  })
})
