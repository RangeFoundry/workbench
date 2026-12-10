// The owner step of RangeFoundry/workbench#158: the validation split before (the records) and after (a refit), on the same rows; it prints aggregates only
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { compareKeys } from '@rangefoundry/schema'
import { groupsBy, groupsOf, notUsed, pairOutcomes } from '../src/before-after.ts'
import { verify } from '../src/commands.ts'
import { type InteriorModel, outcomes } from '../src/evaluate.ts'
import { withFit } from '../src/fit.ts'
import { builtInName, loadModel } from '../src/model.ts'
import { loadRecords, type Records } from '../src/records.ts'
import { constantsOf } from '../src/refit.ts'
import { type RefitResult, refitResult } from '../src/result.ts'
import { type Row, readRows } from '../src/rows.ts'
import { splitSalt } from '../src/split.ts'

/** The validation outcomes of `rows` under `records`, an estimated capacity not used, as in `verify`. */
const scored = (rows: readonly Row[], records: Records, model: InteriorModel) =>
  outcomes(rows, records, model, ['validation']).map((o) =>
    o.estimatedCapacity ? notUsed(o, { reason: 'estimatedCapacity' }) : o,
  )

/** The validation rows without (`before`) and with (`after`) the values of `refit` laid over `records`, paired by row: overall, per source class, per barrel class and per powder family; no statistic stands on fewer than 5 rows. */
export function refitReport(rows: readonly Row[], records: Records, refit: RefitResult, model: InteriorModel) {
  const after = { ...withFit(records, refit), constants: constantsOf(refit.constants) }
  const paired = pairOutcomes(scored(rows, records, model), scored(rows, after, model))
  const families = [...new Set(paired.map((p) => p.after.family))].toSorted(compareKeys)
  return {
    notice: 'simulation, not load data',
    splitSalt,
    refit: { modelVersion: refit.modelVersion, seed: refit.seed, constants: refit.constants },
    validation: { ...groupsOf(paired), byFamily: groupsBy(paired, families, (p) => p.after.family) },
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { rows: { type: 'string' }, records: { type: 'string', multiple: true }, fit: { type: 'string' } },
  })
  if (!values.rows || !values.fit) {
    console.error('usage: refit-report.mts --rows <rows.csv|folder> --fit <refit.json> [--records <dir>]...')
    process.exit(2)
  }
  // the screen refuses a file of other rows, records, split salt or model before anything is printed
  await verify({ rows: values.rows, records: values.records ?? [], split: 'validation', final: false, fit: values.fit })
  const refit = refitResult.parse(JSON.parse(readFileSync(values.fit, 'utf8').replace(/^\uFEFF/, '')))
  const { rows } = readRows(values.rows)
  const records = loadRecords(values.records ?? [])
  const { interior } = await loadModel(builtInName)
  console.log(JSON.stringify(refitReport(rows, records, refit, interior), null, 2))
}
