import {
  type BulletConstruction,
  defaultStartPressure,
  handgunBarrelLengthLimit,
  type StructureFields,
  startPressureOf,
} from '@rangefoundry/ballistics'
import { fromSi, type Powder, toSi } from '@rangefoundry/schema'

/** The start-pressure values of `defaultStartPressure` a refit fits, `<barrel class>/<construction>`; a rifle without a construction or with a plated bullet keeps the assumed 30 MPa. */
export const startCells = [
  'handgun/jacketed',
  'handgun/lead',
  'handgun/plated',
  'handgun/monolithic',
  'rifle/jacketed',
  'rifle/lead',
  'rifle/monolithic',
] as const

export type StartCell = (typeof startCells)[number]

/** The constants a refit lays over the records: the bore resistance of every powder record with the law and the start pressure per cell. */
export interface RefitConstants {
  /** Friction stress, bar, the unit of `interior.resistance.stress`. */
  stress: number
  /** Oversize coefficient, per percent. */
  oversize: number
  /** MPa by cell; a cell without one keeps the value of `defaultStartPressure`. */
  startPressure: Partial<Record<StartCell, number>>
}

/** The cell whose value the model reads for a load of barrel length `barrelMm` and bullet construction `fields`, as `startPressureOf` picks it; undefined for the rifle assumption and without a barrel length. */
export function startCellOf(barrelMm: number | undefined, fields: StructureFields | undefined): StartCell | undefined {
  if (barrelMm === undefined) return undefined
  const barrel = toSi('length', barrelMm)
  const { construction } = startPressureOf(barrel, fields)
  const cell = `${barrel < handgunBarrelLengthLimit ? 'handgun' : 'rifle'}/${construction}`
  return startCells.find((c) => c === cell)
}

const constructions: readonly BulletConstruction[] = ['jacketed', 'lead', 'plated', 'monolithic']

/** The value `defaultStartPressure` gives `cell` today, MPa. */
export function todayStartPressure(cell: StartCell) {
  const [barrelClass, name] = cell.split('/')
  const barrel = barrelClass === 'handgun' ? handgunBarrelLengthLimit / 2 : handgunBarrelLengthLimit
  return (
    defaultStartPressure(
      barrel,
      constructions.find((c) => c === name),
    ).value / 1e6
  )
}

/** `powder` with the friction stress and oversize of `constants` where its record has the resistance law, and the start pressure of `cell` where its record has none of its own. */
export function withConstants(powder: Powder, cell: StartCell | undefined, constants: RefitConstants): Powder {
  const { interior } = powder
  if (!interior) return powder
  const start = cell === undefined ? undefined : constants.startPressure[cell]
  return {
    ...powder,
    interior: {
      ...interior,
      ...(interior.resistance && {
        resistance: {
          ...interior.resistance,
          stress: { ...interior.resistance.stress, value: constants.stress },
          oversize: constants.oversize,
        },
      }),
      ...(start !== undefined &&
        !interior.startPressure && { startPressure: { value: fromSi('pressure', start * 1e6) } }),
    },
  }
}
