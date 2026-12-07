import {
  type ConfidenceLowering,
  confidenceRank,
  type MeasurementMethod,
  type SourceRecord,
  sourceBaseConfidence,
  sourceReference,
} from '@rangefoundry/schema'
import { isObject } from './json-object.ts'

/**
 * The source records by id, the ids records cite, the files that embed each other source, and by
 * file the source record id of each provenance source, undefined for an embedded one.
 */
export type SourceIndex = {
  byId: Map<string, SourceRecord>
  cited: Set<string>
  embedded: Map<string, Set<string>>
  citations: Map<string, (string | undefined)[]>
}

/** An index of `records` with nothing cited yet. */
export function sourceIndex(records: SourceRecord[]): SourceIndex {
  return {
    byId: new Map(records.map((s) => [s.id, s])),
    cited: new Set(),
    embedded: new Map(),
    citations: new Map(),
  }
}

/** The file being read, where its errors go, and the source records. */
type Resolving = { index: SourceIndex; file: string; errors: string[] }

/** The source record `id`, marked cited, or undefined with an error. */
function cite(id: string, index: SourceIndex, where: string, errors: string[]) {
  const record = index.byId.get(id)
  if (!record) errors.push(`${where}: unknown source "${id}"`)
  else index.cited.add(id)
  return record
}

/** The key of an embedded source: its SHA-256, else its title and URL as printed. */
function embeddedKey({ sha256, title, url }: Record<string, unknown>): string {
  if (typeof sha256 === 'string') return sha256
  // oxlint-disable-next-line typescript/no-base-to-string -- the key of a malformed URL as before; the schema reports the URL
  return `${String(title)} ${url === undefined || url === null ? '' : String(url)}`
}

/** Combines two confidence lowerings conservatively: keeps the lower class and joins both reasons. */
function mergeLowering(
  own: ConfidenceLowering | undefined,
  shared: ConfidenceLowering | undefined,
): ConfidenceLowering | undefined {
  if (!own) return shared
  if (!shared) return own
  const to = confidenceRank(own.to) <= confidenceRank(shared.to) ? own.to : shared.to
  const reason = own.reason === shared.reason ? own.reason : `${own.reason}; ${shared.reason}`
  return { to, reason }
}

/** Combines two measurement methods conservatively: a reference cannot raise a shared source's method. */
function mergeMethod(
  own: MeasurementMethod | undefined,
  shared: MeasurementMethod | undefined,
  where: string,
  errors: string[],
): MeasurementMethod | undefined {
  if (!own) return shared
  if (!shared) return own
  const ownRank = confidenceRank(sourceBaseConfidence({ method: own }, 'measured') ?? 'low')
  const sharedRank = confidenceRank(sourceBaseConfidence({ method: shared }, 'measured') ?? 'low')
  if (ownRank > sharedRank) {
    errors.push(`${where}: cannot raise measurement method from ${shared} to ${own}`)
    return shared
  }
  return own
}

function mergeSourceRecord(
  record: SourceRecord,
  ref: {
    note?: string | undefined
    lowerConfidence?: ConfidenceLowering | undefined
    method?: MeasurementMethod | undefined
    [key: string]: unknown
  },
  where: string,
  errors: string[],
) {
  const { source: _source, note, lowerConfidence: ownLower, method: ownMethod, ...own } = ref
  const {
    id: _id,
    note: shared,
    lowerConfidence: sharedLower,
    method: sharedMethod,
    ...rest
  } = record
  const notes = [note, shared].filter(Boolean).join(' ')
  const lowerConfidence = mergeLowering(ownLower, sharedLower)
  const method = mergeMethod(ownMethod, sharedMethod, `${where}.method`, errors)
  return {
    ...rest,
    ...own,
    ...(method && { method }),
    ...(lowerConfidence && { lowerConfidence }),
    ...(notes && { note: notes }),
  }
}

/** A reference resolved to the source record with this record's parts, or an embedded source noted. */
function resolveSource(entry: unknown, at: string, { index, file, errors }: Resolving) {
  if (!isObject(entry)) return entry
  if (!('source' in entry)) {
    const key = embeddedKey(entry)
    index.embedded.set(key, (index.embedded.get(key) ?? new Set()).add(file))
    return entry
  }
  const parsed = sourceReference.safeParse(entry)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(
        `${file}: ${at}${issue.path.length ? `.${issue.path.join('.')}` : ''}: ${issue.message}`,
      )
    }
    return entry
  }
  const record = cite(parsed.data.source, index, `${file}: ${at}`, errors)
  if (!record) return entry
  return mergeSourceRecord(record, parsed.data, `${file}: ${at}`, errors)
}

/** The title, edition, URL and SHA-256 of a source record that is a rule book. */
const ruleBookOf = ({ title, edition, url, sha256 }: SourceRecord) => ({
  title,
  edition,
  url,
  sha256,
})

/**
 * The record `json` of `file` with each source reference of its provenance resolved, each rule
 * book of a federation (a source record id) resolved to title, edition, URL and SHA-256, and the
 * rule book of an event type to title, edition, publisher, URL and SHA-256.
 */
export function resolveRecord(
  json: unknown,
  index: SourceIndex,
  file: string,
  errors: string[],
): unknown {
  if (!isObject(json)) return json
  const out = { ...json }
  const provenance = json['provenance']
  if (isObject(provenance) && Array.isArray(provenance['sources'])) {
    index.citations.set(
      file,
      provenance['sources'].map((s) =>
        isObject(s) && typeof s['source'] === 'string' ? s['source'] : undefined,
      ),
    )
    out['provenance'] = {
      ...provenance,
      sources: provenance['sources'].map((s, i) =>
        resolveSource(s, `provenance.sources.${i}`, { index, file, errors }),
      ),
    }
  }
  if (Array.isArray(json['ruleBooks'])) {
    out['ruleBooks'] = json['ruleBooks'].map((id, i) => {
      const at = `${file}: ruleBooks.${i}`
      if (typeof id !== 'string') {
        errors.push(`${at}: name a source record by id`)
        return id
      }
      const record = cite(id, index, at, errors)
      return record && ruleBookOf(record)
    })
  }
  if (typeof json['ruleBook'] === 'string') {
    const at = `${file}: ruleBook`
    const record = cite(json['ruleBook'], index, at, errors)
    if (record && !record.publisher) errors.push(`${at}: source "${record.id}" names no publisher`)
    out['ruleBook'] = record && { ...ruleBookOf(record), publisher: record.publisher }
  }
  return out
}

/** Each source record is cited and has a SHA-256 no other one has; returns them by SHA-256. */
function checkSourceRecords(index: SourceIndex, errors: string[]) {
  const bySha = new Map<string, string>()
  for (const s of index.byId.values()) {
    const where = `sources/${s.id}.json`
    if (!index.cited.has(s.id)) errors.push(`${where}: no record cites it`)
    if (!s.sha256) continue
    const other = bySha.get(s.sha256)
    if (other) errors.push(`${where}: same sha256 as sources/${other}.json`)
    else bySha.set(s.sha256, s.id)
  }
  return bySha
}

/**
 * Each source is stored one way: a source record that some record cites, with a SHA-256 no other
 * source record has, or embedded in one record only and not also a source record.
 */
export function checkSources(index: SourceIndex, errors: string[]): void {
  const bySha = checkSourceRecords(index, errors)
  for (const [key, files] of index.embedded) {
    const record = bySha.get(key)
    const [first, ...others] = [...files]
    if (record)
      for (const file of files) errors.push(`${file}: cite source record "${record}" by id`)
    else if (others.length) {
      errors.push(`${first}: source also in ${others.join(', ')}, make it a source record`)
    }
  }
}
