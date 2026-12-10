import { type LadderRecord, type Load, userRecord } from '@rangefoundry/schema'
import { storedRecord, storedRecords, updateRecord } from '@/platform/user-store.ts'
import { msg } from '../i18n/translate.ts'
import { eventRoundsDue, withCountedRounds } from './firearm.ts'
import { changeDraftLoad, claimDraftKey, ownDraft } from './load-draft.ts'
import { openLoadsKey, parseOpenLoads } from './open-loads.ts'
import { canonicalJson } from './user-data.ts'
import { WordedError } from './worded-error.ts'

/** A load Range mode enters shots for: an unsaved load of the workbench in this browser tab, else a saved load. */
export interface RangeLoad {
  /** The saved load's id, also for its unsaved changes; `draft:<index>` for a load never saved. */
  value: string
  name: string
  data: Load
  /** The saved load's id, none for a load never saved. */
  id: string | undefined
  /** Its tab in this browser tab's draft, when it has unsaved changes: the shots go there, as the workbench shows them. */
  draft: number | undefined
}

/** The loads to list, unsaved ones first, and the one the workbench shows. */
export async function rangeLoads(): Promise<{ loads: RangeLoad[]; shown: string | undefined }> {
  const [key, { records }] = await Promise.all([claimDraftKey(), storedRecords()])
  const own = ownDraft(key)
  const drafts = (own?.tabs ?? []).map(
    (tb, i): RangeLoad => ({
      value: tb.file.id ?? `draft:${i}`,
      name: tb.name,
      data: tb.data,
      id: tb.file.id,
      draft: i,
    }),
  )
  const saved = records.flatMap((r): RangeLoad[] =>
    r.kind === 'load' && !drafts.some((d) => d.id === r.id)
      ? [{ value: r.id, name: r.name, data: r.data, id: r.id, draft: undefined }]
      : [],
  )
  let open: string | undefined
  try {
    open = parseOpenLoads(localStorage.getItem(openLoadsKey)).active
  } catch {}
  const active = own && own.active >= 0 ? drafts[own.active]?.value : undefined
  return { loads: [...drafts, ...saved], shown: active ?? open }
}

/** `d` with its step records changed by `change`; none left drops the field. */
export const withRecords = (d: Load, change: (rs: LadderRecord[]) => LadderRecord[]): Load => {
  const records = change(d.ladderRecords ?? [])
  const { ladderRecords: _, ...rest } = d
  return records.length ? { ...rest, ladderRecords: records } : rest
}

/** The shots, chronograph and group, that `change` takes out of `rs` or changes, each as text with its step, sorted. */
function takenShots(rs: readonly LadderRecord[], change: (rs: LadderRecord[]) => LadderRecord[]) {
  const shots = (list: readonly LadderRecord[]) =>
    list.flatMap((r) =>
      [...(r.strings ?? []).flatMap((s) => s.shots), ...(r.group?.shots ?? [])].map((x) =>
        canonicalJson([r.kind, r.value, x]),
      ),
    )
  const left = shots(change([...rs]))
  return JSON.stringify(
    shots(rs)
      .filter((x) => {
        const i = left.indexOf(x)
        if (i >= 0) left.splice(i, 1)
        return i < 0
      })
      .sort(),
  )
}

const changedMeanwhile = msg('Another tab changed these shots meanwhile; they show as stored now.')

/** Writes the step records of `l` changed by `change` where the workbench reads them, and gives the load as written; a change that would take out or change other shots than on `l`, as another tab wrote them meanwhile, is refused. */
export async function changeRecords(l: RangeLoad, change: (rs: LadderRecord[]) => LadderRecord[]): Promise<Load> {
  const taken = takenShots(l.data.ladderRecords ?? [], change)
  const replayed = (rs: LadderRecord[]) => {
    if (takenShots(rs, change) !== taken) throw new WordedError((t) => t(changedMeanwhile))
    return change(rs)
  }
  if (l.draft !== undefined) return changeDraftLoad(await claimDraftKey(), l.draft, (d) => withRecords(d, replayed))
  const invalid = new WordedError((t) => t('The stored load is not a valid load.'))
  if (!l.id) throw invalid
  const written = await updateRecord(l.id, (raw) => {
    const r = userRecord.safeParse(raw)
    if (!r.success || r.data.kind !== 'load') throw invalid
    return userRecord.parse({ ...r.data, saved: new Date().toISOString(), data: withRecords(r.data.data, replayed) })
  })
  if (written?.kind !== 'load') throw invalid
  return written.data
}

/** The step records of `loads` fired on a day, newest day first; a record without a date is left out. */
export function rangeDays(loads: readonly RangeLoad[]) {
  const days = new Map<string, { load: RangeLoad; record: LadderRecord }[]>()
  for (const load of loads)
    for (const record of load.data.ladderRecords ?? [])
      if (record.date) days.set(record.date, [...(days.get(record.date) ?? []), { load, record }])
  return [...days].sort(([a], [b]) => (a < b ? 1 : -1)).map(([date, steps]) => ({ date, steps }))
}

/** Chronograph shots of the step records fired on `date`, excluded and fouling shots too: each was a round fired. */
const dayShots = (records: readonly LadderRecord[] | undefined, date: string) =>
  (records ?? []).reduce(
    (n, r) => (r.date === date ? n + (r.strings ?? []).reduce((m, s) => m + s.shots.length, 0) : n),
    0,
  )

const fnv = (text: string, seed: number) => {
  let h = seed
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
  return h.toString(16).padStart(8, '0')
}

/** The reference a firearm counts a saved load's range day under, derived from load and day so every tab counts it once; four seeded FNV-1a hashes, not a secret. */
export function rangeDayRef(loadId: string, date: string) {
  const text = `range:user:${loadId}:${date}`
  const [a = '', b = '', c = '', d = ''] = [2166136261, 3339675911, 1013904223, 1664525].map((x) => fnv(text, x))
  return `user:${a}-${b.slice(0, 4)}-8${b.slice(5, 8)}-a${c.slice(1, 4)}-${c.slice(4)}${d}`
}

/** `shots` of the day's `total` that the firearm's round count does not hold yet. */
export type RoundOffer = { firearm: string; name: string; day: string; total: number; shots: number }

/** The newest range day of the load with shots the firearm's count does not hold yet; undefined for a load never saved, or a firearm not of this browser or without a count. */
export async function roundOfferOf(load: RangeLoad): Promise<RoundOffer | undefined> {
  const firearm = load.data.firearm?.startsWith('user:') ? load.data.firearm.slice(5) : undefined
  const records = load.data.ladderRecords ?? []
  if (!firearm || !load.id || records.length === 0) return
  const f = userRecord.safeParse(await storedRecord(firearm))
  if (!f.success || f.data.kind !== 'firearm') return
  const dates = [...new Set(records.flatMap((r) => (r.date ? [r.date] : [])))].sort().reverse()
  for (const date of dates) {
    const total = dayShots(records, date)
    const day = rangeDayRef(load.id, date)
    const shots = eventRoundsDue(f.data.data, day, total)
    if (shots > 0) return { firearm, name: f.data.name, day, total, shots }
  }
}

/** Adds the `n` rounds typed for the offer's day, sighters and fouling shots too, unless the count changed since the offer; the count written. */
export async function addDayRounds(offer: RoundOffer, n: number) {
  const written = await updateRecord(offer.firearm, (raw) => {
    const f = userRecord.safeParse(raw)
    if (!f.success || f.data.kind !== 'firearm' || n < 1) return
    return eventRoundsDue(f.data.data, offer.day, offer.total) === offer.shots
      ? withCountedRounds(f.data, offer.day, n, new Date())
      : undefined
  })
  return written?.kind === 'firearm' ? written.data.roundCount : undefined
}
