import {
  isBelow,
  type Provenance,
  statedConfidence,
  valueConfidence,
  valuePaths,
} from '@rangefoundry/schema'

/** Each value of a bullet, powder, cartridge, case or case capacity has a derivable confidence class, and each `lowered` of a source is below the class its kind and origin give; `maker` is the name of the maker of the record's component. */
export function checkConfidence(
  record: { provenance?: Provenance | undefined },
  maker?: string,
): string[] {
  const { provenance } = record
  const lowerings = (provenance?.sources ?? []).flatMap((s) =>
    s.lowered &&
    provenance &&
    !isBelow(s.lowered.class, statedConfidence(s, provenance.kind, maker))
      ? [`source "${s.title}" lowers to ${s.lowered.class}, which is not below its class`]
      : [],
  )
  const underived = valuePaths(record)
    .filter((path) => !valueConfidence(record, path, maker))
    .map((path) => `value ${path} has no source to derive its confidence class from`)
  return [...underived, ...lowerings]
}
