/** What the lists show of the catalogue: records of a data set switched off or of low confidence stay out unless the user chose them or saved records name them. */
import type { CatalogueIndex, IndexRow, SetIndex } from '@rangefoundry/use-cases/catalog'
import { listedSets, setIndexes } from './data-sets.ts'
import { keptRecordIds } from './kept-records.ts'

const shown = <T extends { id: string; confidence?: string | undefined }>(
  rows: IndexRow<T>[],
  kept: ReadonlySet<string>,
  ok: boolean,
  showLow: boolean,
) => rows.filter((r) => kept.has(r.item.id) || (ok && (showLow || r.item.confidence !== 'low')))

/** The indexes of the data sets as the lists show them: the sets `on` with their records, `showLow` or not; of a set off, only the records that saved records name, with their makers. */
export async function visibleSets(on: readonly string[], showLow: boolean): Promise<SetIndex[]> {
  const [kept, listed] = await Promise.all([keptRecordIds(), listedSets().catch(() => [])])
  const holding = listed.filter((s) => !on.includes(s.id) && [...kept].some((id) => id.startsWith(`${s.idPrefix}-`)))
  const sets = await setIndexes([...on, ...holding.map((s) => s.id)])
  return sets.map((s) => {
    const setOn = on.includes(s.set)
    const powders = shown(s.powders, kept, setOn, showLow)
    const bullets = shown(s.bullets, kept, setOn, showLow)
    const makers = new Set([...powders, ...bullets].map((r) => r.item.manufacturer))
    return {
      ...s,
      powders,
      bullets,
      manufacturers: setOn ? s.manufacturers : s.manufacturers.filter((m) => makers.has(m.item.id)),
    }
  })
}

/** The index and the sets as the lists show them; `key` changes with what they hold. */
export async function visibleCatalogue(index: CatalogueIndex, on: readonly string[], showLow: boolean) {
  const [kept, sets] = await Promise.all([keptRecordIds(), visibleSets(on, showLow)])
  const own = <T extends { id: string; confidence?: string | undefined }>(rows: IndexRow<T>[]) =>
    shown(rows, kept, true, showLow)
  return {
    index: {
      ...index,
      cartridges: own(index.cartridges),
      powders: own(index.powders),
      primers: own(index.primers),
      bullets: own(index.bullets),
      cases: own(index.cases),
    },
    sets,
    key: `${showLow}:${sets.map((s) => `${s.set}/${s.bullets.length}/${s.powders.length}`).join(',')}:${[...kept].toSorted().join(',')}`,
  }
}
