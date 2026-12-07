import type { z } from 'zod'

/**
 * Dot paths of the bullet fields a record may hold without provenance: the plain facts a maker prints
 * (name, product number, diameter, weight, length, coefficients, twists, the printed construction
 * wording and the enums mapped from it), our own `note` and the `retired` marker of a data set
 * record. Every other field is detailed and needs provenance. A `note` is our own text and basic in
 * every kind that has one, as in the identity set of the kinds without field classes
 * (`packages/catalog/src/coverage.ts`). In the catalogue a basic field that holds a number still
 * needs a source for its confidence class (`packages/catalog/src/confidence.ts`).
 */
export const bulletBasicFields: readonly string[] = [
  'id',
  'manufacturer',
  'productNumber',
  'name',
  'productLine',
  'caliber',
  'diameter',
  'mass',
  'length',
  'nameOnly',
  'ballisticCoefficients',
  'recommendedTwist',
  'slowestTwist',
  'tip.type',
  'base.type',
  'construction',
  'note',
  'retired',
]

/**
 * Dot paths of the powder fields a record may hold without provenance: name, maker, grain form, base,
 * the makers' burn-rate charts, the uses the maker states, our own `note` (basic in every kind that
 * has one, see {@link bulletBasicFields}) and the `retired` marker of a data set record. Every other
 * field is detailed and needs provenance, `sourceModel` too.
 */
export const powderBasicFields: readonly string[] = [
  'id',
  'manufacturer',
  'name',
  'grainForm',
  'propellantBase',
  'burnRateCharts',
  'scope',
  'note',
  'retired',
]

/**
 * Dot paths of the detailed fields a maker's published source (site, table, catalogue, safety data
 * sheet) may cover: the country of origin, the bullet geometry, and the powder aliases, bulk density,
 * composition, kernel and transport classification. A path covers the fields below it.
 * Thermochemistry, listed cartridges, load data and the burn-model values of another program
 * (`sourceModel`) never come from a maker source. A maker's load table is the data a `fitted`
 * source names: such a source covers `interior` and nothing else.
 */
export const makerSourceFields: {
  readonly bullet: readonly string[]
  readonly powder: readonly string[]
} = {
  bullet: [
    'country',
    'base.length',
    'base.diameter',
    'base.angle',
    'base.cavityDiameter',
    'base.cavityDepth',
    'ogive',
    'cannelure',
    'tip.length',
    'tip.mouthDiameter',
    'meplatDiameter',
    'noseLength',
    'baseToOgive',
    'bearingLength',
    'construction.jacket.thickness',
  ],
  powder: [
    'country',
    'aliases',
    'bulkDensity',
    'composition',
    'perforation',
    'grainDimensions',
    'heatOfExplosion',
    'transport',
  ],
}

/** Detailed paths below a basic one; the longest matching path decides a field's class. */
const detailedBelowBasic = {
  bullet: ['construction.jacket.thickness'],
  powder: [],
} as const satisfies Record<'bullet' | 'powder', readonly string[]>

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * The dot paths of the detailed fields a bullet or powder record holds: every field outside the basic
 * fields of its kind ({@link bulletBasicFields}, {@link powderBasicFields}), where the longest listed
 * path that matches a field decides its class. `provenance` itself is not a field here.
 */
export function detailedFields(kind: 'bullet' | 'powder', record: object): string[] {
  const basic = kind === 'bullet' ? bulletBasicFields : powderBasicFields
  const detailed: readonly string[] = detailedBelowBasic[kind]
  const listed = [...basic, ...detailed]
  const found: string[] = []
  const walk = (value: object, prefix: string, inherited: boolean) => {
    for (const [key, v] of Object.entries(value)) {
      const path = prefix + key
      if (v === undefined || path === 'provenance') continue
      const isBasic = basic.includes(path) || (inherited && !detailed.includes(path))
      if (isPlainObject(v) && listed.some((p) => p.startsWith(`${path}.`)))
        walk(v, `${path}.`, isBasic)
      else if (!isBasic) found.push(path)
    }
  }
  walk(record, '', false)
  return found
}

/** Refuses each detailed field of a record without provenance; basic fields need no source. */
export function needsProvenance(
  kind: 'bullet' | 'powder',
  record: { provenance?: unknown },
  ctx: z.RefinementCtx,
): void {
  if (record.provenance !== undefined) return
  for (const field of detailedFields(kind, record))
    ctx.addIssue({
      code: 'custom',
      path: field.split('.'),
      message: `${field} is a detailed field: needs provenance`,
    })
}
