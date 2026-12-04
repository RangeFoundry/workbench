import { validateRecords, validateSets } from './catalog-records.ts'

const checked = validateRecords()
const { bundle } = checked
const sets = validateSets(bundle)
const errors = [...checked.errors, ...sets.errors]
const warnings = [
  ...checked.warnings,
  ...[...sets.sets].flatMap(([id, set]) => set.warnings.map((w) => `sets/${id}/${w}`)),
]
for (const error of errors) console.error(error)
for (const warning of warnings) console.warn(`warning: ${warning}`)
for (const [id, set] of sets.sets) {
  const own = Object.entries(set.records).map(([kind, records]) => `${records.length} ${kind}`)
  console.log(`set ${id}: ${own.join(', ')}`)
}
const counts = Object.entries(bundle).flatMap(([kind, records]) =>
  Array.isArray(records) ? [`${records.length} ${kind}`] : [],
)
console.log(`${counts.join(', ')}, ${errors.length} errors, ${warnings.length} warnings`)
process.exitCode = errors.length > 0 ? 1 : 0
