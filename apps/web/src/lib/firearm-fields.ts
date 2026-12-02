/** The firearm editor's fields and the problem message that names them. */
import type { I18n, MessageDescriptor } from '@lingui/core'
import type { Firearm } from '@rangefoundry/schema'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import { untranslated } from '../i18n/number.ts'
import type { Translator } from '../i18n/translate.ts'
import englishMessages from '../locales/en/lib/firearm-fields.json' with { type: 'json' }
import type { FieldSpec } from './field-spec.ts'
import { firearmIssues, schemaMessage } from './firearm.ts'
import { nth } from './nth.ts'

loadEnglish(englishMessages)

export const firearmFields = [
  {
    key: 'barrelLength',
    label: /*i18n*/ { id: 'firearmFields.barrelLength', message: 'Barrel length' },
    quantity: 'barrelLength',
    min: 0,
  },
  {
    key: 'twist',
    label: /*i18n*/ { id: 'firearmFields.twist', message: 'Twist, length per turn' },
    quantity: 'twist',
    min: 0,
  },
  {
    key: 'grooveDiameter',
    label: /*i18n*/ { id: 'firearmFields.grooveDiameter', message: 'Groove diameter, measured' },
    quantity: 'length',
    min: 0,
  },
  {
    key: 'boreDiameter',
    label: /*i18n*/ { id: 'firearmFields.boreDiameter', message: 'Bore diameter, measured' },
    quantity: 'length',
    min: 0,
  },
  {
    key: 'freebore',
    label: /*i18n*/ { id: 'firearmFields.freebore', message: 'Freebore' },
    quantity: 'length',
    min: 0,
  },
  {
    key: 'baseToOgiveAtLands',
    label: /*i18n*/ {
      id: 'firearmFields.baseToOgiveAtLands',
      message: 'Base to ogive at the lands',
    },
    help: /*i18n*/ {
      id: 'firearmFields.baseToOgiveAtLandsHelp',
      message: 'Measured cartridge length to the ogive with the bullet touching the lands.',
    },
    quantity: 'length',
    min: 0,
  },
  {
    key: 'overallLengthAtLands',
    label: /*i18n*/ {
      id: 'firearmFields.overallLengthAtLands',
      message: 'Overall length at the lands',
    },
    help: /*i18n*/ {
      id: 'firearmFields.overallLengthAtLandsHelp',
      message: 'Measured overall length with the bullet touching the lands.',
    },
    quantity: 'length',
    min: 0,
  },
  {
    key: 'firearmMass',
    label: /*i18n*/ { id: 'firearmFields.firearmMass', message: 'Mass' },
    quantity: 'firearmMass',
    min: 0,
    positive: true,
  },
  {
    key: 'roundCount',
    label: /*i18n*/ { id: 'firearmFields.roundCount', message: 'Round count' },
    quantity: 'ratio',
    min: 0,
    integer: true,
  },
  {
    key: 'noteAtRoundCount',
    label: /*i18n*/ { id: 'firearmFields.noteAtRoundCount', message: 'Note at round count' },
    help: /*i18n*/ {
      id: 'firearmFields.noteAtRoundCountHelp',
      message: 'A saved load shot from this firearm gets a note when a session passes this count.',
    },
    quantity: 'ratio',
    min: 0,
    positive: true,
    integer: true,
  },
] as const satisfies readonly FieldSpec[]

export const opticFields = [
  {
    key: 'clickValue',
    label: /*i18n*/ { id: 'firearmFields.clickValue', message: 'Click value' },
    quantity: 'correction',
    min: 0,
    positive: true,
  },
  {
    key: 'travel',
    label: /*i18n*/ { id: 'firearmFields.travel', message: 'Turret travel' },
    quantity: 'correction',
    min: 0,
    positive: true,
  },
  {
    key: 'minMagnification',
    label: /*i18n*/ { id: 'firearmFields.minMagnification', message: 'Magnification, lowest' },
    quantity: 'ratio',
    min: 0,
    positive: true,
  },
  {
    key: 'maxMagnification',
    label: /*i18n*/ { id: 'firearmFields.maxMagnification', message: 'Magnification, highest' },
    quantity: 'ratio',
    min: 0,
    positive: true,
  },
] as const satisfies readonly FieldSpec[]

export const mountFields = [
  {
    key: 'sightHeight',
    label: /*i18n*/ { id: 'firearmFields.sightHeight', message: 'Sight height above the bore' },
    quantity: 'length',
    required: true,
    min: 0,
  },
  {
    key: 'lateralOffset',
    label: /*i18n*/ { id: 'firearmFields.lateralOffset', message: 'Lateral offset' },
    help: /*i18n*/ {
      id: 'firearmFields.lateralOffsetHelp',
      message: 'Optic center to the right of the bore; negative to the left.',
    },
    quantity: 'length',
  },
  {
    key: 'cant',
    label: /*i18n*/ { id: 'firearmFields.cant', message: 'Cant' },
    help: /*i18n*/ { id: 'firearmFields.cantHelp', message: 'Clockwise as seen from behind.' },
    quantity: 'angle',
  },
  {
    key: 'zeroRange',
    label: /*i18n*/ { id: 'firearmFields.zeroRange', message: 'Zero range' },
    quantity: 'range',
    required: true,
    min: 0,
    positive: true,
  },
] as const satisfies readonly FieldSpec[]

/** The zero air and the drag factor of a mount, all optional. */
export const zeroFields = [
  {
    key: 'zeroTemperature',
    label: /*i18n*/ { id: 'firearmFields.zeroTemperature', message: 'Zero temperature' },
    quantity: 'temperature',
  },
  {
    key: 'zeroPressure',
    label: /*i18n*/ { id: 'firearmFields.zeroPressure', message: 'Zero pressure' },
    help: /*i18n*/ {
      id: 'firearmFields.zeroPressureHelp',
      message: 'Absolute station pressure, not reduced to sea level.',
    },
    quantity: 'airPressure',
    min: 0,
    positive: true,
  },
  {
    key: 'zeroHumidity',
    label: /*i18n*/ { id: 'firearmFields.zeroHumidity', message: 'Zero humidity' },
    quantity: 'percent',
    min: 0,
    max: 100,
  },
  {
    key: 'dragFactor',
    label: /*i18n*/ { id: 'firearmFields.dragFactor', message: 'Drag factor' },
    help: /*i18n*/ {
      id: 'firearmFields.dragFactorHelp',
      message: 'From truing: 100 % is the drag of the bullet as given.',
    },
    quantity: 'dragFactor',
    min: 0,
    positive: true,
  },
] as const satisfies readonly FieldSpec[]

/** A revolver's only: the simulation leaks gas through it once the bullet base has left the cylinder. */
export const cylinderGapField = {
  key: 'cylinderGap',
  label: /*i18n*/ { id: 'firearmFields.cylinderGap', message: 'Cylinder gap' },
  help: /*i18n*/ {
    id: 'firearmFields.cylinderGapHelp',
    message: 'Gap between the cylinder face and the barrel.',
  },
  quantity: 'length',
  min: 0,
} as const satisfies FieldSpec

const labels: Record<string, MessageDescriptor> = {
  ...Object.fromEntries(
    [...firearmFields, cylinderGapField, ...opticFields, ...mountFields, ...zeroFields].map((s) => [
      s.key,
      s.label,
    ]),
  ),
  barrelLengthFrom: /*i18n*/ {
    id: 'firearmFields.barrelLengthFrom',
    message: 'Barrel length measured from',
  },
  landsBullet: /*i18n*/ { id: 'firearmFields.landsBullet', message: 'Bullet of the lands contact' },
  dragFactorSource: /*i18n*/ {
    id: 'firearmFields.dragFactorSource',
    message: 'Drag factor source',
  },
  mounted: /*i18n*/ { id: 'firearmFields.mounted', message: 'Mounted on' },
  removed: /*i18n*/ { id: 'firearmFields.removed', message: 'Removed on' },
}

/** With the field label and where it is; undefined when valid; an empty `name` is refused. `i18n` is in the language of `t`. */
export function firearmProblem(
  name: string,
  f: Firearm,
  t: Translator['t'] = untranslated(),
  i18n: I18n = linguiOf('en'),
): string | undefined {
  if (!name) return t('Enter a name.')
  const [issue] = firearmIssues(f)
  if (!issue) return
  // a stored quantity is `{ value }`: the field is the key above it
  const field = String(issue.path.findLast((p) => typeof p === 'string' && p !== 'value'))
  const values = {
    field: labels[field] ? i18n._(labels[field]) : field,
    where: issueWhere(f, issue.path, t),
    reason: issueReason(issue, field, t),
  }
  return values.where ? t('{field} {where}: {reason}.', values) : t('{field}: {reason}.', values)
}

type FirearmIssue = ReturnType<typeof firearmIssues>[number]

/** Where in the record an issue is: the optic or configuration (and mount) it names, else nothing. */
function issueWhere(f: Firearm, path: FirearmIssue['path'], t: Translator['t']): string {
  const [list, i, , j] = path
  if (typeof i !== 'number') return ''
  if (list === 'optics') {
    const optic = nth(f.optics, i)
    return t('in optic {name}', { name: optic.name || optic.id })
  }
  if (list !== 'configurations') return ''
  const c = nth(f.configurations, i)
  const name = c.name || c.id
  return typeof j === 'number'
    ? t('in configuration {name}, mount {n}', { name, n: j + 1 })
    : t('in configuration {name}', { name })
}

function issueReason(issue: FirearmIssue, field: string, t: Translator['t']): string {
  if (issue.code === 'custom') {
    const said = schemaMessage(issue.message, t)
    // English reads the refusal after a colon in lower case; a translation keeps its own case
    return said === issue.message ? said.charAt(0).toLowerCase() + said.slice(1) : said
  }
  if (issue.code === 'too_small' && field === 'zeroTemperature')
    return t('must be above absolute zero')
  if (issue.code === 'too_small' && issue.origin === 'number')
    return issue.inclusive
      ? t('must be at least {min}', { min: Number(issue.minimum) })
      : t('must be greater than {min}', { min: Number(issue.minimum) })
  if (issue.code === 'too_big' && field === 'zeroHumidity') return t('must be from 0 to 100 %')
  if (issue.code === 'invalid_type')
    return issue.expected === 'int' ? t('must be a whole number') : t('enter a number')
  return t('not valid')
}
