import type { InteriorLoad } from '@rangefoundry/ballistics'

/** What a free run reads of the seated bullet, m: the jump to the lands (none where the seating gives none), the seating depth and the bullet length, the bearing the record friction stands on. */
export interface SeatedBullet {
  jump?: number | undefined
  depth: number
  length: number
}

/** A free run to the lands laid over a load built from records. */
export type FreeRun = (load: InteriorLoad, seated: SeatedBullet) => InteriorLoad

type Profile = NonNullable<NonNullable<InteriorLoad['resistance']>['engraving']>

/** Pressure linear from `start` at travel `from` to `end` at `to`, 0 outside; m and Pa. */
interface Piece {
  from: number
  to: number
  start: number
  end: number
}

// shortcut: a step inside a profile rises over 1 nm, as its travels must rise; replace when the solver takes a step in the profile
const stepWidth = 1e-9

const valueAt = (p: Piece, x: number) => {
  if (x === p.from) return p.start
  if (x === p.to) return p.end
  return p.start + ((x - p.from) * (p.end - p.start)) / (p.to - p.from)
}

/** The load's engraving profile as pieces, its first point moved to travel `at`. */
function rampAt(load: InteriorLoad, at: number): Piece[] {
  const profile = load.resistance?.engraving ?? []
  const shift = at - (profile[0]?.travel ?? 0)
  return profile.slice(1).flatMap((b, i) => {
    const a = profile[i]
    return a ? [{ from: a.travel + shift, to: b.travel + shift, start: a.pressure, end: b.pressure }] : []
  })
}

/** The profile of the sum of `pieces`: a step where one starts or ends inside the profile takes a second point {@link stepWidth} after it. */
function profileOf(pieces: readonly Piece[]): Profile {
  const used = pieces.filter((p) => p.to > p.from)
  const sum = (x: number, holds: (p: Piece) => boolean) => used.filter(holds).reduce((s, p) => s + valueAt(p, x), 0)
  const travels = [...new Set(used.flatMap((p) => [p.from, p.to]))].toSorted((a, b) => a - b)
  return travels.flatMap((x, i) => {
    const left = sum(x, (p) => p.from < x && x <= p.to)
    const right = sum(x, (p) => p.from <= x && x < p.to)
    if (i === 0) return [{ travel: x, pressure: right }]
    const next = travels[i + 1]
    // a step closer to the next travel than its width keeps one point, as travels must rise
    if (next === undefined || left === right || next - x <= stepWidth) return [{ travel: x, pressure: left }]
    return [
      { travel: x, pressure: left },
      { travel: x + stepWidth, pressure: right },
    ]
  })
}

/** `load` with the engraving profile of `pieces`, the friction kept. */
function withPieces(load: InteriorLoad, pieces: readonly Piece[]): InteriorLoad {
  const engraving = profileOf(pieces)
  return { ...load, resistance: { ...load.resistance, engraving: engraving.length > 0 ? engraving : undefined } }
}

const jumpOf = (s: SeatedBullet) => Math.max(0, s.jump ?? 0)

/** (a) The engraving ramp starts at the jump; only the friction acts over the free run, as the workbench's `rampAtJump`. */
const ramp: FreeRun = (load, s) => withPieces(load, rampAt(load, jumpOf(s)))

/** (b) As (a), with the jammed load's resistance at shot start, max(p_st, p_f + p_e(0)), held over the free run. */
const start: FreeRun = (load, s) => {
  const j = jumpOf(s)
  const friction = load.resistance?.friction ?? 0
  const first = load.resistance?.engraving?.[0]?.pressure ?? 0
  const held = Math.max(0, load.startPressure - friction, first)
  return withPieces(load, [...rampAt(load, j), { from: 0, to: j, start: held, end: held }])
}

/** (c) As (a), with the record friction stress on the bullet side area still in the case neck, p_f (s - x) / L over the seating depth s, at every jump. */
const neck: FreeRun = (load, s) => {
  const friction = load.resistance?.friction ?? 0
  const depth = Math.min(Math.max(s.depth, 0), s.length)
  return withPieces(load, [
    ...rampAt(load, jumpOf(s)),
    { from: 0, to: depth, start: (friction * depth) / s.length, end: 0 },
  ])
}

/** The free-run variants measured against today's load, which leaves the ramp where the record law starts it (`apps/docs/docs/research/interior-free-run-variants.md`). */
export const freeRuns = { ramp, start, neck } as const satisfies Record<string, FreeRun>
