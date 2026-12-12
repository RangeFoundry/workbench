// The noise floor of apps/docs/docs/models/validation.md: how far sources that print one load differ; it prints aggregates only
import { parseArgs } from 'node:util'
import { atMuzzle } from '../src/evaluate.ts'
import { loadRecords, type Records } from '../src/records.ts'
import { type Row, readRows, type SourceClass, sourceClasses, sourceClassOf } from '../src/rows.ts'
import { splitOf } from '../src/split.ts'
import { percentile } from '../src/stats.ts'

/** A group with fewer pairs is not printed; the owner checks the rest before publishing. */
const minPairs = 5

/** The load a row prints: cartridge, bullet, printed bullet of a stand-in, powder, charge to 0.01 g (a charge printed in grains is converted), barrel, COAL and temperature as printed. */
const loadKey = (r: Row) =>
  JSON.stringify([
    r.cartridge,
    r.bullet,
    r.bulletMass === undefined ? null : r.printedBullet,
    r.powder,
    Math.round(r.charge * 100) / 100,
    r.barrel,
    r.coal,
    r.temperature,
  ])

/** Loads, source pairs, median and P90 of `differences`; null below {@link minPairs} pairs. */
function line(differences: readonly { load: string; difference: number }[]) {
  if (differences.length < minPairs) return null
  const values = differences.map((d) => d.difference)
  return {
    loads: new Set(differences.map((d) => d.load)).size,
    pairs: values.length,
    median: percentile(values, 0.5) ?? null,
    p90: percentile(values, 0.9) ?? null,
  }
}

/** Over the training rows of the loads that two or more sources (`table` labels; a source has the class of its first row) print: per pair of sources the relative velocity difference |va - vb| / ((va + vb) / 2) of their mean muzzle velocities, its median and P90 per source class pair and over all; names no row, source or cartridge. */
export function noiseFloor(rows: readonly Row[], records: Records) {
  const training = rows.filter((r) => splitOf(r.cartridge) === 'training')
  const loads = new Map<string, Map<string, { cls: SourceClass; sum: number; n: number }>>()
  let withoutSource = 0
  let notAtMuzzle = 0
  for (const row of training) {
    if (row.table === undefined) {
      withoutSource++
      continue
    }
    const corrected = atMuzzle(row, records)
    if ('reason' in corrected) {
      notAtMuzzle++
      continue
    }
    const key = loadKey(row)
    const sources = loads.get(key) ?? new Map()
    const s = sources.get(row.table) ?? { cls: sourceClassOf(row), sum: 0, n: 0 }
    sources.set(row.table, { ...s, sum: s.sum + corrected.velocity, n: s.n + 1 })
    loads.set(key, sources)
  }
  const differences: { pair: string; load: string; difference: number }[] = []
  for (const [load, sources] of loads) {
    const list = [...sources.values()]
    for (const [i, a] of list.entries())
      for (const b of list.slice(i + 1)) {
        const [va, vb] = [a.sum / a.n, b.sum / b.n]
        const pair = [a.cls, b.cls].toSorted((x, y) => sourceClasses.indexOf(x) - sourceClasses.indexOf(y)).join('/')
        differences.push({ pair, load, difference: Math.abs(va - vb) / ((va + vb) / 2) })
      }
  }
  const pairs = [...new Set(differences.map((d) => d.pair))].toSorted()
  return {
    notice: 'simulation, not load data',
    rows: { training: training.length, withoutSource, notAtMuzzle },
    overall: line(differences),
    byClassPair: Object.fromEntries(
      pairs.flatMap((pair) => {
        const l = line(differences.filter((d) => d.pair === pair))
        return l ? [[pair, l]] : []
      }),
    ),
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { rows: { type: 'string' }, records: { type: 'string', multiple: true } },
  })
  if (!values.rows) {
    console.error('usage: noise-floor.mts --rows <rows.csv|folder> [--records <dir>]...')
    process.exit(2)
  }
  console.log(JSON.stringify(noiseFloor(readRows(values.rows).rows, loadRecords(values.records ?? [])), null, 2))
}
