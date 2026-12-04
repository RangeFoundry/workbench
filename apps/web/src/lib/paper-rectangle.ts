import type { Point } from '@rangefoundry/shot-groups'
import { nth } from './nth.ts'

/** The rectangle of least area about the paper's outline (a convex hull, photo px), by its center and longer side: a sheet seen turned is measured along its own edge, not along the photo's axes. One of the hull's edges lies on that rectangle's side. */
export function paperRectangle(hull: readonly Point[]): { centre: Point; long: number } {
  let best = { area: Number.POSITIVE_INFINITY, centre: nth(hull, 0), long: 0 }
  for (let i = 0; i < hull.length; i++) {
    const a = nth(hull, i)
    const b = nth(hull, (i + 1) % hull.length)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (!length) continue
    const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const p of hull) {
      const pu = p.x * u.x + p.y * u.y
      const pv = p.y * u.x - p.x * u.y
      ;[u0, u1, v0, v1] = [Math.min(u0, pu), Math.max(u1, pu), Math.min(v0, pv), Math.max(v1, pv)]
    }
    const [w, h] = [u1 - u0, v1 - v0]
    if (w * h >= best.area) continue
    const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2]
    best = {
      area: w * h,
      centre: { x: cu * u.x - cv * u.y, y: cu * u.y + cv * u.x },
      long: Math.max(w, h),
    }
  }
  return { centre: best.centre, long: best.long }
}
