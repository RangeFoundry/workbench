import { shotgunOnly } from '@rangefoundry/schema'

/** Powders by coverage: with an interior model, without one, and shotshell-only, whose parameters the models leave out either way. */
export function powderCoverage(
  powders: readonly { interior?: unknown; scope?: readonly string[] | undefined }[],
) {
  const shotshell = powders.filter(shotgunOnly).length
  const modelled = powders.filter((p) => !shotgunOnly(p) && p.interior !== undefined).length
  return { modelled, unmodelled: powders.length - shotshell - modelled, shotshell }
}
