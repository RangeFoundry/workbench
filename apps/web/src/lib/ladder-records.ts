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
import type { Say } from '../i18n/translate.ts'
import { storedOf } from './firearm.ts'
import { ladderValues, type RunnableLadderKind } from './seating-ladder.ts'
import { type StringStats, stringStats } from './string-stats.ts'
import { type UnitSystem, withUnit } from './units.ts'
import { WordedError } from './worded-error.ts'

/** A ladder step as `Load.ladderRecords` keys it: its kind and its value in the stored unit (g, mm, K). */
export type StepKey = Pick<LadderRecord, 'kind' | 'value'>

/** The key of a step whose value is `si`, SI. */
export const stepKey = (kind: RunnableLadderKind, si: number): StepKey => ({
  kind,
  value: storedOf(ladderStepKinds[kind], si).value,
})

/** As the schema tells one step from another: values closer than a millionth of the stored unit. */
export const sameStep = (r: StepKey, key: StepKey) => r.kind === key.kind && Math.abs(r.value - key.value) < 1e-6

/** A step as the strip and the lists name it: its charge, seating length or powder temperature in the units shown. */
export function stepText(key: StepKey, system: UnitSystem) {
  const si = toSi(ladderStepKinds[key.kind], key.value)
  return withUnit(key.kind === 'charge' ? 'charge' : key.kind === 'seating' ? 'length' : 'temperature', system, si)
}

export const recordAt = (records: readonly LadderRecord[], key: StepKey) => records.find((r) => sameStep(r, key))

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

/** Undefined for a step without shots, a group or pressure signs. */
export function measuredOf(r: LadderRecord | undefined): Measured | undefined {
  if (!r || (!r.strings?.length && !r.group && !r.pressureSigns?.length)) return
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

/** Whether a string or a step has room for one more shot or string. */
export const roomFor = {
  string: (r: LadderRecord | undefined) => (r?.strings?.length ?? 0) < recordLimits.strings,
  shot: (shots: number) => shots < recordLimits.stringShots,
}

/** A step has shots: chronograph shots or shots on the target. */
export const hasShots = (r: LadderRecord | undefined) =>
  (r?.strings?.some((s) => s.shots.length > 0) ?? false) || (r?.group?.shots?.length ?? 0) > 0

/** What Link to load attaches to a step: a chronograph string (m/s), or a group (mm from the point of aim). */
export type Attach =
  | { kind: 'string'; shots: NonNullable<LadderRecord['strings']>[number]['shots'] }
  | { kind: 'group'; group: NonNullable<LadderRecord['group']> }

/** The schema's limits of a step record (`packages/schema/src/load.ts`), and how each is worded. */
const recordLimits = { strings: 20, stringShots: 200, groupShots: 100 }
export const limitSay = {
  strings: (t) => t('A step takes at most {count} strings.', { count: recordLimits.strings }),
  stringShots: (t) => t('A string takes at most {count} shots.', { count: recordLimits.stringShots }),
  groupShots: (t) => t('A step takes at most {count} shots on the target.', { count: recordLimits.groupShots }),
} satisfies Record<keyof typeof recordLimits, Say>

/** A string joins the step's strings; a group replaces the step's group. Throws past the schema's limits, which the load could then not be saved with. */
export function attached(r: LadderRecord, a: Attach): LadderRecord {
  if (a.kind === 'group') {
    if ((a.group.shots?.length ?? 0) > recordLimits.groupShots) throw new WordedError(limitSay.groupShots)
    return { ...r, group: a.group }
  }
  if (a.shots.length > recordLimits.stringShots) throw new WordedError(limitSay.stringShots)
  if ((r.strings?.length ?? 0) >= recordLimits.strings) throw new WordedError(limitSay.strings)
  return { ...r, strings: [...(r.strings ?? []), { shots: a.shots }] }
}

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

/** A record as text whatever the order of its keys, so an edit undone compares equal. */
const json = (r: LadderRecord | undefined) =>
  JSON.stringify(r ?? null, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )

/** A step record another tab changed or removed in the store since `opened`, and this tab did not, follows the store; this tab's own change wins. With `opened` unknown, this tab's records win. */
export function withStoredRecords(
  record: UserRecord,
  stored: UserRecord | undefined,
  opened: readonly LadderRecord[] | undefined,
): UserRecord {
  if (record.kind !== 'load' || stored?.kind !== 'load' || !opened) return record
  const mine = record.data.ladderRecords ?? []
  const theirs = stored.data.ladderRecords ?? []
  let own = mine
  for (const key of [...theirs, ...opened]) {
    const [now, was] = [recordAt(theirs, key), recordAt(opened, key)]
    if (json(now) === json(was) || json(recordAt(own, key)) !== json(was)) continue
    own = withRecord(own, key, () => now ?? { kind: key.kind, value: key.value })
  }
  if (own === mine) return record
  const { ladderRecords: _, ...data } = record.data
  return { ...record, data: own.length ? { ...data, ladderRecords: own } : data }
}
