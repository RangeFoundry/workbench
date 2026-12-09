/** Writes the contract document of the current routes (`buildOpenApi`) for oasdiff (`api-check`, `api-baseline`) and Schemathesis (`api-conformance`) to a destination fixed in code, never an argument: `baseline` writes `apps/api/openapi.baseline.json`, no argument `openapi.json` in a new private folder of `TMPDIR` and prints its path; needs `pnpm run build` at the root. */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildOpenApi } from '@rangefoundry/api/openapi'

const [mode, ...rest] = process.argv.slice(2)
if (rest.length > 0 || (mode !== undefined && mode !== 'baseline'))
  throw new Error('usage: node src/openapi.ts [baseline]')
const target =
  mode === 'baseline'
    ? fileURLToPath(new URL('../../apps/api/openapi.baseline.json', import.meta.url))
    : join(mkdtempSync(join(tmpdir(), 'openapi-')), 'openapi.json')
writeFileSync(target, `${JSON.stringify(await buildOpenApi(), null, 2)}\n`)
if (mode === undefined) console.log(target)
