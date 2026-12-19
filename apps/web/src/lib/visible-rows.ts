import type { ConfidenceClass } from '@rangefoundry/schema'
import { useMemo } from 'react'
import { useKeptIds } from './kept-records.ts'
import { useShowLow } from './low-confidence-choice.ts'

/** `rows` without the records of low confidence while the setting is off; a record that saved records name stays, and a design of the browser has no class. */
export function useVisibleRows<T extends { id: string; confidence?: ConfidenceClass | undefined }>(
  rows: readonly T[],
): readonly T[] {
  const showLow = useShowLow()
  const kept = useKeptIds()
  return useMemo(
    () => (showLow ? rows : rows.filter((r) => r.confidence !== 'low' || kept.has(r.id))),
    [rows, showLow, kept],
  )
}
