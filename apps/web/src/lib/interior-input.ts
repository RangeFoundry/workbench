import type { I18n } from '@lingui/core'
import { burnFormKeys, type InteriorLoad, interiorLoad, ValueError } from '@rangefoundry/ballistics'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import { msg, type Translator } from '../i18n/translate.ts'
import englishMessages from '../locales/en/lib/interior-input.json' with { type: 'json' }
import type { FieldSpec } from './field-spec.ts'
import { interiorQuantities } from './interior-quantities.ts'

loadEnglish(englishMessages)

/** The powder temperatures a load takes, K (-40 to 70 °C): the field and a temperature ladder refuse others. */
export const propellantTemperatureRange = { siMin: 233.15, siMax: 343.15 }

/** `apps/docs/docs/models/interior-m3.md`; load-defining fields start empty so no value reads as a load. */
export const interiorFields = [
  {
    key: 'volume',
    label: /*i18n*/ { id: 'interiorInput.volume', message: 'Usable case volume' },
    help: /*i18n*/ {
      id: 'interiorInput.volumeHelp',
      message:
        'Case capacity less the bullet inside the case. Measure the water capacity of your own brass: a smaller case raises the pressure.',
    },
    quantity: interiorQuantities.volume,
    required: true,
    min: 0,
  },
  {
    key: 'boreDiameter',
    label: /*i18n*/ { id: 'interiorInput.boreDiameter', message: 'Bore diameter' },
    help: /*i18n*/ {
      id: 'interiorInput.boreDiameterHelp',
      message:
        'Diameter of the bore across the lands, in the length unit shown. An empty bore area falls back on it as the Bore area help says.',
    },
    quantity: interiorQuantities.boreDiameter,
    required: true,
    min: 0,
  },
  {
    key: 'boreArea',
    label: /*i18n*/ { id: 'interiorInput.boreArea', message: 'Bore area' },
    help: /*i18n*/ {
      id: 'interiorInput.boreAreaHelp',
      message:
        "Optional. Empty: the cartridge record's bore area Q while the bore diameter is the record's, else the circle of the mean of the bore and groove diameters, else of the bore diameter.",
    },
    quantity: interiorQuantities.boreArea,
    min: 0,
  },
  {
    key: 'travel',
    label: /*i18n*/ { id: 'interiorInput.travel', message: 'Bullet travel' },
    help: /*i18n*/ {
      id: 'interiorInput.travelHelp',
      message: 'From the seated bullet base to the muzzle.',
    },
    quantity: interiorQuantities.travel,
    required: true,
    min: 0,
  },
  {
    key: 'twist',
    label: /*i18n*/ { id: 'interiorInput.twist', message: 'Twist' },
    help: /*i18n*/ {
      id: 'interiorInput.twistHelp',
      message: 'Length per turn; 0 without rifling.',
    },
    quantity: interiorQuantities.twist,
    required: true,
    min: 0,
  },
  {
    key: 'bulletMass',
    label: /*i18n*/ { id: 'interiorInput.bulletMass', message: 'Bullet mass' },
    help: /*i18n*/ {
      id: 'interiorInput.bulletMassHelp',
      message: 'Mass of one bullet, in the mass unit shown.',
    },
    quantity: interiorQuantities.bulletMass,
    required: true,
    min: 0,
  },
  {
    key: 'charge',
    label: /*i18n*/ { id: 'interiorInput.charge', message: 'Charge mass' },
    help: /*i18n*/ {
      id: 'interiorInput.chargeHelp',
      message: 'Powder mass of one round, in the mass unit shown.',
    },
    quantity: interiorQuantities.charge,
    required: true,
    min: 0,
  },
  {
    key: 'propellantEnergy',
    label: /*i18n*/ { id: 'interiorInput.propellantEnergy', message: 'Propellant energy' },
    help: /*i18n*/ { id: 'interiorInput.propellantEnergyHelp', message: 'At constant volume.' },
    quantity: interiorQuantities.propellantEnergy,
    required: true,
    min: 0,
  },
  {
    key: 'gamma',
    label: /*i18n*/ { id: 'interiorInput.gamma', message: 'Ratio of specific heats' },
    help: /*i18n*/ {
      id: 'interiorInput.gammaHelp',
      message:
        'Ratio of the specific heats of the powder gas, without a unit. The force constant is (ratio − 1) times the propellant energy.',
    },
    quantity: interiorQuantities.gamma,
    required: true,
    min: 1,
  },
  {
    key: 'density',
    label: /*i18n*/ { id: 'interiorInput.density', message: 'Solid density' },
    help: /*i18n*/ { id: 'interiorInput.densityHelp', message: 'Of the propellant grains.' },
    quantity: interiorQuantities.density,
    required: true,
    min: 0,
  },
  {
    key: 'covolume',
    label: /*i18n*/ { id: 'interiorInput.covolume', message: 'Covolume' },
    help: /*i18n*/ {
      id: 'interiorInput.covolumeHelp',
      message:
        'Volume per mass of the powder gas that its molecules take up (Noble-Abel gas), in cm³/g.',
    },
    quantity: interiorQuantities.covolume,
    required: true,
    min: 0,
  },
  {
    key: 'vivacity',
    label: /*i18n*/ { id: 'interiorInput.vivacity', message: 'Vivacity' },
    help: /*i18n*/ {
      id: 'interiorInput.vivacityHelp',
      message:
        'Rate constant of the vivacity burn law, in 1/s: the larger it is, the faster the powder burns at the reference pressure.',
    },
    quantity: interiorQuantities.vivacity,
    required: true,
    min: 0,
  },
  {
    key: 'exponent',
    label: /*i18n*/ { id: 'interiorInput.exponent', message: 'Pressure exponent' },
    help: /*i18n*/ {
      id: 'interiorInput.exponentHelp',
      message:
        'Exponent of the pressure in the burn law, without a unit: at 1 the burn rate is proportional to the pressure.',
    },
    quantity: interiorQuantities.exponent,
    required: true,
    min: 0,
  },
  {
    key: 'referencePressure',
    label: /*i18n*/ { id: 'interiorInput.referencePressure', message: 'Reference pressure' },
    help: /*i18n*/ {
      id: 'interiorInput.referencePressureHelp',
      message: 'Pressure the vivacity burn law refers to, in the pressure unit shown.',
    },
    quantity: interiorQuantities.referencePressure,
    required: true,
    min: 0,
  },
  {
    key: 'propellantTemperature',
    label: /*i18n*/ { id: 'interiorInput.propellantTemperature', message: 'Powder temperature' },
    help: /*i18n*/ {
      id: 'interiorInput.propellantTemperatureHelp',
      message:
        'Temperature of the powder when fired, in the temperature unit shown. It changes the burn rate only for a powder with a temperature sensitivity in its record.',
    },
    quantity: interiorQuantities.propellantTemperature,
    required: true,
    ...propellantTemperatureRange,
  },
  {
    key: 'ignitionPressure',
    label: /*i18n*/ { id: 'interiorInput.ignitionPressure', message: 'Ignition pressure' },
    help: /*i18n*/ {
      id: 'interiorInput.ignitionPressureHelp',
      message:
        'Pressure of the gas present when the run starts, the primer gas taken as powder gas, in the pressure unit shown.',
    },
    quantity: interiorQuantities.ignitionPressure,
    required: true,
    min: 0,
  },
  {
    key: 'startPressure',
    label: /*i18n*/ { id: 'interiorInput.startPressure', message: 'Start pressure' },
    help: /*i18n*/ {
      id: 'interiorInput.startPressureHelp',
      message:
        'Mean pressure below which the bullet does not move, in the pressure unit shown; the bore resistance can hold it longer. Approximate defaults of the model by bullet construction, fitted, not measured: barrel of 0.3 m and longer, lead 30 MPa, jacketed 29 MPa, monolithic 35 MPa, else an assumed 30 MPa; shorter barrel, lead 24 MPa, jacketed 31 MPa, plated 31 MPa, monolithic 50 MPa (1 MPa = 10 bar = 145 psi).',
    },
    quantity: interiorQuantities.startPressure,
    required: true,
    min: 0,
  },
  {
    key: 'sebert',
    label: /*i18n*/ { id: 'interiorInput.sebert', message: 'Sébert factor' },
    help: /*i18n*/ {
      id: 'interiorInput.sebertHelp',
      message:
        'Optional. Share of the charge mass moved with the bullet, usually 0.25 to 0.5. Empty: the Lagrange gradient.',
    },
    quantity: interiorQuantities.sebert,
    min: 0,
    max: 1,
  },
  {
    key: 'formA',
    label: /*i18n*/ { id: 'interiorInput.formA', message: 'Factor a' },
    help: /*i18n*/ {
      id: 'interiorInput.formAHelp',
      message: 'Two-stage form; a, m, q and z1 all empty: constant form.',
    },
    quantity: interiorQuantities.formA,
  },
  {
    key: 'formM',
    label: /*i18n*/ { id: 'interiorInput.formM', message: 'First exponent m' },
    help: /*i18n*/ {
      id: 'interiorInput.formMHelp',
      message:
        'Exponent of the first stage of the two-stage form, (1 + a z) to the power m, without a unit.',
    },
    quantity: interiorQuantities.formM,
  },
  {
    key: 'formQ',
    label: /*i18n*/ { id: 'interiorInput.formQ', message: 'Second exponent q' },
    help: /*i18n*/ {
      id: 'interiorInput.formQHelp',
      message:
        'Exponent of the second stage of the two-stage form, after z1, without a unit; below 1 when z1 is below 1.',
    },
    quantity: interiorQuantities.formQ,
    min: 0,
  },
  {
    key: 'formZ1',
    label: /*i18n*/ { id: 'interiorInput.formZ1', message: 'Second stage from z1' },
    help: /*i18n*/ {
      id: 'interiorInput.formZ1Help',
      message:
        'Burnt fraction at which the second stage of the two-stage form starts, above 0 and at most 1, without a unit.',
    },
    quantity: interiorQuantities.formZ1,
    min: 0,
    max: 1,
  },
  {
    key: 'leakArea',
    label: /*i18n*/ { id: 'interiorInput.leakArea', message: 'Leak area' },
    help: /*i18n*/ {
      id: 'interiorInput.leakAreaHelp',
      message:
        'Optional. Constant area through which gas leaks past the bullet. Empty: no leakage, but for the cylinder gap of a revolver that the firearm states.',
    },
    quantity: interiorQuantities.leakArea,
    min: 0,
  },
  {
    key: 'throatWear',
    label: /*i18n*/ { id: 'interiorInput.throatWear', message: 'Throat wear' },
    help: /*i18n*/ {
      id: 'interiorInput.throatWearHelp',
      message:
        'Optional. Extra length behind the bullet; times the bore area it adds to the volume. Empty: none.',
    },
    quantity: interiorQuantities.throatWear,
    min: 0,
  },
  {
    key: 'boreFriction',
    label: /*i18n*/ { id: 'interiorInput.boreFriction', message: 'Bore friction' },
    help: /*i18n*/ {
      id: 'interiorInput.boreFrictionHelp',
      message:
        "Optional. Friction pressure along the bore. Empty: the powder record's value, else none.",
    },
    quantity: interiorQuantities.boreFriction,
    min: 0,
  },
  {
    key: 'engravingPressure',
    label: /*i18n*/ { id: 'interiorInput.engravingPressure', message: 'Engraving pressure' },
    help: /*i18n*/ {
      id: 'interiorInput.engravingPressureHelp',
      message:
        "Optional. Pressure at the start of the engraving ramp, which falls linearly to 0 over the engraving length. Empty: the powder record's ramp, else none.",
    },
    quantity: interiorQuantities.engravingPressure,
    min: 0,
  },
  {
    key: 'engravingLength',
    label: /*i18n*/ { id: 'interiorInput.engravingLength', message: 'Engraving length' },
    help: /*i18n*/ {
      id: 'interiorInput.engravingLengthHelp',
      message:
        "Optional. Travel over which the engraving ramp falls to 0. Empty: the powder record's ramp, else none.",
    },
    quantity: interiorQuantities.engravingLength,
    min: 0,
    positive: true,
  },
] as const satisfies readonly FieldSpec[]

/** Not interior inputs: the diameter is only the default bore, the length only feeds a fitted powder's resistance. */
export const bulletFields = [
  {
    key: 'bulletDiameter',
    label: /*i18n*/ { id: 'interiorInput.bulletDiameter', message: 'Diameter' },
    help: /*i18n*/ {
      id: 'interiorInput.bulletDiameterHelp',
      message:
        'Used by the trajectory, stability and groups. The interior run uses the bore diameter of the Cartridge card.',
    },
    quantity: 'length',
    min: 0,
    positive: true,
  },
  {
    key: 'bulletLength',
    label: /*i18n*/ { id: 'interiorInput.bulletLength', message: 'Length' },
    help: /*i18n*/ {
      id: 'interiorInput.bulletLengthHelp',
      message:
        "Used by the stability estimate, the bore resistance of a fitted powder and, for a record without a length, the seating. Empty: the record's length.",
    },
    quantity: 'length',
    min: 0,
    positive: true,
  },
  {
    key: 'bulletBcG7',
    label: /*i18n*/ { id: 'interiorInput.bulletBcG7', message: 'BC G7' },
    help: /*i18n*/ {
      id: 'interiorInput.bulletBcG7Help',
      message: 'A typed value replaces every velocity band of the record. Empty: the record.',
    },
    quantity: 'ballisticCoefficient',
    min: 0,
    positive: true,
  },
  {
    key: 'bulletBcG1',
    label: /*i18n*/ { id: 'interiorInput.bulletBcG1', message: 'BC G1' },
    help: /*i18n*/ {
      id: 'interiorInput.bulletBcG1Help',
      message: 'A typed value replaces every velocity band of the record. Empty: the record.',
    },
    quantity: 'ballisticCoefficient',
    min: 0,
    positive: true,
  },
  {
    key: 'bulletBaseLength',
    label: /*i18n*/ { id: 'interiorInput.bulletBaseLength', message: 'Boat-tail length' },
    quantity: 'length',
    min: 0,
    positive: true,
  },
  {
    key: 'bulletBaseDiameter',
    label: /*i18n*/ { id: 'interiorInput.bulletBaseDiameter', message: 'Base diameter' },
    help: /*i18n*/ {
      id: 'interiorInput.bulletBaseDiameterHelp',
      message: 'Diameter of the base face at the end of the boat tail.',
    },
    quantity: 'length',
    min: 0,
    positive: true,
  },
  {
    key: 'bulletCavityDiameter',
    label: /*i18n*/ { id: 'interiorInput.bulletCavityDiameter', message: 'Cavity diameter' },
    help: /*i18n*/ {
      id: 'interiorInput.bulletCavityDiameterHelp',
      message:
        'Opening of the hollow base. Its depth follows from it unless Cavity depth is given.',
    },
    quantity: 'length',
    min: 0,
    positive: true,
  },
  {
    key: 'bulletCavityDepth',
    label: /*i18n*/ { id: 'interiorInput.bulletCavityDepth', message: 'Cavity depth' },
    help: /*i18n*/ {
      id: 'interiorInput.bulletCavityDepthHelp',
      message:
        'Measured depth of the hollow base. Empty: its radius, an assumption the pressure range covers up to 20 % of the volume.',
    },
    quantity: 'length',
    min: 0,
    positive: true,
  },
] as const satisfies readonly FieldSpec[]

/** The one message of a chosen bullet without a length: on its Length field, and the status of every run it refuses. */
export const lengthNeededMessage = msg(
  'Enter the measured bullet length: the record has none. It sets the seating depth, the usable case volume and the bullet travel.',
)

/** The field a run points at while the chosen bullet has no length, typed or in its record: the seating, the volume, the travel and the bore resistance all read it. */
export const lengthNeededKey = (bullet: object | undefined, lengthMm: number | undefined) =>
  bullet !== undefined && lengthMm === undefined ? ('bulletLength' as const) : undefined

/** The one message of a cartridge record without a case capacity: on the Cartridge card's capacity entry, and the status of every run it refuses. */
export const capacityNeededMessage = msg('Enter the case capacity: the cartridge record has none.')

/** The one message of a run on a cartridge design with a powder whose bore-resistance law reads the CIP record's bullet diameter G1 and groove diameter. */
export const cipRecordNeededMessage = msg(
  'The bore resistance of this powder needs the CIP cartridge record, and a cartridge design has none: choose the CIP cartridge.',
)

/** The entry a run points at for what the cartridge lacks: the capacity entry while a cartridge record gives no capacity and no volume is typed, the cartridge choice while a design meets a powder with a bore-resistance law, whose run without the record would err low. */
export function cartridgeNeededKey(a: {
  chosen: 'record' | 'design' | undefined
  /** The record is read and gives no case capacity, measured or recorded. */
  noCapacity: boolean
  /** The typed usable case volume, m³. */
  volume: number | undefined
  /** The chosen powder carries a bore-resistance law. */
  resistanceLaw: boolean
}) {
  if (a.chosen === 'design' && a.resistanceLaw) return 'cartridge' as const
  if (a.chosen === 'record' && a.noCapacity && a.volume === undefined)
    return 'measuredWaterCapacity' as const
  return
}

/** Not interior inputs: Pmax is the compared limit, L3 the seating's, the bulk density the load ratio's. */
export const specFields = [
  {
    key: 'pmax',
    label: /*i18n*/ { id: 'interiorInput.pmax', message: 'Pmax' },
    help: /*i18n*/ {
      id: 'interiorInput.pmaxHelp',
      message: 'A typed value is your limit, not a CIP value. Empty: the CIP sheet.',
    },
    quantity: 'pressure',
    min: 0,
    positive: true,
  },
  {
    key: 'caseLength',
    label: /*i18n*/ { id: 'interiorInput.caseLength', message: 'Case length L3' },
    help: /*i18n*/ {
      id: 'interiorInput.caseLengthHelp',
      message: 'Used by the seating and the cartridge figure. Empty: the CIP sheet.',
    },
    quantity: 'length',
    min: 0,
    positive: true,
  },
  {
    key: 'bulkDensity',
    label: /*i18n*/ { id: 'interiorInput.bulkDensity', message: 'Bulk density' },
    help: /*i18n*/ {
      id: 'interiorInput.bulkDensityHelp',
      message: 'Used by the load ratio and the case fill. Empty: the powder record.',
    },
    quantity: 'density',
    min: 0,
    positive: true,
  },
] as const satisfies readonly FieldSpec[]

/** A partly filled burn form's error on the empty field `key`; undefined otherwise. */
export function burnFormError(
  values: Record<string, number | undefined>,
  key: string,
  t: Translator['t'],
) {
  if (!(key in burnFormKeys) || values[key] !== undefined) return
  return Object.keys(burnFormKeys).some((k) => values[k] !== undefined)
    ? t('Needed with the other burn form values, or leave all four empty.')
    : undefined
}

export type InteriorKey = (typeof interiorFields)[number]['key']

export type InteriorBody = {
  model: 'm3'
  load: InteriorLoad
  cartridge?: string | undefined
  /** The tolerance of the chamber volume of the range, relative: the interval of an approximate volume. */
  tolerances?: { volumeFraction: number } | undefined
  /** A pressure limit the user typed, Pa: the one limit instead of the cartridge's CIP Pmax. */
  pressureLimit?: number | undefined
}

/** A refused value names its field by label, since the refusal words load apart from the page and hold no field table. */
function labelledLoad(
  values: Record<string, number | undefined>,
  grooveDiameter: number | undefined,
  i18n: I18n,
): InteriorLoad {
  try {
    return interiorLoad(values, grooveDiameter)
  } catch (err) {
    if (!(err instanceof ValueError)) throw err
    const code = err.issue?.code
    if (code !== 'valueMissing' && code !== 'valueNegative') throw err
    const spec = interiorFields.find((s) => s.key === err.field)
    const label = spec ? i18n._(spec.label) : err.field
    throw new ValueError(err.field, { code, params: { field: label } })
  }
}

/** SI field values; the mapping is ballistics' `interiorLoad`, shared with `POST /interior/load-file`; `grooveDiameter` (m) backs an empty bore area; a refused field is named in the language of `i18n`. */
export function interiorBody(
  values: Record<string, number | undefined>,
  cartridge?: string | undefined,
  grooveDiameter?: number | undefined,
  pressureLimit?: number | undefined,
  i18n: I18n = linguiOf('en'),
): InteriorBody {
  return {
    model: 'm3',
    load: labelledLoad(values, grooveDiameter, i18n),
    ...(cartridge && { cartridge }),
    ...(pressureLimit !== undefined && { pressureLimit }),
  }
}
