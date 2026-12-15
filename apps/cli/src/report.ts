import { barrelClasses } from './metrics.ts'
import type { Change, CompareResult, FitResult, Metrics, VerifyResult } from './result.ts'
import { sourceClasses } from './rows.ts'

/** A fraction as percent with one decimal, `-` for none. */
const pct = (x: number | null | undefined) => (x == null ? '-' : (100 * x).toFixed(1))
/** A change in percentage points with its sign, `-` for none. */
const signed = (x: number | null | undefined) => (x == null ? '-' : `${x > 0 ? '+' : ''}${(100 * x).toFixed(2)}`)

/** The half width and training rows of each barrel class that has one. */
const widthsLine = (interval: VerifyResult['interval']) =>
  barrelClasses
    .flatMap((c) => {
      const w = interval.byBarrel?.[c]
      return w ? [`${c} ${pct(w.halfWidth)} % (${w.trainingRows} ${w.trainingRows === 1 ? 'row' : 'rows'})`] : []
    })
    .join(', ') || 'none'

/** Left-aligned first column, right-aligned others, two spaces apart. */
function table(head: string[], body: string[][]): string {
  const all = [head, ...body]
  const widths = head.map((_, i) => Math.max(...all.map((r) => (r[i] ?? '').length)))
  return all
    .map((r) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i] ?? 0) : c.padStart(widths[i] ?? 0))).join('  '))
    .join('\n')
}

const rowsOf = (name: string, m: Metrics) => [
  name,
  `${m.rows.used}/${m.rows.inSplit}`,
  pct(m.velocity?.median),
  pct(m.velocity?.p90),
  pct(m.pressure?.median),
  pct(m.pressure?.p90),
  pct(m.interval?.coverage),
]

const metricHead = ['group', 'used', 'v med %', 'v P90 %', 'p med %', 'p P90 %', 'cover %']

/** The line of the published load files a run read, none for CSV rows. */
function publishedLines(p: VerifyResult['published']) {
  if (!p) return []
  const skipped = Object.entries(p.skipped).map(([k, n]) => `${k} ${n}`)
  return [
    `published loads: ${p.files} files, ${p.rows} rows${skipped.length > 0 ? `; skipped: ${skipped.join(', ')}` : ''}`,
  ]
}

/** The line that marks a screen of `--fit`, with the version of the build that evaluated it, none for a run that fitted. */
function screenLines(name: string, s: VerifyResult['screen']) {
  if (!s) return []
  return [`${name}screen: the values of a saved fit, not fitted in this run; evaluated at version ${s.version}`]
}

/** The pooled exponent of `--exponent family` and the one each family chose. */
const exponentLine = (name: string, pooled: number, families: [string, number][]) =>
  `${name}exponent: pooled ${pooled}; ${families.map(([k, e]) => `${k} ${e}`).join(', ')}`

/** The lines of the pressure rows of a fit, a head line and one per key, none without them. */
function pressureLines(name: string, p: FitResult['pressure']) {
  if (!p) return []
  return [
    `${name}pressure: sigma ${p.sigma}, one factor per ${p.by}`,
    ...Object.entries(p.factors).map(([k, f]) => `  ${k} factor ${f.factor.toFixed(3)} (${f.rows} rows)`),
  ]
}

/** The exponents, energy-level factor and pressure factors of the fit an evaluation ran with, none for what it did not set. */
function fitLines(name: string, f: VerifyResult['fit']) {
  if (!f) return []
  return [
    ...(f.exponent ? [exponentLine(name, f.exponent.pooled, Object.entries(f.exponent.families))] : []),
    ...(f.energy ? [`${name}energy: factor ${f.energy.factor}`] : []),
    ...pressureLines(name, f.pressure),
  ]
}

/** A standard error in percent with two decimals. */
const se = (x: number) => (100 * x).toFixed(2)

/** The lines of `--folds`: the rule, one line per fold and each quantity over all folds with its standard error; none without it. */
function foldLines(f: VerifyResult['folds']) {
  if (!f) return []
  const pooled = (['velocity', 'pressure'] as const).flatMap((q) => {
    const a = f.aggregate[q]
    if (!a) return []
    return [
      `all folds ${q}: median ${pct(a.median.value)} % (se ${se(a.median.standardError)}), P90 ${pct(a.p90.value)} % (se ${se(a.p90.standardError)}) over ${a.rows} rows of ${a.cartridges} cartridges`,
    ]
  })
  return [
    `folds: ${f.count} over the ${f.cartridges} cartridges of the training and validation splits, salt ${f.salt}; each scored by a fit on the others`,
    table(
      metricHead.map((h, i) => (i === 0 ? 'fold: cartridges' : h)),
      f.each.map((e) => rowsOf(`${e.fold}: ${e.cartridges.length}`, e.overall)),
    ),
    ...pooled,
  ]
}

/** The charge elasticity of all rows, none for a result without it. */
function elasticityLines(e: Metrics['elasticity']) {
  if (!e) return []
  const quantity = (name: string, q: NonNullable<typeof e>['velocity']) =>
    q
      ? `${name} model ${q.model.toFixed(3)}, printed ${q.printed.toFixed(3)}, ratio ${q.ratio?.toFixed(3) ?? '-'} (${q.groups} ${q.groups === 1 ? 'group' : 'groups'})`
      : `${name} no group`
  return [
    `charge elasticity, median over groups: ${quantity('velocity', e.velocity)}; ${quantity('pressure', e.pressure)}`,
  ]
}

/** The PIT decile histogram of `interval`, plus per source class when more than one class has a PIT (or when overall has none). */
function pitLines(interval: Metrics['interval'], bySourceClass?: VerifyResult['bySourceClass']) {
  const lines = interval?.pit ? [`interval PIT (deciles %): ${interval.pit.map((x) => pct(x)).join(' ')}`] : []
  const classPits = sourceClasses.flatMap((cls) => {
    const pit = bySourceClass?.[cls]?.interval?.pit
    return pit ? [[cls, pit] as const] : []
  })
  if (classPits.length > 1 || (lines.length === 0 && classPits.length > 0))
    for (const [cls, pit] of classPits)
      lines.push(`  source class ${cls} PIT (deciles %): ${pit.map((x) => pct(x)).join(' ')}`)
  return lines
}

/** Per-source-class indented table rows for a held-out validation split. */
function splitClassRows(bySourceClass?: VerifyResult['bySourceClass']) {
  return sourceClasses.flatMap((cls) => {
    const m = bySourceClass?.[cls]
    return m ? [rowsOf(`  class ${cls}`, m)] : []
  })
}

const emptyRow = (name: string) => [name, '-', '-', '-', '-', '-', '-']

/** Format a blocked extrapolation cutoff with its axis unit. */
function cutoffLabel(axis: 'chargeRatio' | 'barrelLength' | 'boreDiameter', threshold: number) {
  if (axis === 'chargeRatio') return threshold.toFixed(3)
  if (axis === 'barrelLength') return `${Math.round(threshold)} mm`
  return `${threshold.toFixed(2)} mm`
}

const splitAxes = [
  ['chargeRatio', 'charge ratio'],
  ['barrelLength', 'barrel length'],
  ['boreDiameter', 'bore diameter'],
] as const

const tailSides = [
  ['bottom', '<=', '<'],
  ['top', '>=', '>'],
] as const

/** Table rows and PIT lines for the blocked extrapolation splits. */
function extrapolationRows(extrapolation: NonNullable<VerifyResult['extrapolation']>) {
  const body: string[][] = []
  const pits: string[] = []
  for (const [key, label] of splitAxes)
    for (const [side, inclusiveOp, strictOp] of tailSides) {
      const tail = extrapolation[key][side]
      if (!tail) {
        body.push(emptyRow(`${label} ${side} 10 % (no data)`))
        continue
      }
      const op = tail.strict ? strictOp : inclusiveOp
      body.push(
        rowsOf(`${label} ${side} 10 % (${op} ${cutoffLabel(key, tail.threshold)})`, tail.overall),
        ...splitClassRows(tail.bySourceClass),
      )
      if (tail.overall.interval?.pit)
        pits.push(`  ${label} ${side} 10 % PIT (deciles %): ${tail.overall.interval.pit.map(pct).join(' ')}`)
    }
  return { body, pits }
}

/** Table row and PIT line for `leaveOneSourceOut`. */
function sourceOutRows(loso: NonNullable<VerifyResult['leaveOneSourceOut']> | null) {
  if (!loso) return { body: [emptyRow('leave-one-source-out (no data)')], pits: [] }
  const omitted = loso.omitted
    ? `, ${loso.omitted.sources} omitted: ${loso.omitted.rows} ${loso.omitted.rows === 1 ? 'row' : 'rows'}`
    : ''
  const label = `leave-one-source-out (${loso.sources} ${loso.sources === 1 ? 'source' : 'sources'}${omitted})`
  return {
    body: [rowsOf(label, loso.overall), ...splitClassRows(loso.bySourceClass)],
    pits: loso.overall.interval?.pit
      ? [`  leave-one-source-out PIT (deciles %): ${loso.overall.interval.pit.map(pct).join(' ')}`]
      : [],
  }
}

/** The validation-only leave-one-source-out and blocked extrapolation splits table, none on other splits. */
function validationSplitLines(r: VerifyResult) {
  if (r.leaveOneSourceOut === undefined && r.extrapolation === undefined) return []
  const body: string[][] = []
  const pits: string[] = []
  if (r.leaveOneSourceOut !== undefined) {
    const loso = sourceOutRows(r.leaveOneSourceOut)
    body.push(...loso.body)
    pits.push(...loso.pits)
  }
  if (r.extrapolation) {
    const extra = extrapolationRows(r.extrapolation)
    body.push(...extra.body)
    pits.push(...extra.pits)
  }
  return [
    'held-out validation splits:',
    table(
      metricHead.map((h, i) => (i === 0 ? 'split' : h)),
      body,
    ),
    ...pits,
  ]
}

/** The bound of one group: printed over model minus 1, or none with fewer than 9 sources. */
function boundText(b: NonNullable<VerifyResult['pressureBound']>['overall']) {
  if (!b) return 'no pressure row'
  const rows = `${b.rows} ${b.rows === 1 ? 'row' : 'rows'}`
  if (b.upper === null) return `none: ${b.sources} ${b.sources === 1 ? 'source' : 'sources'}, 9 needed, ${rows}`
  return `${b.upper > 0 ? '+' : ''}${pct(b.upper)} %, score ${b.rank} of ${b.sources} sources, ${rows}`
}

/** The conformal pressure bound of a validation run, all and per source class; none on other runs. */
function boundLines(bound: VerifyResult['pressureBound']) {
  if (!bound) return []
  return [
    `pressure bound, printed over model - 1, one-sided 90 % by source: all ${boundText(bound.overall)}`,
    ...sourceClasses.flatMap((cls) => {
      const b = bound.bySourceClass[cls]
      return b === undefined ? [] : [`  class ${cls} ${boundText(b)}`]
    }),
  ]
}

/** `verify` as text: the version, the screen line, the fit's options, the interval and one line per group. */
export function verifyTable(r: VerifyResult): string {
  const groups = [
    rowsOf('all', r.overall),
    ...sourceClasses.flatMap((cls) => {
      const m = r.bySourceClass?.[cls]
      return m ? [rowsOf(`source class ${cls}`, m)] : []
    }),
    ...(r.estimatedCapacity ? [rowsOf('estimated capacity', r.estimatedCapacity)] : []),
    ...Object.entries(r.byFamily).map(([k, m]) => rowsOf(`family ${k}`, m)),
    ...Object.entries(r.byPowder).map(([k, m]) => rowsOf(`powder ${k}`, m)),
    // --group-by family or powder repeats the rows listed above
    ...(r.grouped && r.grouped.by !== 'family' && r.grouped.by !== 'powder'
      ? Object.entries(r.grouped.groups).map(([k, m]) => rowsOf(`${r.grouped?.by} ${k}`, m))
      : []),
    ...(r.notInFittedSet
      ? [
          rowsOf(
            `powder not in the fitted set: no data (${r.notInFittedSet.powders} powders without a value)`,
            r.notInFittedSet,
          ),
        ]
      : []),
  ]
  const reasons = Object.entries(r.overall.rows.notUsed).map(([k, n]) => `${k} ${n}`)
  const bases = Object.entries(r.overall.pressureByBasis).map(
    ([k, p]) => `${k} ${pct(p.median)} / ${pct(p.p90)} % (${p.rows} rows)`,
  )
  return [
    `model ${r.model}  version ${r.modelVersion}`,
    ...screenLines('', r.screen),
    ...fitLines('', r.fit),
    ...publishedLines(r.published),
    `split ${r.split}  salt ${r.splitSalt}${r.powderSplitSalt ? `  held-out powder half, salt ${r.powderSplitSalt}` : ''}  interval half width ${r.folds ? 'of the class of each row in its fold' : `${widthsLine(r.interval)} of ${r.interval.trainingRows} training rows`}`,
    table(metricHead, groups),
    ...pitLines(r.overall.interval, r.bySourceClass),
    ...(reasons.length > 0 ? [`not used: ${reasons.join(', ')}`] : []),
    ...(bases.length > 0 ? [`pressure by basis, median / P90: ${bases.join(', ')}`] : []),
    ...elasticityLines(r.overall.elasticity),
    ...validationSplitLines(r),
    ...boundLines(r.pressureBound),
    ...foldLines(r.folds),
  ].join('\n')
}

const changeRow = (name: string, c: Change) => [
  name,
  `${c.usedRows > 0 ? '+' : ''}${c.usedRows}`,
  signed(c.velocityMedian),
  signed(c.velocityP90),
  signed(c.pressureMedian),
  signed(c.pressureP90),
  signed(c.intervalCoverage),
]

/** The line of each quantity of the paired change, none without it. */
function pairedLines(p: CompareResult['paired']) {
  if (!p) return []
  return (['velocity', 'pressure'] as const).flatMap((q) => {
    const c = p[q]
    if (!c) return []
    return [
      `paired ${q}: median ${signed(c.median.change)} (se ${(100 * c.median.standardError).toFixed(2)}), P90 ${signed(c.p90.change)} (se ${(100 * c.p90.standardError).toFixed(2)}) over ${c.rows} rows of ${c.cartridges} cartridges`,
    ]
  })
}

/** `compare` as text: both versions with their screen lines and fit options, the change per group and the paired change, in percentage points. */
export function compareTable(r: CompareResult): string {
  const groups = [
    changeRow('all', r.change.overall),
    ...sourceClasses.flatMap((cls) => {
      const c = r.change.bySourceClass?.[cls]
      return c ? [changeRow(`source class ${cls}`, c)] : []
    }),
    ...Object.entries(r.change.byFamily).map(([k, c]) => changeRow(`family ${k}`, c)),
    ...Object.entries(r.change.grouped ?? {}).map(([k, c]) => changeRow(`${r.candidate.grouped?.by} ${k}`, c)),
    ...(r.change.estimatedCapacity ? [changeRow('estimated capacity', r.change.estimatedCapacity)] : []),
  ]
  return [
    `baseline ${r.baseline.model}  version ${r.baseline.modelVersion}`,
    ...screenLines('baseline ', r.baseline.screen),
    ...fitLines('baseline ', r.baseline.fit),
    `candidate ${r.candidate.model}  version ${r.candidate.modelVersion}`,
    ...screenLines('candidate ', r.candidate.screen),
    ...fitLines('candidate ', r.candidate.fit),
    ...publishedLines(r.published),
    `split ${r.split}  salt ${r.splitSalt}  change = candidate minus baseline, percentage points`,
    table(
      metricHead.map((h, i) => (i === 1 ? 'used' : h)),
      groups,
    ),
    ...pairedLines(r.paired),
  ].join('\n')
}

/** One center of `--energy family`. */
const center = (name: string, c: { impetus: number; sigma: number; powders: number }) =>
  `  ${name} impetus ${Math.round(c.impetus)} J/kg sigma ${c.sigma.toFixed(3)} (${c.powders} powders)`

/** Each powder's fitted energy, J/kg, and where its prior came from. */
const fittedEnergyLines = (r: FitResult) =>
  Object.entries(r.powders).flatMap(([id, p]) =>
    p.energy ? [`  ${id} energy ${Math.round(p.energy.value)} J/kg (${p.energy.prior})`] : [],
  )

/** The centers of `--energy family` or the prior of `--energy published`, and each powder's fitted energy. */
function energyFitLines(r: FitResult) {
  const f = r.energyFamily
  const p = r.energyPublished
  if (f)
    return [
      `energy family: full weight at ${f.fullWeight.rows} rows over ${f.fullWeight.cartridges} cartridges`,
      ...Object.entries(f.families).map(([name, c]) => center(name, c)),
      center('pooled', f.pooled),
      ...fittedEnergyLines(r),
    ]
  if (p) return [`energy published: sigma ${p.sigma} (${p.powders} powders)`, ...fittedEnergyLines(r)]
  return []
}

/** `fit` as text: the version, one line per fitted powder, the exponents of `--exponent family`, the pressure rows and the powders not fitted. */
export function fitTable(r: FitResult): string {
  const notFitted = Object.entries(r.notFitted).map(([k, reason]) => `${k} ${reason}`)
  const e = r.energy
  return [
    `model ${r.model}  version ${r.modelVersion}  split salt ${r.splitSalt}`,
    ...(e
      ? [
          `energy: factor ${e.factor} from ${e.pressureRows} pressure rows; priors own ${e.priors.own}, by base ${e.priors.byBase}, pooled ${e.priors.pooled}`,
        ]
      : []),
    table(
      ['powder', 'rows', 'cartridges', 'vivacity', 'u', 'chi2/dof', ...(r.exponent ? ['exponent'] : [])],
      Object.entries(r.powders).map(([k, p]) => [
        k,
        `${p.rows}`,
        `${p.cartridges}`,
        p.vivacity.value.toPrecision(5),
        p.vivacity.standardUncertainty.toPrecision(2),
        p.chiSquarePerDegree === null ? '-' : p.chiSquarePerDegree.toFixed(2),
        ...(r.exponent ? [`${p.pressureExponent}`] : []),
      ]),
    ),
    ...(r.exponent
      ? [
          exponentLine(
            '',
            r.exponent.pooled,
            Object.entries(r.exponent.families).map(([k, f]) => [k, f.exponent]),
          ),
        ]
      : []),
    ...energyFitLines(r),
    ...pressureLines('', r.pressure),
    ...(notFitted.length > 0 ? [`not fitted: ${notFitted.join(', ')}`] : []),
    ...foldLines(r.folds),
  ].join('\n')
}
