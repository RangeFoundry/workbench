/** `POST /interior/charge-target`: the charge of an M3 run that reaches a target, with range, limits and warnings. */

import {
  type ChargeSolverOptions,
  type ChargeTarget,
  limitingCharge,
  overlay,
  type PressureRange,
  pressureToleranceDefaults,
} from '@rangefoundry/ballistics'
import { type Powder, toSi } from '@rangefoundry/schema'
import { nth } from '@rangefoundry/statistics'
import { notice, resolvedRecord, unprocessable } from './answer.ts'
import type { ChargeBody } from './charge-schema.ts'
import { bulkDensityBound, m3Options } from './interior-schema.ts'
import { InputError } from './issue.ts'
import { type CartridgeWithSpecs, type Limit, limitCheck } from './limits.ts'
import { caps } from './schemas.ts'
import type { ComputeRunner, Results, Task } from './tasks.ts'
import { responseUnits } from './units.ts'

/** The compute runner and the record lookups of a charge-target request. Each lookup fails an unknown id with a 404 error. */
export type ChargeContext = {
  compute: ComputeRunner
  /** The cartridge record `id` with its values. */
  findCartridge: (id: string) => CartridgeWithSpecs | Promise<CartridgeWithSpecs>
  /** The powder record `id`. */
  findPowder: (id: string) => Powder | Promise<Powder>
}

/** A range with no case, to read the limits of a cartridge without a run. */
const emptyPressureRange: PressureRange = {
  quantity: 'maxPressure',
  nominalPressure: 0,
  lowPressure: 0,
  highPressure: 0,
  complete: true,
  tolerances: pressureToleranceDefaults,
  cases: [],
}

/** A 422 body with its `reason`; every answer of the charge solver carries the notice. */
const unprocessableAnswer = (reason: string, message: string, extra: object = {}) => ({
  ...unprocessable,
  message,
  reason,
  ...extra,
  notice,
})

/** The fields of the compared limit `found` that a percentage target's answer echoes. */
const targetLimit = (found: Limit, pressure: number) => ({
  ...(found.cartridge !== undefined && { cartridge: found.cartridge }),
  ...(found.revised !== undefined && { revised: found.revised }),
  ...(found.typed && { typed: found.typed }),
  symbol: found.symbol,
  ...(found.variant !== undefined && { variant: found.variant }),
  pressure,
})

/** The requested target, or for a percentage target a share of the compared limit, as the workbench's percent readout; a 422 body when there is no such limit or when the compared limits of the cartridge's variants differ. */
function percentTarget(
  requested: ChargeBody['target'],
  body: ChargeBody,
  cartridge: CartridgeWithSpecs | undefined,
):
  | {
      target: ChargeTarget
      limit?: Pick<Limit, 'cartridge' | 'revised' | 'typed' | 'symbol' | 'variant'> & {
        pressure: number
      }
    }
  | { refusal: ReturnType<typeof unprocessableAnswer> } {
  const target: ChargeTarget = { kind: requested.kind, value: requested.value }
  if (requested.unit !== 'percentOfLimit') return { target }
  const compared = (
    limitCheck(emptyPressureRange, cartridge, undefined, body.pressureLimit).limits ?? []
  ).filter((l) => l.compared && l.pressure !== undefined)
  const [found] = compared
  if (found?.pressure === undefined)
    return {
      refusal: unprocessableAnswer(
        'noComparableLimit',
        body.cartridge === undefined
          ? 'a percentage target needs a cartridge id or a pressureLimit'
          : `${body.cartridge} has no CIP Pmax measured by transducer or piezo`,
      ),
    }
  if (compared.some((l) => l.pressure !== found.pressure))
    return {
      refusal: unprocessableAnswer(
        'severalLimits',
        `${body.cartridge} has several CIP Pmax values, one per variant (${compared.map((l) => l.variant ?? '-').join(', ')}); a percentage target needs one limit`,
      ),
    }
  const limit = targetLimit(found, found.pressure)
  return {
    target: { kind: 'peakPressure', value: (requested.value / 100) * limit.pressure },
    limit,
  }
}

/** The 422 body of a target the solver did not reach, with the requested targets and the reachable values. */
function unreachedAnswer(
  solution: Extract<Results['chargeSolve'], { reached: false }>,
  targets: object,
) {
  const { failure } = solution
  return unprocessableAnswer(
    solution.reason,
    failure
      ? `no scanned charge gives a valid run: interior ${failure.reason}${failure.field ? ` (${failure.field})` : ''}`
      : `charge solver: ${solution.reason}`,
    { ...targets, reachable: solution.reachable, failure, units: responseUnits.m3 },
  )
}

/** The 200 body: the solved charge, its run without curves, the range, the limits and the warnings. */
function chargeAnswer({
  solution,
  targets,
  run,
  range,
  checked,
  powder,
}: {
  solution: Extract<Results['chargeSolve'], { reached: true }>
  targets: object
  run: Extract<Results['interiorM3']['result'], { valid: true }>
  range: PressureRange
  checked: ReturnType<typeof limitCheck>
  powder: Awaited<ReturnType<typeof resolvePowder>>['powder']
}) {
  const { points: _points, ...result } = run
  return {
    notice,
    model: 'm3',
    units: responseUnits.m3,
    ...targets,
    charge: solution.charge,
    achievedValue: solution.value,
    relativeTolerance: solution.tolerance,
    evaluationCount: solution.evaluationCount,
    reachable: solution.reachable,
    burnoutInBarrel: run.burnout !== null,
    result,
    pressureRange: range,
    limits: checked.limits,
    warnings: checked.warnings,
    resolved: powder || checked.cartridge ? { powder, cartridge: checked.cartridge } : undefined,
  }
}

/** The bulk density of the request (kg/m3), else of the powder record `id`, with the record's `resolved.powder` part; a record value outside `bulkDensityBound` is an `InputError`, a request value has passed that bound already. */
async function resolvePowder(
  findPowder: (id: string) => Powder | Promise<Powder>,
  id: string | undefined,
  bulkDensity?: number,
) {
  if (id === undefined) return { bulkDensity, powder: undefined }
  const record = await findPowder(id)
  const fromRecord = bulkDensity === undefined
  const density = bulkDensity ?? powderBulkDensity(record)
  const powder = resolvedRecord(record, fromRecord && density !== undefined ? ['bulkDensity'] : [])
  if (density !== undefined && !bulkDensityBound.safeParse(density).success)
    throw new InputError({
      code: 'powderBulkDensityOutOfRange',
      params: { powder: id, density, max: bulkDensityBound.maxValue ?? Number.POSITIVE_INFINITY },
    })
  return { bulkDensity: density, powder }
}

/** Bulk density in kg/m3 (record g/cm3); undefined when the record has none or 0. */
export function powderBulkDensity(record: Powder): number | undefined {
  const value = record.bulkDensity?.value
  return value ? toSi('density', value) : undefined
}

/** A target the solver runs to: its field name in the body, the solver target and its echo in the answer. */
type ChosenTarget = { name: string; target: ChargeTarget; echo: object }

/** The targets of the request, percentages read against the compared limit; the first percentage refusal instead. */
function chooseTargets(
  body: ChargeBody,
  cartridge: CartridgeWithSpecs | undefined,
): { chosen: ChosenTarget[] } | { refusal: ReturnType<typeof unprocessableAnswer> } {
  const chosen: ChosenTarget[] = []
  for (const [name, requested] of Object.entries({
    target: body.target,
    secondTarget: body.secondTarget,
  })) {
    if (!requested) continue
    const found = percentTarget(requested, body, cartridge)
    if ('refusal' in found) return found
    const { target, limit } = found
    const echo = { ...target, ...(limit && { percentOfLimit: requested.value, limit }) }
    chosen.push({ name, target, echo })
  }
  return { chosen }
}

/** Solves each target as a compute task of its own, in turn, so each keeps the deadline of one solve; the limiting solution with the runs of all, and the answer's target fields with `field` naming the limiting one where there are two. */
async function solveTargets(
  compute: ComputeRunner,
  load: Extract<Task, { kind: 'chargeSolve' }>['load'],
  chosen: readonly ChosenTarget[],
  options: ChargeSolverOptions,
) {
  const solved = []
  for (const { target } of chosen)
    solved.push({
      kind: target.kind,
      solution: await compute.run({ kind: 'chargeSolve', load, target, options }),
    })
  const { solution, limiting } = limitingCharge(solved)
  const evaluationCount = solved.reduce((n, s) => n + s.solution.evaluationCount, 0)
  const targets = (field: string) => ({
    ...Object.fromEntries(chosen.map((c) => [c.name, c.echo])),
    ...(chosen.length > 1 && { [field]: nth(chosen, limiting).name }),
  })
  return { solution: { ...solution, evaluationCount }, targets }
}

/** One charge-target request (`body` parsed by `chargeBody`): the status and body of the answer. */
export async function runChargeTarget(
  context: ChargeContext,
  body: ChargeBody,
): Promise<{ status: 200 | 422; payload: Record<string, unknown> }> {
  const cartridge =
    body.cartridge === undefined ? undefined : await context.findCartridge(body.cartridge)
  const { bulkDensity: stated, ...propellant } = body.load.propellant
  const { bulkDensity, powder } = await resolvePowder(context.findPowder, body.powder, stated)
  if (
    [body.target, body.secondTarget].some((t) => t?.kind === 'loadRatio') &&
    bulkDensity === undefined
  )
    throw new InputError({
      code: 'powderWithoutBulkDensity',
      params: { powder: String(body.powder) },
    })

  const targets = chooseTargets(body, cartridge)
  if ('refusal' in targets) return { status: 422, payload: targets.refusal }
  const { chosen } = targets
  const options = m3Options(caps.chargeSteps, body.options)
  const { solution, targets: named } = await solveTargets(
    context.compute,
    { ...body.load, propellant },
    chosen,
    { bulkDensity, options },
  )
  if (!solution.reached)
    return { status: 422, payload: unreachedAnswer(solution, named('refusedTarget')) }
  // the pressure range, limits and warnings at the solved charge, as `POST /interior` gives them
  const load = { ...body.load, propellant, charge: solution.charge }
  const { result, range } = await context.compute.run({
    kind: 'interiorM3',
    load,
    options,
    tolerances: overlay(pressureToleranceDefaults, body.tolerances),
  })
  if (!result.valid || !range) throw new Error('the solved run is not valid')
  const checked = limitCheck(range, cartridge, { result, load }, body.pressureLimit)
  return {
    status: 200,
    payload: chargeAnswer({
      solution,
      targets: named('limitingTarget'),
      run: result,
      range,
      checked,
      powder,
    }),
  }
}
