import { type CaseCapacity, isEstimatedCapacity, loadWaterCapacity } from '@rangefoundry/schema'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/case-capacity.json' with { type: 'json' }

loadEnglish(englishMessages)

/** The Cartridge card's measured case capacity, for the unit switch (the field is the preview's). */
export const measuredWaterCapacitySpec = {
  key: 'measuredWaterCapacity',
  label: /*i18n*/ { id: 'caseCapacity.measured', message: 'Case capacity (H₂O)' },
  quantity: 'capacity',
  min: 0,
} as const

/** A capacity record as the cartridge's record lists it. */
type Recorded = { id: string; waterCapacity: { value: number } } & Partial<
  Pick<CaseCapacity, 'provenance' | 'caseManufacturer'>
>

/** The water (g) the case volume is read from, where it comes from and the capacity record it is when it is one. */
export interface UsedWater<T extends Recorded = Recorded> {
  grams: number
  source: 'measured' | 'capacity' | 'case'
  record?: T
}

/** Water in g: the measured value, else the capacity record chosen, else the case record's stated capacity, else the cartridge's default capacity record (the generic brass case), else its first capacity record that is no estimate. */
export function usedWater<T extends Recorded>(o: {
  measured?: number | undefined
  capacities: readonly T[]
  capacityId?: string | undefined
  /** The cartridge's default capacity record (`defaultCapacity`). */
  cartridgeDefault?: T | undefined
  stated?: number | undefined
  /** A case record is chosen but not read yet: its capacity is not known, so no other record stands in for it. */
  pendingCase?: boolean | undefined
}): UsedWater<T> | undefined {
  if (o.measured !== undefined) return { grams: o.measured, source: 'measured' }
  const chosen = o.capacities.find((c) => c.id === o.capacityId)
  const capacity =
    chosen ??
    (o.stated === undefined && !o.pendingCase
      ? (o.cartridgeDefault ?? o.capacities.find((c) => !isEstimatedCapacity(c)))
      : undefined)
  const water = loadWaterCapacity({
    capacity,
    case: o.stated === undefined ? undefined : { waterCapacity: { value: o.stated } },
  })
  return water && { ...water, ...(capacity && { record: capacity }) }
}
