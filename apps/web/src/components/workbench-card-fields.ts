import { loadEnglish } from '../i18n/lingui.ts'
import type { FieldSpec } from '../lib/field-spec.ts'
import { bulletFields, interiorFields } from '../lib/interior-input.ts'
import type { InputPanel } from '../lib/workbench.ts'
import englishMessages from '../locales/en/components/workbench-card-fields.json' with { type: 'json' }

loadEnglish(englishMessages)

/** Interior fields of each panel that always show, in reading order. */
export const panelFields: Record<InputPanel, readonly string[]> = {
  cartridge: ['volume'],
  bullet: ['bulletMass'],
  powder: ['propellantTemperature'],
  firearm: ['twist'],
}
/** The Gun card's values few loads change, under its More. */
export const firearmMoreFields = ['travel', 'throatWear'] as const
/** The Cartridge card's bore values, under its More. */
export const cartridgeMoreFields = ['boreDiameter', 'boreArea'] as const
/** The Powder card's model parameters, under its More. */
export const modelFields = [
  'propellantEnergy',
  'gamma',
  'density',
  'covolume',
  'vivacity',
  'exponent',
  'referencePressure',
  'ignitionPressure',
  'startPressure',
  'sebert',
  'formA',
  'formM',
  'formQ',
  'formZ1',
] as const
/** The model parameters by group, as the Powder card's More heads them. */
export const gasFields = ['propellantEnergy', 'gamma', 'density', 'covolume', 'sebert']
export const burnRateFields = ['vivacity', 'exponent', 'referencePressure', 'ignitionPressure']
export const burnFormFields = ['formA', 'formM', 'formQ', 'formZ1']
/** The Powder card's optional leak and bore resistance fields, under its More. */
export const powderMoreFields = ['leakArea', 'boreFriction', 'engravingPressure', 'engravingLength'] as const
/** Model parameters a run needs (the burn form and the Sébert factor are optional). */
export const requiredModelKeys: readonly string[] = modelFields.filter((k) =>
  interiorFields.some((f) => f.key === k && 'required' in f && f.required),
)
/** The two-stage burn form fields, checked together. */
export const burnFormKeys = ['formA', 'formM', 'formQ', 'formZ1']

/** The Gun card's gun weight: not an interior input, it only feeds the free recoil readout. */
export const firearmMassSpec = {
  key: 'firearmMass',
  label: /*i18n*/ { id: 'workbenchInputs.firearmMass', message: 'Gun weight' },
  help: /*i18n*/ {
    id: 'workbenchInputs.firearmMassHelp',
    message: 'With scope and attachments; used only for free recoil.',
  },
  quantity: 'firearmMass',
  positive: true,
  min: 0,
} as const satisfies FieldSpec

/** The values of each card a record gives and the user may change. */
export const cardKeys: Record<InputPanel, readonly string[]> = {
  cartridge: [...panelFields.cartridge, ...cartridgeMoreFields, 'pmax', 'caseLength'],
  bullet: ['bulletMass', ...bulletFields.map((s) => s.key)],
  powder: [...modelFields, ...powderMoreFields, 'bulkDensity'],
  firearm: ['twist', 'firearmMass'],
}
