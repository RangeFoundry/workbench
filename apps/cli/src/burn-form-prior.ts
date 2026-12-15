import type { Powder } from '@rangefoundry/schema'

type BurnForm = NonNullable<Powder['interior']>['burnForm']

const isFastHandgun = (vivacity: number, scope: readonly string[] | undefined) => {
  const handgunOnly = scope !== undefined && scope.includes('handgun') && !scope.includes('rifle')
  return vivacity > 2.0 || (handgunOnly && vivacity > 1.5)
}

const progressivityOf = (vivacity: number, grainForm: Powder['grainForm'], scope: readonly string[] | undefined) => {
  if (isFastHandgun(vivacity, scope)) return -0.45
  if (grainForm === 'ball') return 1.0
  if (vivacity >= 1.0 && vivacity <= 1.6) return 1.5
  return 0.15
}

/** Physically motivated two-stage burn-form prior by powder burn-speed class and grain form. */
export function speedClassBurnForm(powder: Pick<Powder, 'grainForm' | 'scope' | 'interior'>): BurnForm {
  const a = progressivityOf(powder.interior?.vivacity.value ?? 0, powder.grainForm, powder.scope)
  return { kind: 'twoStage', a: { value: a }, m: 0.5, q: 0.5, z1: a > 0.5 ? 0.68 : 0.8 }
}
