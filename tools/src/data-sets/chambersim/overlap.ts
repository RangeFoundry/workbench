import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkedAgainstBullet, shotgunOnly } from '@rangefoundry/schema'
import { z } from 'zod'
import { recordsDir } from '../../catalog/catalog-records.ts'
import { grain } from './convert.ts'

const setDir = join(recordsDir, '..', 'sets', 'chambersim-reloaded')

const measure = z.object({ value: z.number() }).optional()
const source = z.looseObject({
  fields: z.array(z.string()).optional(),
  kind: z.string().optional(),
  note: z.string().optional(),
})
const bullet = z.looseObject({
  id: z.string(),
  manufacturer: z.string(),
  name: z.string(),
  productNumber: z.string().optional(),
  diameter: measure,
  mass: measure,
  length: measure,
  base: z.looseObject({ length: measure }).optional(),
  ballisticCoefficients: z.array(z.object({ dragModel: z.string(), value: z.number() })).optional(),
  provenance: z.looseObject({ sources: z.array(source) }),
})
const powder = z.looseObject({
  id: z.string(),
  manufacturer: z.string(),
  name: z.string(),
  scope: z.array(z.string()).optional(),
  bulkDensity: measure,
  note: z.string().optional(),
  interior: z
    .looseObject({ gamma: z.number().optional(), density: measure, vivacity: measure })
    .optional(),
  sourceModel: z
    .looseObject({
      burnRate: z.number(),
      gamma: z.number(),
      density: measure,
      bulkDensity: measure,
    })
    .optional(),
})
type Bullet = z.infer<typeof bullet>
type Powder = z.infer<typeof powder>

const readFolder = <T>(dir: string, schema: z.ZodType<T>) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .toSorted()
    .map((f) => schema.parse(JSON.parse(readFileSync(join(dir, f), 'utf8'))))

/** Lowercase letters and digits of `text`, the form two names are compared in. */
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')

/** The lowercase words of letters and digits of `text`, each between spaces, so that a whole-word search is a substring search. */
const words = (text: string) =>
  ` ${text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(' ')} `

/** Whether the source bullet `s` names the catalog bullet `c`: one maker, and the catalog's product number as whole words of the source name or the same name. */
const sameBullet = (s: Bullet, c: Bullet) =>
  s.manufacturer === c.manufacturer &&
  ((!!c.productNumber && words(s.name).includes(words(c.productNumber))) ||
    plain(s.name) === plain(c.name))

/** Whether the source bullet `s` names the catalog bullet `c` with one letter B, C or T after the product number, the suffixes of other box sizes. */
const suffixedBullet = (s: Bullet, c: Bullet) =>
  s.manufacturer === c.manufacturer &&
  !!c.productNumber &&
  ['b', 'c', 't'].some((x) =>
    words(s.name).includes(`${words(c.productNumber ?? '').trimEnd()}${x} `),
  )

/** Whether the source powder `s` names the catalog powder `c`: one maker, and the same name with the source's lot left out. */
const samePowder = (s: Powder, c: Powder) =>
  s.manufacturer === c.manufacturer && plain(s.name.replace(/ \([^)]*\)$/, '')) === plain(c.name)

/** Pairs each source record with its catalog match; a source record with several matches is set apart. */
function pair<T extends { id: string }>(set: T[], catalog: T[], same: (s: T, c: T) => boolean) {
  const pairs: [T, T][] = []
  const ambiguous: string[] = []
  for (const s of set) {
    const found = catalog.filter((c) => same(s, c))
    if (found.length > 1) ambiguous.push(`${s.id}: ${found.map((c) => c.id).join(', ')}`)
    else if (found[0]) pairs.push([s, found[0]])
  }
  return { pairs, ambiguous }
}

type Field<T> = {
  name: string
  unit: string
  tolerance: number
  value: (r: T) => number | undefined
  /** Whether the source record marks its value of the field as an estimate. */
  estimated: (s: T) => boolean
}

/** The fields the source marks as computed, not published. */
const computedFields = (b: Bullet) =>
  b.provenance.sources.filter((s) => s.kind === 'computed').flatMap((s) => s.fields ?? [])

/** The record's coefficient of `model`, none when it has several by velocity band. */
const bc = (model: string) => (b: Bullet) => {
  const found = b.ballisticCoefficients?.filter((c) => c.dragModel === model) ?? []
  return found.length === 1 ? found[0]?.value : undefined
}

const bulletFields: Field<Bullet>[] = [
  {
    name: 'diameter',
    unit: 'mm',
    tolerance: 0.02,
    value: (b) => b.diameter?.value,
    estimated: () => false,
  },
  {
    name: 'mass',
    unit: 'g',
    tolerance: 0.5 * grain,
    value: (b) => b.mass?.value,
    estimated: () => false,
  },
  {
    name: 'length',
    unit: 'mm',
    tolerance: 0.1,
    value: (b) => b.length?.value,
    estimated: (b) => computedFields(b).includes('length'),
  },
  {
    name: 'boat-tail length',
    unit: 'mm',
    tolerance: 0.1,
    value: (b) => b.base?.length?.value,
    estimated: (b) => computedFields(b).includes('base'),
  },
  { name: 'G1 BC', unit: '', tolerance: 0.005, value: bc('G1'), estimated: () => false },
  { name: 'G7 BC', unit: '', tolerance: 0.005, value: bc('G7'), estimated: () => false },
]

/** The source's list of the values it chose, not took from a publication, `''` without one. */
const chosen = (p: Powder) =>
  /Not published and therefore only typical (?:or chosen )?values: ([^.]*)/.exec(
    p.note ?? '',
  )?.[1] ?? ''

const powderFields: Field<Powder>[] = [
  {
    name: 'gamma',
    unit: '',
    tolerance: 0.01,
    value: (p) => p.interior?.gamma ?? p.sourceModel?.gamma,
    estimated: (p) => /\bk\b/.test(chosen(p)),
  },
  {
    name: 'solid density',
    unit: 'g/cm³',
    tolerance: 0.01,
    value: (p) => p.interior?.density?.value ?? p.sourceModel?.density?.value,
    estimated: (p) => /\bpc\b|material (?:and bulk )?density/.test(chosen(p)),
  },
  {
    name: 'bulk density',
    unit: 'g/cm³',
    tolerance: 0.01,
    value: (p) => p.bulkDensity?.value ?? p.sourceModel?.bulkDensity?.value,
    estimated: (p) => /\bpcd\b|bulk density/.test(chosen(p)) && p.bulkDensity === undefined,
  },
]

/** One line per field: compared pairs, the share beyond the tolerance, estimates, and the largest differences. */
function compare<T extends { id: string }>(pairs: [T, T][], fields: Field<T>[]) {
  return fields.map((f) => {
    const both = pairs.flatMap(([s, c]) => {
      const a = f.value(s)
      const b = f.value(c)
      return a === undefined || b === undefined ? [] : [{ s, c, diff: a - b }]
    })
    const beyond = both.filter((d) => Math.abs(d.diff) > f.tolerance + 1e-9)
    const given = pairs.filter(([s]) => f.value(s) !== undefined)
    const estimated = given.filter(([s]) => f.estimated(s))
    const largest = beyond
      .toSorted((x, y) => Math.abs(y.diff) - Math.abs(x.diff))
      .slice(0, 5)
      .map((d) => `${d.s.id} / ${d.c.id} ${d.diff > 0 ? '+' : ''}${d.diff.toFixed(3)}`)
    return [
      `${f.name} (tolerance ${f.tolerance.toFixed(4)} ${f.unit}): ${given.length} matches with a set value,`,
      `${estimated.length} of them estimated by the source; ${both.length} compared,`,
      `${beyond.length} beyond (${percent(beyond.length, both.length)}),`,
      `${beyond.filter((d) => f.estimated(d.s)).length} of them estimated;`,
      `largest: ${largest.join('; ') || 'none'}`,
    ].join(' ')
  })
}

const percent = (part: number, whole: number) =>
  whole === 0 ? '-' : `${((100 * part) / whole).toFixed(1)} %`

/** Spearman's rank correlation of the pairs `xy`, ties at their mean rank. */
function rankCorrelation(xy: [number, number][]) {
  const ranks = (values: number[]) => {
    const order = values.map((v, i) => [v, i] as const).toSorted((a, b) => a[0] - b[0])
    const rank = new Array<number>(values.length)
    for (let i = 0; i < order.length; ) {
      let j = i
      while (j + 1 < order.length && order[j + 1]?.[0] === order[i]?.[0]) j++
      for (let k = i; k <= j; k++) rank[order[k]?.[1] ?? 0] = (i + j) / 2
      i = j + 1
    }
    return rank
  }
  const rx = ranks(xy.map((p) => p[0]))
  const ry = ranks(xy.map((p) => p[1]))
  const mean = (xy.length - 1) / 2
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < xy.length; i++) {
    const dx = (rx[i] ?? 0) - mean
    const dy = (ry[i] ?? 0) - mean
    sxy += dx * dy
    sxx += dx * dx
    syy += dy * dy
  }
  return sxy / Math.sqrt(sxx * syy)
}

/** `data-set:chambersim:overlap`: the bullets and powders of the converted set that match a catalog record, and how far their values differ. */
function overlap() {
  const catalogBullets = readFolder(join(recordsDir, 'bullets'), bullet)
  const catalogPowders = readFolder(join(recordsDir, 'powders'), powder)
  const setBullets = readFolder(join(setDir, 'bullets'), bullet)
  const setPowders = readFolder(join(setDir, 'powders'), powder)
  const bullets = pair(setBullets, catalogBullets, sameBullet)
  const unmatched = setBullets.filter((s) => !bullets.pairs.some(([m]) => m === s))
  const { pairs: suffixed, ambiguous: suffixedAmbiguous } = pair(
    unmatched,
    catalogBullets,
    suffixedBullet,
  )
  const powders = pair(setPowders, catalogPowders, samePowder)
  const makers = new Set(catalogBullets.map((b) => b.manufacturer))
  const sharedMakers = setBullets.filter((b) => makers.has(b.manufacturer))
  const loads = (list: Powder[]) =>
    list.reduce(
      (n, p) => n + Number(/fitted to ([\d,]+) /.exec(p.note ?? '')?.[1]?.replace(/,/g, '') ?? 0),
      0,
    )
  const shotshell = setPowders.filter(shotgunOnly)
  const fitted = powders.pairs.flatMap(([s, c]): [number, number][] =>
    s.sourceModel && c.interior?.vivacity && !shotgunOnly(s)
      ? [[s.sourceModel.burnRate, c.interior.vivacity.value]]
      : [],
  )
  const distinct = (pairs: [unknown, { id: string }][]) => new Set(pairs.map(([, c]) => c.id)).size
  return [
    `bullets: ${setBullets.length} in the set, ${catalogBullets.length} in the catalog; ${sharedMakers.length} set bullets of a catalog bullet maker`,
    `bullets matched: ${bullets.pairs.length} set records to ${distinct(bullets.pairs)} catalog records; ${bullets.ambiguous.length} ambiguous`,
    ...bullets.ambiguous.map((a) => `  ambiguous ${a}`),
    ...[...makers].toSorted().map((m) => {
      const count = (list: Bullet[]) => list.filter((b) => b.manufacturer === m).length
      const matched = bullets.pairs.filter(([s]) => s.manufacturer === m).map(([s]) => s)
      return `  ${m}: ${count(setBullets)} in the set, ${count(catalogBullets)} in the catalog, ${matched.length} matched`
    }),
    `bullets matched only with a B, C or T after the product number: ${suffixed.length} set records to ${distinct(suffixed)} catalog records, ${suffixed.filter(([, c]) => bullets.pairs.some(([, m]) => m === c)).length} of those set records to a catalog record also matched exactly; ${suffixedAmbiguous.length} ambiguous`,
    ...suffixedAmbiguous.map((a) => `  ambiguous ${a}`),
    `bullets checked against a real bullet among the matches: ${bullets.pairs.filter(([s]) => s.provenance.sources.some((x) => x.note === checkedAgainstBullet)).length}`,
    ...compare(bullets.pairs, bulletFields),
    `powders: ${setPowders.length} in the set, ${catalogPowders.length} in the catalog`,
    `powders whose note names the published loads of their fit: ${setPowders.filter((p) => /fitted to [\d,]+ /.test(p.note ?? '')).length}; ${loads(setPowders)} loads in all, ${loads(shotshell)} of them shotgun loads of ${shotshell.length} shotshell powders`,
    `powders matched: ${powders.pairs.length} set records to ${distinct(powders.pairs)} catalog records; ${powders.ambiguous.length} ambiguous`,
    ...powders.ambiguous.map((a) => `  ambiguous ${a}`),
    `powders with a published bulk density in the set among the matches: ${powders.pairs.filter(([s]) => s.bulkDensity).length}`,
    ...compare(powders.pairs, powderFields),
    `burn rate: Spearman rank correlation of the set's Ba and the catalog's fitted vivacity over ${fitted.length} matches, shotshell lots left out: ${rankCorrelation(fitted).toFixed(3)}`,
  ].join('\n')
}

if (import.meta.main) console.log(overlap())
