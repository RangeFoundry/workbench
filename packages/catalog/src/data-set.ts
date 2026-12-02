import type { DataSet } from '@rangefoundry/schema'
import type { Bundle } from './records.ts'
import type { SourceIndex } from './sources.ts'

/** The record kinds a data set holds beside its source records, each in the folder of its name. */
export const dataSetKinds = ['manufacturers', 'bullets', 'powders'] as const

/** A record of a data set, which `retired` marks once it has left the source. */
type SetRecord = { id: string; retired?: unknown }

/**
 * Errors of the records of the data set `set` (its own records only, not the built-in catalog it is
 * read against): a bullet or powder id without the set's id prefix, a record that does not cite the
 * set's source record, and counts in the manifest that differ from the records not retired. `citations`
 * gives the cited source ids of each record file.
 */
export function checkDataSet(
  set: DataSet,
  records: Pick<Bundle, (typeof dataSetKinds)[number]>,
  citations: SourceIndex['citations'],
): string[] {
  const errors: string[] = []
  for (const kind of dataSetKinds) {
    const own: readonly SetRecord[] = records[kind]
    for (const { id } of own) {
      const where = `${kind}/${id}.json`
      if (kind !== 'manufacturers' && !id.startsWith(`${set.idPrefix}-`))
        errors.push(`${where}: id does not start with the set's prefix "${set.idPrefix}-"`)
      if (!citations.get(where)?.includes(set.source))
        errors.push(`${where}: does not cite the set's source "${set.source}"`)
    }
    const current = own.filter((r) => r.retired === undefined).length
    if (current !== set.counts[kind])
      errors.push(`set.json: counts.${kind} is ${set.counts[kind]}, the set holds ${current}`)
  }
  return errors
}
