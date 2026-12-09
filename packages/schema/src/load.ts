import { z } from 'zod'
import { baseTypes } from './bullet.ts'
import { chronoShot } from './chrono-session.ts'
import type { Exact } from './exact.ts'
import { text } from './fields.ts'
import { catalogueRef, recordId, ref } from './ids.ts'
import { provenance } from './provenance.ts'
import { type QuantityKind, type QuantitySchema, quantity, units } from './units.ts'

/** A solver value a load may override: a key of {@link analysisKinds}. */
export type AnalysisKey =
  | 'volume'
  | 'boreDiameter'
  | 'boreArea'
  | 'travel'
  | 'twist'
  | 'bulletMass'
  | 'bulletDiameter'
  | 'bulletLength'
  | 'bulletBcG1'
  | 'bulletBcG7'
  | 'bulletBaseLength'
  | 'bulletBaseDiameter'
  | 'bulletCavityDiameter'
  | 'bulletCavityDepth'
  | 'pmax'
  | 'caseLength'
  | 'bulkDensity'
  | 'propellantEnergy'
  | 'gamma'
  | 'density'
  | 'covolume'
  | 'vivacity'
  | 'exponent'
  | 'referencePressure'
  | 'propellantTemperature'
  | 'ignitionPressure'
  | 'startPressure'
  | 'sebert'
  | 'formA'
  | 'formM'
  | 'formQ'
  | 'formZ1'
  | 'leakArea'
  | 'throatWear'
  | 'boreFriction'
  | 'engravingPressure'
  | 'engravingLength'
  | 'firearmMass'

/**
 * The stored quantity of each value a load may override under `analysis.overrides`, the keys of the
 * workbench without `charge` (the load's own `charge`). A bullet key takes the place of the
 * referenced bullet record's value, and a ballistic coefficient replaces all bands of its drag
 * model. The values are in the stored unit of the quantity and become SI at the solver call.
 */
export const analysisKinds: Readonly<Record<AnalysisKey, QuantityKind>> = {
  volume: 'volume',
  boreDiameter: 'length',
  boreArea: 'area',
  travel: 'length',
  twist: 'length',
  bulletMass: 'mass',
  bulletDiameter: 'length',
  bulletLength: 'length',
  bulletBcG1: 'ballisticCoefficient',
  bulletBcG7: 'ballisticCoefficient',
  bulletBaseLength: 'length',
  bulletBaseDiameter: 'length',
  bulletCavityDiameter: 'length',
  bulletCavityDepth: 'length',
  pmax: 'pressure',
  caseLength: 'length',
  bulkDensity: 'density',
  propellantEnergy: 'specificEnergy',
  gamma: 'dimensionless',
  density: 'density',
  covolume: 'specificVolume',
  vivacity: 'burnRate',
  exponent: 'dimensionless',
  referencePressure: 'pressure',
  propellantTemperature: 'temperature',
  ignitionPressure: 'pressure',
  startPressure: 'pressure',
  sebert: 'dimensionless',
  formA: 'dimensionless',
  formM: 'dimensionless',
  formQ: 'dimensionless',
  formZ1: 'dimensionless',
  leakArea: 'area',
  throatWear: 'length',
  boreFriction: 'pressure',
  engravingPressure: 'pressure',
  engravingLength: 'length',
  firearmMass: 'mass',
}

const ladderStepKindsLiteral = {
  charge: 'mass',
  seating: 'length',
  temperature: 'absoluteTemperature',
} as const satisfies Record<string, QuantityKind>

/** The stored quantity of each ladder kind: charge in g, seating length in mm, temperature step in K. */
export const ladderStepKinds: {
  readonly charge: 'mass'
  readonly seating: 'length'
  readonly temperature: 'absoluteTemperature'
} = ladderStepKindsLiteral satisfies Exact<typeof ladderStepKinds, typeof ladderStepKindsLiteral>

const overrideValue = ([key, kind]: [string, QuantityKind]) => [
  key,
  z
    .number()
    .meta({ unit: units[kind] })
    .describe(`The value of \`${key}\` in ${units[kind]}.`)
    .optional(),
]

const analysisOverridesParser = z.strictObject(
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- fromEntries loses the keys: they are those of analysisKinds
  Object.fromEntries(Object.entries(analysisKinds).map(overrideValue)) as Record<
    AnalysisKey,
    z.ZodOptional<z.ZodNumber>
  >,
)

/**
 * The solver values the user typed instead of taking them from the records the load references,
 * each in its stored unit. A key that is not a workbench value fails.
 * Inferred type: {@link AnalysisOverrides}.
 */
export const analysisOverrides: z.ZodObject<
  Record<AnalysisKey, z.ZodOptional<z.ZodNumber>>,
  z.core.$strict
> = analysisOverridesParser satisfies Exact<
  typeof analysisOverrides,
  typeof analysisOverridesParser
>

const ladderKind = z
  .enum(['charge', 'seating', 'temperature'])
  .describe(
    'What the ladder varies; `seating` varies the length set by `seating.by`. Absent: the charge.',
  )
  .optional()
const ladderStep = z
  .number()
  .positive()
  .describe(
    'Step size: g for a charge ladder, mm for a seating ladder, K for a temperature ladder. Absent until entered.',
  )
  .optional()

const loadAnalysisParser = z.object({
  overrides: analysisOverrides
    .describe(
      'Values the user typed in place of the referenced records: solver values, bullet diameter, length, ballistic coefficients and base dimensions (boat-tail length, base face diameter, hollow-base cavity diameter), `pmax` (a limit typed in place of the cartridge sheet), case length L3 and powder bulk density. Every other value follows the records.',
    )
    .optional(),
  fromDefault: z
    .array(text(64))
    .describe(
      'Keys of `overrides` whose value is an approximate default of the workbench, not typed: the workbench derives them again by its current rules when the load opens. The workbench writes it, empty when the value was typed, on every load with a `startPressure` override; a key it does not know is ignored.',
    )
    .optional(),
  bulletBase: baseTypes
    .describe(
      'The base form the user chose for the bullet instead of the one of its record (`base.type`).',
    )
    .optional(),
  barrelLength: z
    .number()
    .positive()
    .describe(
      "Barrel length typed for this load, mm: the workbench seats with it and takes it as known for the start pressure, also where it equals an assumed length. Absent: the firearm's, else the assumed default.",
    )
    .optional(),
  ladder: z
    .union([
      z.object({
        kind: ladderKind,
        stepCount: z.int().min(2).max(21).describe('Number of ladder steps.'),
        step: ladderStep,
        direction: z
          .enum(['up', 'down'])
          .describe('Steps from the charge (or seating length) up or down.'),
      }),
      z.object({
        kind: ladderKind,
        stepCount: z
          .literal([3, 5, 7, 9, 11, 13, 15, 17, 19, 21])
          .describe('Number of ladder steps, odd so the steps center on the charge.'),
        step: ladderStep,
        direction: z
          .literal('around')
          .describe('Steps centered on the charge (or seating length).'),
      }),
    ])
    .describe('The ladder of the load: step count, step size and direction.')
    .optional(),
  powders: z
    .strictObject({
      mode: z.enum(['typed', 'fill', 'target']).describe('Charge of each run.'),
      fill: z.number().min(10).max(120).describe('Case fill, %.').optional(),
      targetPressure: z.number().positive().describe('Target peak pressure, bar.').optional(),
      targetPercent: z.number().positive().describe('Target, % of CIP Pmax.').optional(),
      manufacturer: catalogueRef('manufacturer').optional(),
      base: text(200).min(1).describe('Base filter.').optional(),
      form: text(200).min(1).describe('Form filter.').optional(),
    })
    .describe('Powders tab mode and filters (GLOSSARY `powders`).')
    .optional(),
})

/**
 * What the load is analyzed with: the typed solver values and the ladder.
 * Inferred type: {@link LoadAnalysis}.
 */
export const loadAnalysis: z.ZodObject<{
  overrides: z.ZodOptional<typeof analysisOverrides>
  fromDefault: z.ZodOptional<z.ZodArray<z.ZodString>>
  bulletBase: z.ZodOptional<typeof baseTypes>
  barrelLength: z.ZodOptional<z.ZodNumber>
  ladder: z.ZodOptional<
    z.ZodUnion<
      readonly [
        z.ZodObject<{
          kind: z.ZodOptional<z.ZodEnum<z.core.util.ToEnum<'charge' | 'seating' | 'temperature'>>>
          stepCount: z.ZodInt
          step: z.ZodOptional<z.ZodNumber>
          direction: z.ZodEnum<z.core.util.ToEnum<'up' | 'down'>>
        }>,
        z.ZodObject<{
          kind: z.ZodOptional<z.ZodEnum<z.core.util.ToEnum<'charge' | 'seating' | 'temperature'>>>
          stepCount: z.ZodLiteral<3 | 5 | 7 | 9 | 11 | 13 | 15 | 17 | 19 | 21>
          step: z.ZodOptional<z.ZodNumber>
          direction: z.ZodLiteral<'around'>
        }>,
      ]
    >
  >
  powders: z.ZodOptional<
    z.ZodObject<
      {
        mode: z.ZodEnum<z.core.util.ToEnum<'typed' | 'fill' | 'target'>>
        fill: z.ZodOptional<z.ZodNumber>
        targetPressure: z.ZodOptional<z.ZodNumber>
        targetPercent: z.ZodOptional<z.ZodNumber>
        manufacturer: z.ZodOptional<z.ZodString>
        base: z.ZodOptional<z.ZodString>
        form: z.ZodOptional<z.ZodString>
      },
      z.core.$strict
    >
  >
}> = loadAnalysisParser satisfies Exact<typeof loadAnalysis, typeof loadAnalysisParser>

const component = {
  manufacturer: ref('manufacturer').describe('Manufacturer record of the component.'),
  lot: z.string().min(1).describe('Lot number as printed on the package.').optional(),
}

const bulletDescription = z
  .strictObject({
    ...component,
    model: z.string().min(1).describe('Model name of the bullet.'),
    bulletMass: quantity('mass').describe('Mass of the bullet.'),
  })
  .describe('The bullet as the publication describes it, where no record exists.')
const powderDescription = z
  .strictObject({ ...component, name: z.string().min(1).describe('Product name of the powder.') })
  .describe('The powder as the publication describes it, where no record exists.')

const sessionSnapshotParser = z.strictObject({
  session: ref('session').describe('The session the snapshot belongs to: one of `Load.sessions`.'),
  powderLot: component.lot.describe('Powder lot of the load at the session.').optional(),
  primerLot: component.lot.describe('Primer lot of the load at the session.').optional(),
  caseLot: component.lot.describe('Case lot of the load at the session.').optional(),
  bulletLot: component.lot.describe('Bullet lot of the load at the session.').optional(),
  seating: z
    .object({
      by: z.enum(['overallLength', 'baseToOgive']).describe('The length the bullet was seated by.'),
      value: quantity('length', z.number().positive()).describe('That length.'),
    })
    .describe('The seating of the load at the session.')
    .optional(),
  roundCount: z
    .int()
    .nonnegative()
    .describe('Rounds fired through the firearm at the session.')
    .optional(),
  dismissed: z
    .array(z.string().min(1).max(40))
    .max(10)
    .describe('Ids of the notes on this session that the user dismissed.')
    .optional(),
})

/**
 * What a load was when a chronograph session was attached to it, kept for the notes on a saved
 * load: the lots, the seating, the firearm's round count and the notes the user dismissed.
 * Inferred type: {@link SessionSnapshot}.
 */
export const sessionSnapshot: z.ZodObject<
  {
    session: z.ZodString
    powderLot: z.ZodOptional<z.ZodOptional<z.ZodString>>
    primerLot: z.ZodOptional<z.ZodOptional<z.ZodString>>
    caseLot: z.ZodOptional<z.ZodOptional<z.ZodString>>
    bulletLot: z.ZodOptional<z.ZodOptional<z.ZodString>>
    seating: z.ZodOptional<
      z.ZodObject<{
        by: z.ZodEnum<z.core.util.ToEnum<'overallLength' | 'baseToOgive'>>
        value: QuantitySchema
      }>
    >
    roundCount: z.ZodOptional<z.ZodInt>
    dismissed: z.ZodOptional<z.ZodArray<z.ZodString>>
  },
  z.core.$strict
> = sessionSnapshotParser satisfies Exact<typeof sessionSnapshot, typeof sessionSnapshotParser>

const groupLength = () => quantity('length', z.number().positive())

const ladderRecordParser = z.object({
  kind: z
    .enum(['charge', 'seating', 'temperature'])
    .describe('What the ladder step varies: the kind of the ladder it was fired in.'),
  value: z
    .number()
    .positive()
    .describe(
      'The ladder step: its charge in g, seating length in mm or powder temperature in K. With `kind` the key of the record.',
    ),
  date: z.iso.date().describe('Day the step was fired, ISO 8601.').optional(),
  strings: z
    .array(
      z.object({
        shots: z
          .array(
            chronoShot.extend({
              fouling: z
                .boolean()
                .describe('A fouling shot: fired to foul a clean barrel before the string.')
                .optional(),
            }),
          )
          .min(1)
          .max(200)
          .describe('Shots of the string in the order fired.'),
        note: text(2000).describe('Note on the string, plain text.').optional(),
      }),
    )
    .max(20)
    .describe('Chronograph strings fired at this step.')
    .optional(),
  group: z
    .object({
      distance: groupLength().describe('Muzzle to target.'),
      size: groupLength()
        .describe('Group size as measured: center to center of the two shots farthest apart.')
        .optional(),
      shots: z
        .array(
          z.object({
            x: quantity('length').describe('Right of the point of aim.'),
            y: quantity('length').describe('Up from the point of aim.'),
            excluded: z.boolean().describe('Left out of the statistics, still shown.').optional(),
          }),
        )
        .max(100)
        .describe('Shots of the group on the target.')
        .optional(),
    })
    .describe('The group shot at this step.')
    .optional(),
  pressureSigns: z
    .array(
      z.enum([
        'flattenedPrimer',
        'crateredPrimer',
        'piercedPrimer',
        'ejectorMark',
        'hardBoltLift',
        'caseHeadExpansion',
      ]),
    )
    .max(6)
    .refine((xs) => new Set(xs).size === xs.length, 'Each sign once')
    .describe(
      'Signs the user saw on fired cases or the action. Observations, not a measured pressure: each has other causes, and their absence proves no pressure either.',
    )
    .optional(),
  conditions: z
    .object({
      airTemperature: quantity('temperature').describe('Air temperature.').optional(),
      propellantTemperature: quantity('temperature')
        .describe('Temperature of the powder.')
        .optional(),
      stationPressure: quantity('pressure')
        .describe('Absolute air pressure at the site.')
        .optional(),
      relativeHumidity: quantity('relativeHumidity').describe('Relative humidity.').optional(),
      windSpeed: quantity('velocity', z.number().nonnegative()).describe('Wind speed.').optional(),
    })
    .describe('The weather when the step was fired.')
    .optional(),
  note: text(2000).describe('Note on the step, plain text.').optional(),
})

/**
 * What was measured and seen at the range for one ladder step of a load, keyed by the step's kind
 * and value: chronograph strings with cold-bore and fouling marks, the group, pressure signs and
 * the conditions. Lengths in mm. Inferred type: {@link LadderRecord}.
 */
export const ladderRecord: z.ZodObject<{
  kind: z.ZodEnum<z.core.util.ToEnum<'charge' | 'seating' | 'temperature'>>
  value: z.ZodNumber
  date: z.ZodOptional<z.ZodISODate>
  strings: z.ZodOptional<
    z.ZodArray<
      z.ZodObject<{
        shots: z.ZodArray<
          z.ZodObject<{
            velocity: QuantitySchema
            coldBore: z.ZodOptional<z.ZodBoolean>
            excluded: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<true>, z.ZodString]>>
            fouling: z.ZodOptional<z.ZodBoolean>
          }>
        >
        note: z.ZodOptional<z.ZodString>
      }>
    >
  >
  group: z.ZodOptional<
    z.ZodObject<{
      distance: QuantitySchema
      size: z.ZodOptional<QuantitySchema>
      shots: z.ZodOptional<
        z.ZodArray<
          z.ZodObject<{
            x: QuantitySchema
            y: QuantitySchema
            excluded: z.ZodOptional<z.ZodBoolean>
          }>
        >
      >
    }>
  >
  pressureSigns: z.ZodOptional<
    z.ZodArray<
      z.ZodEnum<
        z.core.util.ToEnum<
          | 'flattenedPrimer'
          | 'crateredPrimer'
          | 'piercedPrimer'
          | 'ejectorMark'
          | 'hardBoltLift'
          | 'caseHeadExpansion'
        >
      >
    >
  >
  conditions: z.ZodOptional<
    z.ZodObject<{
      airTemperature: z.ZodOptional<QuantitySchema>
      propellantTemperature: z.ZodOptional<QuantitySchema>
      stationPressure: z.ZodOptional<QuantitySchema>
      relativeHumidity: z.ZodOptional<QuantitySchema>
      windSpeed: z.ZodOptional<QuantitySchema>
    }>
  >
  note: z.ZodOptional<z.ZodString>
}> = ladderRecordParser satisfies Exact<typeof ladderRecord, typeof ladderRecordParser>

/** Two ladder values closer than this, in their stored unit (g, mm, K), are one step. */
const ladderValueTolerance = 1e-6

const loadShape = z.object({
  id: recordId.describe('Id of a catalogue load, the file name without `.json`.').optional(),
  origin: z
    .enum(['catalogue', 'user', 'shared'])
    .describe('Where the record lives: the git catalogue, this browser, or a received file.'),
  name: text(200)
    .min(1)
    .describe('Name of a catalogue load. A user load is named by its record.')
    .optional(),
  cartridge: ref('cartridge').optional(),
  firearm: ref('firearm').optional(),
  bullet: z
    .union([ref('bullet'), bulletDescription])
    .describe('The bullet: a reference, or a description in a measured catalogue load.')
    .optional(),
  powder: z
    .union([ref('powder'), powderDescription])
    .describe(
      'The powder: a reference, or a description in a measured catalogue load. A catalogue load names a catalogue powder.',
    )
    .optional(),
  powderLot: component.lot
    .describe('Lot number of the powder, as printed on the package.')
    .optional(),
  bulletLot: component.lot
    .describe('Lot number of the bullet, as printed on the package.')
    .optional(),
  charge: quantity('mass', z.number().positive()).describe('Powder mass of one round.').optional(),
  capacity: ref('case capacity')
    .describe('The water capacity of the case: a catalogue capacity, or one the user measured.')
    .optional(),
  primer: z
    .strictObject({
      lot: component.lot,
      record: catalogueRef('primer').describe('The primer: a catalogue product.').optional(),
    })
    .describe('The primer: the catalogue product and the lot.')
    .optional(),
  case: z
    .strictObject({
      manufacturer: component.manufacturer.optional(),
      lot: component.lot,
      firingCount: z.int().min(0).describe('Times the case was fired before this load.').optional(),
      record: ref('case')
        .describe(
          'The case: a catalogue product, whose stated water capacity is the default of `capacity`, or a case group of the user.',
        )
        .optional(),
    })
    .describe(
      'The case as described. Its measured water capacity is the `capacity` reference, which takes precedence over the stated capacity of `record`.',
    )
    .optional(),
  seating: z
    .object({
      by: z.enum(['overallLength', 'baseToOgive']).describe('The length the bullet is seated by.'),
      value: quantity('length', z.number().positive()).describe('That length.'),
    })
    .describe('The length the bullet is seated by. The other one is derived.')
    .optional(),
  note: text(10000).describe('Notes of the load, plain text.').optional(),
  analysis: loadAnalysis
    .describe('The typed solver values and the ladder the load is analyzed with.')
    .optional(),
  sessions: z
    .array(ref('session'))
    .max(50)
    .describe(
      "Chronograph sessions read on the Measurements tab. Each names its strings' load and what they vary.",
    )
    .optional(),
  snapshots: z
    .array(sessionSnapshot)
    .max(50)
    .describe('What the load was at each of its sessions, at most one per session of `sessions`.')
    .optional(),
  ladderRecords: z
    .array(ladderRecord)
    .max(100)
    .describe(
      'What was measured at the range per ladder step, at most one record per step (`kind` and `value`). A record stays when the ladder changes.',
    )
    .optional(),
  provenance: provenance
    .describe('Where the values come from, wherever the record has a source.')
    .optional(),
})

type LoadIssue = (path: PropertyKey[], message: string) => void
type LoadFields = z.infer<typeof loadShape>

const checkCatalogueFields = (l: LoadFields, issue: LoadIssue) => {
  if (l.id === undefined) issue(['id'], 'A catalogue load needs an id')
  if (l.name === undefined) issue(['name'], 'A catalogue load needs a name')
  for (const k of ['cartridge', 'bullet', 'powder', 'charge'] as const)
    if (l[k] === undefined) issue([k], `A catalogue load needs a ${k}`)
  if (l.ladderRecords !== undefined)
    issue(['ladderRecords'], 'A catalogue load carries no range records')
  checkCatalogOnly(
    [
      [['capacity'], l.capacity],
      [['case', 'record'], l.case?.record],
    ],
    issue,
  )
}

/** Each reference given (a path and the reference) names a catalog record. */
const checkCatalogOnly = (refs: [PropertyKey[], string | undefined][], issue: LoadIssue) => {
  for (const [path, target] of refs)
    if (target !== undefined && !target.startsWith('catalogue:'))
      issue(path, 'A catalogue load names catalogue records only')
}

const checkComponentMakers = (l: LoadFields, issue: LoadIssue) =>
  checkCatalogOnly(
    [
      [
        ['bullet', 'manufacturer'],
        typeof l.bullet === 'object' ? l.bullet.manufacturer : undefined,
      ],
      [
        ['powder', 'manufacturer'],
        typeof l.powder === 'object' ? l.powder.manufacturer : undefined,
      ],
      [['case', 'manufacturer'], l.case?.manufacturer],
    ],
    issue,
  )

const checkRecordReferences = (l: LoadFields, issue: LoadIssue) => {
  const catalogue = l.origin === 'catalogue'
  const measured = catalogue && l.provenance?.kind === 'measured'
  for (const k of ['cartridge', 'firearm', 'bullet', 'powder'] as const) {
    const target = l[k]
    if (typeof target !== 'string') {
      if (target !== undefined && !measured)
        issue([k], `Name a ${k} record: a description is for measured catalogue data only`)
    } else if (catalogue && !target.startsWith('catalogue:'))
      issue([k], `A catalogue load names catalogue records only`)
  }
  if (catalogue) checkComponentMakers(l, issue)
}

const loadParser = loadShape.superRefine((l, ctx) => {
  const issue: LoadIssue = (path, message) => ctx.addIssue({ code: 'custom', path, message })
  const catalogue = l.origin === 'catalogue'
  if (catalogue) checkCatalogueFields(l, issue)
  l.sessions?.forEach((target, i) => {
    if (catalogue && !target.startsWith('catalogue:'))
      issue(['sessions', i], 'A catalogue load names catalogue records only')
  })
  checkRecordReferences(l, issue)
  l.snapshots?.forEach((snapshot, i) => {
    if (!l.sessions?.includes(snapshot.session))
      issue(['snapshots', i, 'session'], 'Not a session of this load')
    else if (l.snapshots?.findIndex((x) => x.session === snapshot.session) !== i)
      issue(['snapshots', i, 'session'], 'A second snapshot of one session')
  })
  l.ladderRecords?.forEach((r, i) => {
    const first = l.ladderRecords?.findIndex(
      (x) => x.kind === r.kind && Math.abs(x.value - r.value) < ladderValueTolerance,
    )
    if (first !== i) issue(['ladderRecords', i, 'value'], 'A second record of one ladder step')
  })
})

/**
 * One cartridge recipe fired from one firearm, for every origin. The cartridge, firearm, bullet, powder
 * and case capacity are references; a catalogue load of publication data (provenance `measured`) may
 * describe its bullet and powder by maker and name where no record exists. A catalogue load carries its `id`
 * (the file name), `name`, cartridge, bullet, powder and charge; a user load keeps
 * what the workbench had and takes its name from its record. Charge and masses in g, lengths in mm,
 * the typed solver values in `analysis`.
 * Inferred type: {@link Load}.
 */
export const load: z.ZodObject<{
  id: z.ZodOptional<typeof recordId>
  origin: z.ZodEnum<z.core.util.ToEnum<'catalogue' | 'user' | 'shared'>>
  name: z.ZodOptional<z.ZodString>
  cartridge: z.ZodOptional<z.ZodString>
  firearm: z.ZodOptional<z.ZodString>
  bullet: z.ZodOptional<
    z.ZodUnion<
      readonly [
        z.ZodString,
        z.ZodObject<
          {
            manufacturer: z.ZodString
            lot: z.ZodOptional<z.ZodString>
            model: z.ZodString
            bulletMass: QuantitySchema
          },
          z.core.$strict
        >,
      ]
    >
  >
  powder: z.ZodOptional<
    z.ZodUnion<
      readonly [
        z.ZodString,
        z.ZodObject<
          { manufacturer: z.ZodString; lot: z.ZodOptional<z.ZodString>; name: z.ZodString },
          z.core.$strict
        >,
      ]
    >
  >
  powderLot: z.ZodOptional<z.ZodOptional<z.ZodString>>
  bulletLot: z.ZodOptional<z.ZodOptional<z.ZodString>>
  charge: z.ZodOptional<QuantitySchema>
  capacity: z.ZodOptional<z.ZodString>
  primer: z.ZodOptional<
    z.ZodObject<
      { lot: z.ZodOptional<z.ZodString>; record: z.ZodOptional<z.ZodString> },
      z.core.$strict
    >
  >
  case: z.ZodOptional<
    z.ZodObject<
      {
        manufacturer: z.ZodOptional<z.ZodString>
        lot: z.ZodOptional<z.ZodString>
        firingCount: z.ZodOptional<z.ZodInt>
        record: z.ZodOptional<z.ZodString>
      },
      z.core.$strict
    >
  >
  seating: z.ZodOptional<
    z.ZodObject<{
      by: z.ZodEnum<z.core.util.ToEnum<'overallLength' | 'baseToOgive'>>
      value: QuantitySchema
    }>
  >
  note: z.ZodOptional<z.ZodString>
  analysis: z.ZodOptional<typeof loadAnalysis>
  sessions: z.ZodOptional<z.ZodArray<z.ZodString>>
  snapshots: z.ZodOptional<z.ZodArray<typeof sessionSnapshot>>
  ladderRecords: z.ZodOptional<z.ZodArray<typeof ladderRecord>>
  provenance: z.ZodOptional<typeof provenance>
}> = loadParser satisfies Exact<typeof load, typeof loadParser>

/** A load of the catalogue (`records/loads`): {@link load} with `origin` `catalogue`. */
export const catalogueLoad: z.ZodType<CatalogueLoad> = load.refine(
  (l): l is CatalogueLoad => l.origin === 'catalogue',
  {
    message: 'A catalogue record has origin catalogue',
    path: ['origin'],
  },
)

/**
 * A load the app saves: {@link load} with its cartridge. A stored or shared load without one still
 * parses as {@link load}, so it opens and asks for the cartridge.
 */
export const savedLoad: z.ZodType<SavedLoad> = load.refine(
  (l): l is SavedLoad => l.cartridge !== undefined,
  {
    message: 'A load names its cartridge',
    path: ['cartridge'],
  },
)

/** The solver values a load overrides, in stored units. */
export interface AnalysisOverrides extends z.infer<typeof analysisOverrides> {}
/** What a load is analyzed with. */
export interface LoadAnalysis extends z.infer<typeof loadAnalysis> {}
/** A cartridge recipe in stored units: references to its records, charge, seating and analysis. */
export interface Load extends z.infer<typeof load> {}
/** What was measured and seen at the range for one ladder step. */
export interface LadderRecord extends z.infer<typeof ladderRecord> {}
/** What a load was at one of its chronograph sessions: lots, seating, round count, dismissed notes. */
export interface SessionSnapshot extends z.infer<typeof sessionSnapshot> {}
/** A load the app saves: the cartridge is present. */
export interface SavedLoad extends Load {
  cartridge: string
}
/** A load of the catalogue: the fields {@link load} requires of one are present. */
export interface CatalogueLoad extends Load {
  id: string
  name: string
  origin: 'catalogue'
  cartridge: string
  bullet: NonNullable<Load['bullet']>
  powder: NonNullable<Load['powder']>
  charge: NonNullable<Load['charge']>
}
