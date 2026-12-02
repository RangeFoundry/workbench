import type { I18n, MessageDescriptor } from '@lingui/core'
import {
  type Air,
  type DragModel,
  densityAltitude,
  dragCorrection,
  icao,
  type Projectile,
  type Trajectory,
  type TrajectoryInput,
  type TrajectoryPoint,
  trajectory,
} from '@rangefoundry/ballistics'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/trajectory-input.json' with { type: 'json' }
import type { FieldSpec } from './field-spec.ts'
import { nth } from './nth.ts'
import { metersPerSecondPerMph } from './units.ts'

loadEnglish(englishMessages)

/** Points of the chart, evenly spaced from 0 to the largest range. */
const chartPoints = 101

/** Most rows one computation returns: the API cap of `POST /exterior/trajectory`. */
const maxTableRows = 500

export const shotFields = [
  {
    key: 'muzzleVelocity',
    label: /*i18n*/ { id: 'trajectoryInput.muzzleVelocity', message: 'Muzzle velocity' },
    quantity: 'velocity',
    required: true,
    min: 0,
  },
  {
    key: 'sightHeight',
    label: /*i18n*/ { id: 'trajectoryInput.sightHeight', message: 'Sight height above the bore' },
    quantity: 'length',
    required: true,
    min: 0,
  },
  {
    key: 'twist',
    label: /*i18n*/ { id: 'trajectoryInput.twist', message: 'Twist, length per turn (optional)' },
    help: /*i18n*/ {
      id: 'trajectoryInput.twistHelp',
      message: 'Needed for spin drift, aerodynamic jump and stability.',
    },
    quantity: 'twist',
    min: 0,
  },
  {
    key: 'zeroRange',
    label: /*i18n*/ { id: 'trajectoryInput.zeroRange', message: 'Zero range' },
    quantity: 'range',
    required: true,
    min: 0,
    initial: 100,
  },
  {
    key: 'zeroTemperature',
    label: /*i18n*/ { id: 'trajectoryInput.zeroTemperature', message: 'Zero temperature' },
    help: /*i18n*/ {
      id: 'trajectoryInput.zeroTemperatureHelp',
      message:
        'Optional; empty takes the shot value. The zero always uses the altitude of the shot.',
    },
    quantity: 'temperature',
  },
  {
    key: 'zeroPressure',
    label: /*i18n*/ { id: 'trajectoryInput.zeroPressure', message: 'Zero pressure' },
    help: /*i18n*/ {
      id: 'trajectoryInput.zeroPressureHelp',
      message:
        'Optional. Absolute station pressure of the zero, not reduced to sea level; empty takes the shot value.',
    },
    quantity: 'airPressure',
    min: 0,
  },
  {
    key: 'zeroHumidity',
    label: /*i18n*/ { id: 'trajectoryInput.zeroHumidity', message: 'Zero humidity' },
    help: /*i18n*/ {
      id: 'trajectoryInput.zeroHumidityHelp',
      message: 'Optional. Empty takes the shot value.',
    },
    quantity: 'percent',
    min: 0,
    max: 100,
  },
  {
    key: 'dragFactor',
    label: /*i18n*/ { id: 'trajectoryInput.dragFactor', message: 'Drag factor' },
    help: /*i18n*/ {
      id: 'trajectoryInput.dragFactorHelp',
      message: 'Optional. Multiplies the bullet drag: 103 % is 3 % more drag.',
    },
    quantity: 'dragFactor',
    min: 0,
    positive: true,
  },
  {
    key: 'temperature',
    label: /*i18n*/ { id: 'trajectoryInput.temperature', message: 'Temperature' },
    quantity: 'temperature',
    required: true,
    initial: icao.temperature,
  },
  {
    key: 'pressure',
    label: /*i18n*/ { id: 'trajectoryInput.pressure', message: 'Station pressure' },
    help: /*i18n*/ {
      id: 'trajectoryInput.pressureHelp',
      message: 'Absolute, not reduced to sea level.',
    },
    quantity: 'airPressure',
    required: true,
    min: 0,
    initial: icao.pressure,
  },
  {
    key: 'altitude',
    label: /*i18n*/ { id: 'trajectoryInput.altitude', message: 'Altitude' },
    quantity: 'altitude',
    required: true,
    initial: 0,
  },
  {
    key: 'humidity',
    label: /*i18n*/ { id: 'trajectoryInput.humidity', message: 'Relative humidity' },
    quantity: 'percent',
    required: true,
    min: 0,
    max: 100,
    initial: 0,
  },
  {
    key: 'windSpeed',
    label: /*i18n*/ { id: 'trajectoryInput.windSpeed', message: 'Wind speed' },
    quantity: 'windSpeed',
    required: true,
    min: 0,
    initial: 0,
  },
  {
    key: 'windFrom',
    label: /*i18n*/ { id: 'trajectoryInput.windFrom', message: 'Wind from' },
    help: /*i18n*/ {
      id: 'trajectoryInput.windFromHelp',
      message: 'Clockwise from the line of fire: 0 head wind, 90 from the right.',
    },
    quantity: 'angle',
    required: true,
    min: 0,
    max: 360,
    initial: Math.PI / 2,
  },
  {
    key: 'maxRange',
    label: /*i18n*/ { id: 'trajectoryInput.maxRange', message: 'Largest range' },
    quantity: 'range',
    required: true,
    min: 0,
    initial: 1000,
  },
  {
    key: 'rangeStep',
    label: /*i18n*/ { id: 'trajectoryInput.rangeStep', message: 'Range step' },
    quantity: 'range',
    required: true,
    min: 1,
    initial: 100,
  },
] as const satisfies readonly FieldSpec[]

export const manualBulletFields = [
  {
    key: 'mass',
    label: /*i18n*/ { id: 'trajectoryInput.mass', message: 'Bullet mass' },
    quantity: 'mass',
    required: true,
    min: 0,
  },
  {
    key: 'diameter',
    label: /*i18n*/ { id: 'trajectoryInput.diameter', message: 'Bullet diameter' },
    quantity: 'length',
    required: true,
    min: 0,
  },
  {
    key: 'length',
    label: /*i18n*/ { id: 'trajectoryInput.length', message: 'Bullet length (optional)' },
    quantity: 'length',
    min: 0,
  },
  {
    key: 'ballisticCoefficient',
    label: /*i18n*/ {
      id: 'trajectoryInput.ballisticCoefficient',
      message: 'Ballistic coefficient',
    },
    quantity: 'ballisticCoefficient',
    required: true,
    min: 0,
  },
] as const satisfies readonly FieldSpec[]

/** The optional fields of the zero air and the drag factor. */
export const zeroKeys = ['zeroTemperature', 'zeroPressure', 'zeroHumidity', 'dragFactor'] as const

type Values = Record<string, number | undefined>

/** An input the computation refuses; `text` writes it in the language of the `i18n` that shows it, the message in English. */
export class TrajectoryInputError extends RangeError {
  constructor(readonly text: (i18n: I18n) => string) {
    super(text(linguiOf('en')))
  }
}

const tooManyRows = (i18n: I18n) =>
  i18n._({
    id: 'trajectoryInput.tooManyRows',
    message: 'More than {max} rows; choose a larger step.',
    values: { max: maxTableRows },
  })

/** The SI value of a required field, or a `TrajectoryInputError` naming it. */
function requireValue(
  values: Values,
  specs: readonly { key: string; label: MessageDescriptor }[],
  key: string,
): number {
  const x = values[key]
  if (x === undefined || !Number.isFinite(x)) {
    const spec = specs.find((s) => s.key === key)
    throw new TrajectoryInputError((i18n) =>
      i18n._({
        id: 'trajectoryInput.enterNumber',
        message: 'Enter a number for {label}.',
        values: { label: spec ? i18n._(spec.label) : key },
      }),
    )
  }
  return x
}

/** Ranges 0, step, 2 step ... up to max, plus max when it is not a multiple (SI, m). */
export function rangeSteps(max: number, step: number): number[] {
  if (!(max > 0) || !(step > 0))
    throw new TrajectoryInputError((i18n) =>
      i18n._({
        id: 'trajectoryInput.stepsAboveZero',
        message: 'The largest range and the step must be above 0.',
      }),
    )
  const n = Math.floor(max / step + 1e-9)
  if (n + 1 > maxTableRows) throw new TrajectoryInputError(tooManyRows)
  const list = Array.from({ length: n + 1 }, (_, k) => k * step)
  if (Math.abs(nth(list, n) - max) <= 1e-9 * max) list[n] = max
  else list.push(max)
  if (list.length > maxTableRows) throw new TrajectoryInputError(tooManyRows)
  return list
}

/** The zero air of the fields set, each other component the shot's; none when no field is set. */
function zeroAir(values: Values, air: Air): Air | undefined {
  const { zeroTemperature: temperature, zeroPressure: pressure, zeroHumidity: humidity } = values
  if (temperature === undefined && pressure === undefined && humidity === undefined) return
  return {
    ...air,
    ...(temperature !== undefined && { temperature }),
    ...(pressure !== undefined && { pressure }),
    ...(humidity !== undefined && { humidity }),
  }
}

/** The zero has no wind and the shot's air unless a zero air field is set; the drag factor applies in the zero too. */
export function shotFromValues(
  values: Values,
  projectile: Projectile,
  twistHand: 'right' | 'left',
): TrajectoryInput {
  const v = (key: string) => requireValue(values, shotFields, key)
  const twist = values.twist
  const windSpeed = v('windSpeed')
  const air = {
    temperature: v('temperature'),
    pressure: v('pressure'),
    altitude: v('altitude'),
    humidity: v('humidity'),
  }
  const factor = values.dragFactor
  const zeroAt = zeroAir(values, air)
  return {
    projectile:
      factor === undefined
        ? projectile
        : { ...projectile, drag: dragCorrection(projectile)([factor]) },
    muzzleVelocity: v('muzzleVelocity'),
    firearm: { sightHeight: v('sightHeight'), ...(twist !== undefined && { twist }), twistHand },
    air,
    ...(windSpeed > 0 && {
      wind: [{ endDistance: v('maxRange'), speed: windSpeed, fromDirection: v('windFrom') }],
    }),
    zero: { range: v('zeroRange'), ...(zeroAt && { air: zeroAt }) },
  }
}

/** The `Projectile` of ballistics from the manual bullet fields (SI). */
export function manualProjectile(values: Values, model: DragModel): Projectile {
  const v = (key: string) => requireValue(values, manualBulletFields, key)
  const length = values.length
  return {
    mass: v('mass'),
    diameter: v('diameter'),
    ...(length !== undefined && { length }),
    drag: {
      kind: 'bc',
      model,
      bands: [{ ballisticCoefficient: v('ballisticCoefficient'), minVelocity: 0 }],
    },
  }
}

/** Per 1 m/s and per 1 mph of wind from the right, as a difference to the shot without wind, rad; wind from the left holds the other way. */
function windPerUnit(shot: TrajectoryInput, points: readonly TrajectoryPoint[]) {
  const ranges = points.map((p) => p.range)
  const { wind: _, ...calm } = shot
  const hold = (speed: number) => {
    const t = trajectory(
      speed > 0
        ? {
            ...calm,
            wind: [
              { endDistance: 2 * (ranges.at(-1) ?? 0) + 1, speed, fromDirection: Math.PI / 2 },
            ],
          }
        : calm,
      ranges,
    )
    return new Map(t.points.map((p) => [p.range, p.windageHold]))
  }
  const base = hold(0)
  const per = (speed: number) => {
    const run = hold(speed)
    return ranges.map((r) => Math.abs((run.get(r) ?? 0) - (base.get(r) ?? 0)))
  }
  return { mps: per(1), mph: per(metersPerSecondPerMph) }
}

export type TrajectoryResult = {
  /** The shot the result is of: what the truing section takes as its nominal shot. */
  shot: TrajectoryInput
  trajectory: Trajectory
  /** Points at the table ranges. */
  tablePoints: TrajectoryPoint[]
  /** Points at the chart ranges. */
  chartPoints: TrajectoryPoint[]
  /** Zero range used, m. */
  zeroRange: number
  /** Windage hold per 1 m/s and per 1 mph of crosswind at each table point, rad. */
  windPerUnit: { mps: number[]; mph: number[] }
  /** Bullet diameter, m. */
  bulletDiameter: number
  /** Density altitude of the shot's air, m. */
  densityAltitude: number
}

/** Table and chart points of one shot from SI field values; throws the input and model errors. */
export function trajectoryResult(
  values: Values,
  projectile: Projectile,
  twistHand: 'right' | 'left',
): TrajectoryResult {
  const table = rangeSteps(values.maxRange ?? Number.NaN, values.rangeStep ?? Number.NaN)
  const max = nth(table, table.length - 1)
  const chart = Array.from({ length: chartPoints }, (_, k) => (k * max) / (chartPoints - 1))
  const shot = shotFromValues(values, projectile, twistHand)
  const t = trajectory(shot, [...table, ...chart])
  const byRange = new Map(t.points.map((pt) => [pt.range, pt]))
  // an early stop leaves out the ranges past it
  const pick = (ranges: number[]) => ranges.flatMap((r) => byRange.get(r) ?? [])
  const tablePoints = pick(table)
  return {
    shot,
    trajectory: t,
    tablePoints,
    chartPoints: pick(chart),
    zeroRange: requireValue(values, shotFields, 'zeroRange'),
    windPerUnit: windPerUnit(shot, tablePoints),
    bulletDiameter: projectile.diameter,
    densityAltitude: densityAltitude(shot.air),
  }
}
