import { kineticEnergy } from '@rangefoundry/statistics'
import { need } from './issue.ts'

/** Gas velocity at the muzzle over the projectile's muzzle velocity, by firearm type (SAAMI, Gun Recoil - Technical, Free Recoil Energy, Rev. 7/9/2018, https://saami.org/wp-content/uploads/2025/03/Gun-Recoil-Formulae-2018-07-9.pdf, after the British Text Book of Small Arms, 1929; `apps/docs/docs/models/free-recoil.md`). */
export const gasVelocityFactor = { rifle: 1.75, pistol: 1.5 } as const

/** Input of `freeRecoil`, SI units; masses and velocities must be finite. */
export type FreeRecoilInput = {
  /** Mass of the firearm with scope and attachments, kg. */
  firearmMass: number
  /** Mass of the projectile, kg. */
  projectileMass: number
  /** Mass of the powder charge, kg; the sheet takes the mass of the gas as equal to it. */
  chargeMass: number
  /** Muzzle velocity of the projectile, m/s. */
  muzzleVelocity: number
  /** Gas velocity over `muzzleVelocity`, see `gasVelocityFactor`. */
  gasFactor: number
}

/** Result of `freeRecoil`. */
export type FreeRecoil = {
  /** Momentum of projectile and gas, equal and opposite to the firearm's, kg m/s. */
  momentum: number
  /** Velocity of the free firearm, m/s. */
  velocity: number
  /** Kinetic energy of the free firearm, J. */
  energy: number
}

/** By conservation of momentum: the projectile's plus that of the powder gas, which leaves at `gasFactor` times the muzzle velocity; muzzle brakes and suppressors that redirect the gas are not covered. */
export function freeRecoil(input: FreeRecoilInput): FreeRecoil {
  const { firearmMass, projectileMass, chargeMass, muzzleVelocity, gasFactor } = input
  need(Number.isFinite(firearmMass) && firearmMass > 0, {
    code: 'firearmMassNotPositive',
    params: {},
  })
  need(Number.isFinite(projectileMass) && projectileMass > 0, {
    code: 'projectileMassNotPositive',
    params: {},
  })
  need(Number.isFinite(chargeMass) && chargeMass >= 0, { code: 'chargeMassNegative', params: {} })
  need(Number.isFinite(muzzleVelocity) && muzzleVelocity >= 0, {
    code: 'muzzleVelocityNegative',
    params: {},
  })
  need(Number.isFinite(gasFactor) && gasFactor >= 0, {
    code: 'gasVelocityFactorNegative',
    params: {},
  })
  const momentum = projectileMass * muzzleVelocity + chargeMass * gasFactor * muzzleVelocity
  const velocity = momentum / firearmMass
  return { momentum, velocity, energy: kineticEnergy(firearmMass, velocity) }
}
