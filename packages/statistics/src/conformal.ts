import { nth } from './errors.ts'
import { need } from './issue.ts'

const two53 = 2 ** 53

/** Smallest group count G with G / (G + 1) at least `level`, so a finite-sample group-wise conformal upper bound exists (`apps/docs/docs/models/validation.md`). */
export function conformalMinGroups(level: number): number {
  need(Number.isFinite(level) && level > 0 && level < 1, {
    code: 'levelOutsideUnit',
    params: {},
  })
  if (level <= 0.5) return 1
  const raw = level / (1 - level)
  if (Number.isFinite(raw) && raw <= Number.MAX_SAFE_INTEGER) {
    const g = Math.floor(raw)
    if (g >= 1 && g / (g + 1) >= level && (g === 1 || (g - 1) / g < level)) return g
  }
  const m = BigInt(level * two53)
  const k = BigInt((1 - level) * two53)
  return Number((m + k - 1n) / k)
}

/** Refuses any non-finite score before group-count checks so invalid data never hides behind null. */
function checkFiniteScores(groups: readonly (readonly number[])[]): void {
  for (const group of groups)
    for (const score of group) need(Number.isFinite(score), { code: 'scoresNotFinite', params: {} })
}

/** Running group counts of the pooled empirical CDF: complete groups contribute exact 1 without float drift. */
interface PooledState {
  sizes: number[]
  seen: Int32Array
  complete: number
  partial: Map<number, number>
}

/** Records one observation of `group` into `state`. */
function advanceGroup(state: PooledState, group: number): void {
  const next = (state.seen[group] ?? 0) + 1
  state.seen[group] = next
  const size = nth(state.sizes, group)
  if (next === size) {
    state.partial.delete(group)
    state.complete++
  } else state.partial.set(group, next / size)
}

/** Exact sum of per-group empirical CDFs at the current block, or 0 while the upper bound stays below `level`. */
function pooledCdfAt(state: PooledState, count: number, level: number): number {
  if ((state.complete + state.partial.size) / (count + 1) < level) return 0
  let sum = state.complete
  for (const share of state.partial.values()) sum += share
  return sum
}

/** Finite-sample group-wise pooled-CDF conformal upper quantile at `level` over non-empty score `groups`, giving every group equal weight 1 / (G + 1); null when fewer than `conformalMinGroups(level)` non-empty groups are present (`apps/docs/docs/models/validation.md`). */
export function conformalUpperBound(
  groups: readonly (readonly number[])[],
  level = 0.9,
): number | null {
  const minGroups = conformalMinGroups(level)
  checkFiniteScores(groups)
  const nonEmpty = groups.filter((g) => g.length > 0)
  const count = nonEmpty.length
  if (count < minGroups) return null
  const entries = nonEmpty
    .flatMap((group, index) => group.map((score) => ({ score, group: index })))
    .toSorted((a, b) => a.score - b.score)
  const state: PooledState = {
    sizes: nonEmpty.map((g) => g.length),
    seen: new Int32Array(count),
    complete: 0,
    partial: new Map(),
  }
  for (let i = 0; i < entries.length; ) {
    const score = nth(entries, i).score
    // right-continuous empirical CDF: every tied score at `score` counts together
    while (i < entries.length && nth(entries, i).score === score) {
      advanceGroup(state, nth(entries, i).group)
      i++
    }
    if (pooledCdfAt(state, count, level) / (count + 1) >= level) return score
  }
  return null
}
