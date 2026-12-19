import { useEffect, useState } from 'react'
import type { BulletSummary, PowderSummary } from '../lib/api-types.ts'
import { visibleSets } from '../lib/catalogue-visibility.ts'
import { useOnSets } from '../lib/data-set-choice.ts'
import { useKeptIds } from '../lib/kept-records.ts'
import { useShowLow } from '../lib/low-confidence-choice.ts'
import {
  fetchManufacturers,
  manufacturerAliases,
  manufacturerNames,
  withManufacturerName,
} from '../lib/manufacturers.ts'

type Summaries = { bullets: BulletSummary; powders: PowderSummary }

/** The rows of `list` of every data set switched on, with their manufacturers' names and their set id as `origin`; none until read. */
export function useSetRows<L extends keyof Summaries>(list: L) {
  const ids = useOnSets()
  const showLow = useShowLow()
  const kept = useKeptIds()
  const [rows, setRows] = useState<ReturnType<typeof withManufacturerName<Summaries[L] & { origin: string }>>>([])
  useEffect(() => {
    let live = true
    Promise.all([
      visibleSets(ids, showLow, kept),
      // without the manufacturer listing the rows still show, without their makers' names
      fetchManufacturers().catch(() => []),
    ]).then(
      ([indexes, makers]) => {
        if (!live) return
        const items = indexes.flatMap((index) =>
          index[list].map((r) => ({
            // a set row's item is the API's list item of its kind, as the loaders cast the built-in rows
            ...(r.item as unknown as Summaries[L]),
            origin: r.origin ?? index.set,
          })),
        )
        setRows(withManufacturerName(items, manufacturerNames(makers), manufacturerAliases(makers)))
      },
      // a set that cannot be read shows no rows, as one that is off
      () => live && setRows([]),
    )
    return () => {
      live = false
    }
  }, [ids, showLow, kept, list])
  return rows
}
