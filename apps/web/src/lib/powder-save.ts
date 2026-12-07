import type { I18n } from '@lingui/core'
import type { PowderConfidence, PowderFit } from '@rangefoundry/ballistics'
import {
  fromSi,
  type Powder,
  type UserPowder,
  type UserPowderFit,
  type UserRecord,
} from '@rangefoundry/schema'
import web from '../../package.json'
import { linguiOf, loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/powder-save.json' with { type: 'json' }
import { fitStrings, type TuneString } from './powder-tune.ts'
import { userRef } from './variants.ts'

loadEnglish(englishMessages)

const fitName = /*i18n*/ { id: 'powderSave.nameFit', message: '{name} (fit {n})' }

/** "<name> (fit 2)", then 3 and on; undefined without a user fit. */
export function refitOf(
  base: Powder | undefined,
  fit: UserPowderFit | undefined,
  i18n: I18n = linguiOf('en'),
) {
  const previous = base && fit ? userRef(base.id) : undefined
  if (!base || !previous) return
  // the template with markers in place of its values reads the name and number back
  const escaped = i18n
    ._({ ...fitName, values: { name: '\u0000', n: '\u0001' } })
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`^${escaped.replace('\u0000', '(.+)').replace('\u0001', '(\\d+)')}$`)
  const [, root = base.name, n = '1'] = pattern.exec(base.name) ?? []
  return { name: i18n._({ ...fitName, values: { name: root, n: Number(n) + 1 } }), previous }
}

/** The record's names of the fitted parameters it can hold; the others stay in `fit.parameters` only. */
const recordFitted = { burnRate: 'vivacity', energy: 'energy' } as const

/** The most points a fitted powder record holds (`userPowderFit`). */
export const maxFitPoints = 40

/** The most sessions a fitted powder record names (`userPowderFit`). */
const maxFitSessions = 50

/** What the tuning screen saves a fit from. */
interface FittedPowderInput {
  fit: PowderFit
  confidence: PowderConfidence
  /** The strings of the fit, one point per charge and temperature. */
  strings: readonly TuneString[]
  /** The powder of the workbench's run: its fields besides the burn law stay, and its bore-resistance law. */
  base?: Powder | undefined
  /** The ids of the stored sessions the strings came from. */
  sessions: readonly string[]
  id: string
  name: string
  /** Time of the save, which is the time of the fit. */
  date: Date
  /** The `user:` reference of the record this fit refits. */
  previous?: string | undefined
}

/** Undefined for a burn law a powder record cannot hold (no two-stage vivacity form). */
export function fittedPowder(
  f: FittedPowderInput,
): Extract<UserRecord, { kind: 'powder' }> | undefined {
  const { load, parameters } = f.fit
  const p = load.propellant
  const burn = p.burn
  if (burn.kind !== 'vivacity' || burn.form.kind !== 'twoStage') return
  const { a, m, q, z1 } = burn.form
  const u = (name: string) => parameters.find((x) => x.name === name)?.standardUncertainty
  const estimate = (value: number, name: string) => {
    const s = u(name)
    return s === undefined ? { value } : { value, standardUncertainty: s }
  }
  const pressure = (pa: number) => ({ value: fromSi('pressure', pa) })
  const {
    id: _id,
    manufacturer: _m,
    name: _n,
    country: _c,
    provenance: _p,
    temperatureSensitivity: _t,
    interior: baseInterior,
    ...fields
  } = f.base ?? ({} as Partial<Powder>)
  // strings of one charge and temperature, from several sessions, make one point
  const points = new Map<string, { charge: number; temperature: number; velocities: number[] }>()
  for (const s of fitStrings(f.strings)) {
    const temperature = s.propellantTemperature ?? load.propellantTemperature
    const key = `${s.charge} ${temperature}`
    const point = points.get(key)
    if (point) point.velocities.push(...s.velocities)
    else points.set(key, { charge: s.charge, temperature, velocities: [...s.velocities] })
  }
  const fitted = parameters.flatMap((x) =>
    x.name === 'burnRate' || x.name === 'energy' ? [recordFitted[x.name]] : [],
  )
  const draft: NonNullable<UserPowder['draft']> = {
    // a draft field is absent, never undefined
    ...(Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Omit<
      NonNullable<UserPowder['draft']>,
      'interior'
    >),
    interior: {
      model: 'm3',
      fitted,
      vivacity: estimate(burn.vivacity, 'burnRate'),
      energy: estimate(p.specificEnergy, 'energy'),
      gamma: p.gamma,
      covolume: { value: fromSi('specificVolume', p.covolume) },
      density: { value: fromSi('density', p.density) },
      pressureExponent: burn.exponent,
      referencePressure: pressure(burn.referencePressure),
      ignitionPressure: pressure(load.ignitionPressure),
      startPressure: pressure(load.startPressure),
      propellantTemperature: { value: fromSi('temperature', load.propellantTemperature) },
      burnForm: { kind: 'twoStage', a: { value: a }, m, q, z1 },
      ...(baseInterior?.resistance && { resistance: baseInterior.resistance }),
    },
    // the fitted load's, scaled where the temperature factor was fitted
    ...(p.temperatureSensitivity && {
      temperatureSensitivity: {
        reference: { value: fromSi('absoluteTemperature', p.temperatureSensitivity.reference) },
        cold: { value: fromSi('inverseTemperature', p.temperatureSensitivity.cold) },
        hot: { value: fromSi('inverseTemperature', p.temperatureSensitivity.hot) },
      },
    }),
  }
  return {
    kind: 'powder',
    id: f.id,
    name: f.name,
    saved: f.date.toISOString(),
    data: {
      origin: 'user',
      provenanceKind: 'fitted',
      draft,
      fit: {
        input: [...points.values()].map((s) => ({
          charge: { value: fromSi('mass', s.charge) },
          muzzleVelocity: { value: s.velocities.reduce((a, x) => a + x, 0) / s.velocities.length },
          shots: s.velocities.length,
          barrelLength: { value: fromSi('length', load.barrel.length) },
          temperature: { value: fromSi('temperature', s.temperature) },
          caseCapacity: { value: fromSi('volume', load.chamber.volume) },
          bulletMass: { value: fromSi('mass', load.bullet.mass) },
        })),
        parameters: parameters.map((x) => x.name),
        options: { loss: { kind: 'quadratic' } },
        date: f.date.toISOString(),
        model: 'm3',
        modelVersion: web.version,
        confidence: f.confidence.label,
        pressureModelError: { ...f.confidence.modelError },
        reasons: [...f.confidence.reasons],
        // the list is for information
        sessions: f.sessions.map((s) => `user:${s}` as const).slice(0, maxFitSessions),
        ...(f.previous && { previous: f.previous }),
      },
    },
  }
}
