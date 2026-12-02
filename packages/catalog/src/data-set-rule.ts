import type { DataSet, SourceRecord } from '@rangefoundry/schema'
import { nonMakerSources } from './maker-rows.ts'
import type { SourceIndex } from './sources.ts'

/** Where the set's source record `source` differs from the manifest `set` in license or URL, or is missing. */
function sourceErrors(set: DataSet, source: SourceRecord | undefined): string[] {
  const where = `sources/${set.source}.json`
  if (!source) return [`${where}: missing`]
  const errors: string[] = []
  if (source.license !== set.license)
    errors.push(`${where}: license is ${source.license ?? 'missing'}, set.json says ${set.license}`)
  if (source.url !== set.url)
    errors.push(`${where}: url is ${source.url ?? 'missing'}, set.json says ${set.url}`)
  return errors
}

/**
 * The publication rule of a data set's records, which the catalog check runs on them in place of
 * the maker-source rule (`makerRows`): the records are another project's data, published under its
 * license with its attribution. The manifest gives the attribution, license, source URL and removal
 * contact (its schema requires each); the rule adds that the attribution names the removal contact,
 * the source URL names the converted commit, the set's source record carries the same license and
 * URL and is not a listed non-maker source, and every record file in `files` cites that source record
 * only. `citations` gives the cited source ids of each record file, undefined for an embedded source.
 */
export function dataSetRule(
  set: DataSet,
  source: SourceRecord | undefined,
  files: readonly string[],
  citations: SourceIndex['citations'],
): string[] {
  const errors: string[] = []
  if (Object.hasOwn(nonMakerSources, set.source))
    errors.push(`set.json: source "${set.source}" is a listed non-maker source`)
  if (!set.attribution.includes(set.removalContact))
    errors.push(`set.json: attribution does not name the removal contact ${set.removalContact}`)
  if (!set.url.includes(set.commit))
    errors.push(`set.json: url does not name the commit ${set.commit}`)
  errors.push(...sourceErrors(set, source))
  for (const file of files)
    if (citations.get(file)?.some((id) => id !== set.source))
      errors.push(`${file}: cites a source other than the set's source "${set.source}"`)
  return errors
}
