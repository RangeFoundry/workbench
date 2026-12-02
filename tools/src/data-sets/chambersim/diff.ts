import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { grain, type KeyKind, keyText } from './convert.ts'
import { entryKey, type KeyEvents, keyKinds, type LedgerEntry } from './ledger.ts'

/** The JSON of a set's record files by id. */
type RecordFiles = ReadonlyMap<string, Record<string, unknown>>

/** What the report of one kind compares: the ledger events, the record files before and after, and the key text of each id. */
type KindChanges = {
  events: KeyEvents
  before: RecordFiles
  after: RecordFiles
  keys: ReadonlyMap<string, string>
}

const renameMass = 0.05 * grain + 1e-9

/** A citation's URL and date name the commit, so every update changes them. */
const commitFields = new Set(['url', 'retrieved'])
const withoutCommit = (provenance: unknown): unknown =>
  JSON.parse(JSON.stringify(provenance ?? null, (k, v) => (commitFields.has(k) ? undefined : v)))

/** The fields of a record whose values differ between `before` and `after`, the citations' commit aside. */
function changedFields(before: Record<string, unknown>, after: Record<string, unknown>) {
  const fields = [...new Set([...Object.keys(after), ...Object.keys(before)])]
  const value = (record: Record<string, unknown>, field: string) =>
    field === 'provenance' ? withoutCommit(record[field]) : record[field]
  return fields.filter((f) => !isDeepStrictEqual(value(before, f), value(after, f)))
}

const bulletMatch = z.object({
  manufacturer: z.string(),
  diameter: z.object({ value: z.number() }),
  mass: z.object({ value: z.number() }),
})
const powderMatch = z.object({
  manufacturer: z.string(),
  sourceModel: z.object({ burnRate: z.number() }),
})

/** Why a record retired in this update may be the added record `added` under a new name, or undefined. */
function renameReason(kind: KeyKind, retired: unknown, added: unknown): string | undefined {
  if (kind === 'powders') {
    const [a, b] = [powderMatch.parse(retired), powderMatch.parse(added)]
    const same =
      a.manufacturer === b.manufacturer && a.sourceModel.burnRate === b.sourceModel.burnRate
    return same ? 'same maker and Ba' : undefined
  }
  const [a, b] = [bulletMatch.parse(retired), bulletMatch.parse(added)]
  if (a.manufacturer !== b.manufacturer || a.diameter.value !== b.diameter.value) return undefined
  const moved = Math.abs(a.mass.value - b.mass.value)
  if (moved === 0) return 'same maker, diameter and mass'
  return moved <= renameMass ? 'same maker and diameter, mass within 0.05 gr' : undefined
}

/** The report lines of one kind: what changed, and the possible renames among its retired and added keys. */
function kindLines(kind: KeyKind, { events, before, after, keys }: KindChanges): string[] {
  const text = (e: LedgerEntry) => keyText(entryKey(e))
  const renamed = new Set(events.renamed.map((r) => r.to.id))
  const changed = [...after]
    .filter(([id]) => !renamed.has(id) && before.get(id)?.retired === undefined)
    .flatMap(([id, record]) => {
      const was = before.get(id)
      const fields = was ? changedFields(was, record) : []
      return fields.length > 0 ? [`${keys.get(id)}: ${fields.join(', ')}`] : []
    })
  const back = events.restored.map((e) => `${text(e)}, id ${e.id}`)
  const moved = events.renamed.map((r) => `${keyText(r.from)} -> ${text(r.to)}, id kept`)
  const part = (label: string, items: string[], separator = ', ') =>
    items.length > 0 ? [`${label} ${items.length} (${items.join(separator)})`] : []
  const parts = [
    ...part('added', events.added.map(text)),
    ...part('changed', changed, '; '),
    ...part('retired', events.retired.map(text)),
    ...part('restored', back, '; '),
    ...part('renamed', moved, '; '),
    ...part('excluded', events.excluded.map(text)),
  ]
  const renames = events.retired.flatMap((gone) =>
    events.added.flatMap((added) => {
      const reason = renameReason(kind, before.get(gone.id), after.get(added.id))
      return reason ? [`${gone.id} -> ${text(added)} (${reason})`] : []
    }),
  )
  return [
    `${kind}: ${parts.length > 0 ? parts.join(', ') : 'no change'}`,
    ...(renames.length > 0 ? [`possible renames: ${renames.join('; ')}`] : []),
  ]
}

/** The update report from the commit `from` (none on a first run) to `to`, and whether anything changed. */
export function updateReport(
  from: string | undefined,
  to: string,
  kinds: Record<KeyKind, KindChanges>,
): { text: string; changed: boolean } {
  const lines = keyKinds.flatMap((kind) => kindLines(kind, kinds[kind]))
  const changed = lines.some((line) => !line.endsWith(': no change'))
  const short = (commit: string) => commit.slice(0, 8)
  const header = `${from ? short(from) : 'none'} -> ${short(to)}`
  return { text: [header, ...lines, ''].join('\n'), changed }
}

/** The refusal of an update that retires more than 10 % or more than 50 of the `current` records of `kind`, or undefined. */
export function dropRefusal(kind: KeyKind, retired: number, current: number): string | undefined {
  if (retired <= 50 && retired * 10 <= current) return undefined
  return `${kind}: the update retires ${retired} of ${current} records, more than 10 % or 50; pass --accept-drop ${kind} to write it`
}
