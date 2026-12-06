/** Kinetic energy, IPSC power factor and minimum impulse of a bullet from its mass in kg and its velocity in m/s (`apps/docs/docs/models/groups.md`, "Energy and power factors"). */

/** One grain in kg, exact by definition. */
const kilogramsPerGrain = 6.479891e-5

/** One foot in m, exact by definition. */
const metersPerFoot = 0.3048

/** Kinetic energy 0.5 m v^2 in J. */
export function kineticEnergy(mass: number, velocity: number): number {
  return 0.5 * mass * velocity ** 2
}

/** IPSC power factor: the mass in grains times the velocity in ft/s over 1000. */
export function ipscPowerFactor(mass: number, velocity: number): number {
  return ((mass / kilogramsPerGrain) * (velocity / metersPerFoot)) / 1000
}

/** Minimum impulse (MIP): 0.1 times the mass in g times the velocity in m/s, so one unit is 10 g m/s. */
export function minimumImpulse(mass: number, velocity: number): number {
  return 100 * mass * velocity
}
