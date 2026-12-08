import {
  fromSi,
  type LadderRecord,
  type Load,
  ladderStepKinds,
  type ShotGroup,
  toSi,
  type UserRecord,
} from '@rangefoundry/schema'
import { groupStatistics } from '@rangefoundry/shot-groups'
import { storedOf } from './firearm.ts'
import { ladderValues, type RunnableLadderKind } from './seating-ladder.ts'
import { type StringStats, stringStats } from './string-stats.ts'
import { WordedError } from './worded-error.ts'

/** A ladder step as `Load.ladderRecords` keys it: its kind and its value in the stored unit (g, mm, K). */
export type StepKey = Pick<LadderRecord, 'kind' | 'value'>

/** The key of a step whose value is `si`, SI. */
export const stepKey = (kind: RunnableLadderKind, si: number): StepKey => ({
  kind,
  value: storedOf(ladderStepKinds[kind], si).value,
})

/** As the schema tells one step from another: values closer than a millionth of the stored unit. */
const sameStep = (r: StepKey, key: StepKey) =>
  r.kind === key.kind && Math.abs(r.value - key.value) < 1e-6

export const recordAt = (records: readonly LadderRecord[], key: StepKey) =>
  records.find((r) => sameStep(r, key))

/** A record that holds nothing but its key is left out, so clearing every field removes it. */
const empty = (r: LadderRecord) => Object.keys(r).every((k) => k === 'kind' || k === 'value')

/** `records` with the record of `key` changed by `change`, added when there was none. */
export function withRecord(
  records: readonly LadderRecord[],
  key: StepKey,
  change: (r: LadderRecord) => LadderRecord,
): LadderRecord[] {
  const at = records.findIndex((r) => sameStep(r, key))
  const next = change(at < 0 ? { kind: key.kind, value: key.value } : (records[at] as LadderRecord))
  const rest = records.filter((_, i) => i !== at)
  if (empty(next)) return rest
  return at < 0 ? [...records, next] : records.map((r, i) => (i === at ? next : r))
}

/** What the grid and the compare show of a step's record; SI. */
export interface Measured {
  /** The chronograph shots in the statistics: all strings, without excluded and fouling shots. */
  velocity: StringStats | undefined
  /** Shots of the strings, all of them. */
  shots: number
  /** The group as measured, else the extreme spread of its shots, m. */
  group: number | undefined
  groupDistance: number | undefined
  signs: NonNullable<LadderRecord['pressureSigns']>
}

/** Undefined for a step without a record. */
export function measuredOf(r: LadderRecord | undefined): Measured | undefined {
  if (!r) return
  const all = (r.strings ?? []).flatMap((s) => s.shots)
  const g = r.group
  const spread =
    g?.shots && g.shots.length > 1
      ? groupStatistics({
          shots: g.shots.map((s) => ({
            x: toSi('length', s.x.value),
            y: toSi('length', s.y.value),
            excluded: s.excluded ?? false,
          })),
          distance: toSi('length', g.distance.value),
        }).extremeSpread
      : undefined
  return {
    velocity: stringStats(all.filter((s) => !s.fouling)),
    shots: all.length,
    group: g?.size ? toSi('length', g.size.value) : spread,
    groupDistance: g && toSi('length', g.distance.value),
    signs: r.pressureSigns ?? [],
  }
}

/** A step has shots: chronograph shots or shots on the target. */
export const hasShots = (r: LadderRecord | undefined) =>
  (r?.strings?.some((s) => s.shots.length > 0) ?? false) || (r?.group?.shots?.length ?? 0) > 0

/** What Link to load attaches to a step: a chronograph string (m/s), or a group (mm from the point of aim). */
export type Attach =
  | { kind: 'string'; shots: NonNullable<LadderRecord['strings']>[number]['shots'] }
  | { kind: 'group'; group: NonNullable<LadderRecord['group']> }

/** A string joins the step's strings; a group replaces the step's group. */
export const attached = (r: LadderRecord, a: Attach): LadderRecord =>
  a.kind === 'string'
    ? { ...r, strings: [...(r.strings ?? []), { shots: a.shots }] }
    : { ...r, group: a.group }

/** A group of Shot groups (target m) as a step's group: shots from the point of aim, mm. */
export function groupAttach(g: ShotGroup): Attach {
  const aim = g.aim ?? { x: 0, y: 0 }
  const mm = (m: number) => ({ value: fromSi('length', m) })
  return {
    kind: 'group',
    group: {
      distance: mm(g.distance),
      shots: g.shots.map((s) => ({
        x: mm(s.x - aim.x),
        y: mm(s.y - aim.y),
        ...(s.excluded && { excluded: true }),
      })),
    },
  }
}

/** The steps of a saved load as the workbench runs them, in its order; one step for a load without a ladder; none without the ladder's start. */
export function savedSteps(load: Load): StepKey[] {
  const ladder = load.analysis?.ladder
  const kind: RunnableLadderKind = ladder?.kind ?? 'charge'
  const typed = load.analysis?.overrides?.propellantTemperature
  const start =
    kind === 'charge'
      ? load.charge?.value
      : kind === 'seating'
        ? load.seating?.value.value
        : typed === undefined
          ? undefined
          : fromSi('absoluteTemperature', toSi('temperature', typed))
  if (start === undefined) return []
  if (!ladder || ladder.step === undefined || ladder.stepCount < 2) return [{ kind, value: start }]
  return ladderValues(start, ladder.step, ladder.stepCount, ladder.direction).map((v) => ({
    kind,
    value: Number(v.toPrecision(12)),
  }))
}

/** The stored load with `a` attached to step `key`; throws when the stored record is not a load. */
export function attachToStored(raw: UserRecord, key: StepKey, a: Attach, now: Date): UserRecord {
  if (raw.kind !== 'load') throw new WordedError((t) => t('The stored load is not a valid load.'))
  const ladderRecords = withRecord(raw.data.ladderRecords ?? [], key, (r) => attached(r, a))
  return { ...raw, saved: now.toISOString(), data: { ...raw.data, ladderRecords } }
}

/** A step record another tab changed in the store since `opened`, and this tab did not, stays; this tab's own change wins. */
export function withStoredRecords(
  record: UserRecord,
  stored: UserRecord | undefined,
  opened: readonly LadderRecord[],
): UserRecord {
  if (record.kind !== 'load' || stored?.kind !== 'load') return record
  const json = (r: LadderRecord | undefined) => JSON.stringify(r ?? null)
  let own = record.data.ladderRecords ?? []
  for (const s of stored.data.ladderRecords ?? []) {
    const was = recordAt(opened, s)
    if (json(s) === json(was) || json(recordAt(own, s)) !== json(was)) continue
    own = withRecord(own, s, () => s)
  }
  if (own === (record.data.ladderRecords ?? [])) return record
  return { ...record, data: { ...record.data, ladderRecords: own } }
}
