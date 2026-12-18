import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import {
  importSpecifiers,
  plan,
  recordClosure,
  selected,
  testGroups,
  testJobs,
  workspaceNames,
} from '../scripts/ci-plan.mts'

const closure = recordClosure()
const root = new URL('../../../', import.meta.url).pathname
const script = new URL('../scripts/ci-plan.mts', import.meta.url).pathname

it('walks the imports of the record pages', () => {
  expect(closure.files).toContain('apps/web/src/routes/cartridges/$id.tsx')
  expect(closure.files).toContain('apps/web/src/routes/targets/$id.tsx')
  expect(closure.files).toContain('apps/web/src/routes/disciplines/$id.tsx')
  expect(closure.files).toContain('apps/web/src/routes/federations/$id.tsx')
  expect(closure.files).toContain('apps/web/src/components/record-page.tsx')
  expect(closure.files).toContain('apps/web/src/routes/-data.ts')
  expect(closure.files).not.toContain('apps/web/src/components/workbench.tsx')
  expect(closure.packages).toContain('svg-drawings')
})

it('reads the specifiers of static, side-effect and dynamic imports', () => {
  const source = [
    "import { a } from './a.ts'",
    'import b from "./b.ts"',
    "import './c.css'",
    "const d = await import('./d.ts')",
    "const e = await import(   './e.ts')",
    "export * from '@/f.ts'",
    "const note = 'from nowhere'",
  ].join('\n')
  expect(importSpecifiers(source)).toEqual(['./a.ts', './b.ts', './c.css', './d.ts', './e.ts', '@/f.ts'])
  expect(importSpecifiers(`import${' '.repeat(5000)}x`)).toEqual([])
})

it('builds nothing when no changed file feeds the web build', () => {
  const p = plan(
    ['apps/e2e/tests/web/groups.spec.ts', 'README.md', 'apps/web/CHANGELOG.md', 'apps/web/test/api.test.ts'],
    closure,
  )
  expect(p).toMatchObject({ check: true, e2e: true, prerender: 'sample' })
})

it('runs no e2e for unit tests, tools and other workflows, and nothing for prose alone', () => {
  for (const f of [
    'packages/ballistics/test/recoil.test.ts',
    'apps/web/test/api.test.ts',
    'tools/src/load-fit.ts',
    'tools/src/audit.ts',
    'apps/cli/src/rows.ts',
    'apps/cli/package.json',
    '.github/workflows/release.yml',
    'README.md',
    'apps/docs/docs/models/bullet-fit.md',
    // the units build compares its API report
    'packages/units/units.api.md',
  ])
    expect(plan([f], closure), f).toMatchObject({ check: true, e2e: false })
  for (const f of [
    'CONTRIBUTING.md',
    'CODE_OF_CONDUCT.md',
    '.github/ISSUE_TEMPLATE/bug.yml',
    '.github/pull_request_template.md',
  ])
    expect(plan([f], closure), f).toMatchObject({ check: false, e2e: false })
  for (const f of ['.github/ISSUE_TEMPLATE/user-report.yml', 'NOTICE'])
    expect(plan([f], closure), f).toMatchObject({ check: true, e2e: false })
  for (const f of ['compose.yaml', '.dockerignore'])
    expect(plan([f], closure), f).toMatchObject({ check: true, e2e: true })
})

it('runs the e2e job for the scripts that build and serve the export', () => {
  for (const f of [
    'tools/src/pages.ts',
    'tools/src/pages-base.ts',
    'tools/src/pages-serve.ts',
    'tools/src/executable.ts',
  ])
    expect(plan([f], closure), f).toMatchObject({ check: true, e2e: true })
})

it('runs the e2e job for a change of the Mantine theme, which the web app loads', () => {
  expect(plan(['packages/design-tokens/src/index.ts'], closure).e2e).toBe(true)
})

it('builds the docs image for the docs site, what its build imports and the compose service, not for other code', () => {
  for (const f of [
    'apps/docs/src/css/custom.css',
    'apps/docs/docs/browsers.md',
    'apps/docs/library.md',
    'apps/docs/Dockerfile',
    'packages/design-tokens/css/mantine-print.css',
    'packages/units/src/index.ts',
    'packages/schema/src/index.ts',
    'apps/api/src/openapi.ts',
    'compose.yaml',
    'pnpm-lock.yaml',
    '.github/workflows/ci.yml',
  ])
    expect(plan([f], closure).docs, f).toBe(true)
  for (const f of ['apps/web/src/components/workbench.tsx', 'tools/src/audit.ts', 'CONTRIBUTING.md'])
    expect(plan([f], closure).docs, f).toBe(false)
})

it('builds with the sample when the web app changed outside the record pages', () => {
  expect(plan(['apps/web/src/components/workbench.tsx'], closure)).toMatchObject({
    prerender: 'sample',
  })
  expect(plan(['apps/web/src/routes/__root.tsx'], closure)).toMatchObject({
    prerender: 'sample',
  })
  expect(plan(['apps/web/news/2026-10-28-whats-new.md'], closure)).toMatchObject({
    check: true,
    e2e: true,
    prerender: 'sample',
  })
})

it('prerenders every record when record data, page code or shared parts changed', () => {
  for (const f of [
    'packages/catalog/records/powders/delta-2460.json',
    'packages/units/src/units.ts',
    'packages/locale-format/src/display-units.ts',
    'packages/schema/src/units.ts',
    'apps/api/src/server.ts',
    'packages/svg-drawings/src/index.ts',
    'apps/web/src/routes/bullets/$id.tsx',
    'apps/web/src/components/record-page.tsx',
    'apps/web/vite.config.mts',
    'apps/web/scripts/prerender-list.mts',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.github/pnpm/package-lock.json',
    '.github/actions/pnpm/action.yml',
    '.github/workflows/ci.yml',
  ])
    expect(plan(['README.md', f], closure), f).toMatchObject({
      check: true,
      e2e: true,
      prerender: 'full',
    })
})

const packages =
  '--filter @rangefoundry/units --filter @rangefoundry/locale-format --filter @rangefoundry/design-tokens --filter @rangefoundry/statistics --filter @rangefoundry/shot-groups --filter @rangefoundry/schema --filter @rangefoundry/importers --filter @rangefoundry/catalog --filter @rangefoundry/target-recognition --filter @rangefoundry/use-cases --filter @rangefoundry/api --filter @rangefoundry/docs --filter @rangefoundry/tools --filter @rangefoundry/test-kit'
/** The workspaces of the packages group that a change of units reaches. */
const reachedByUnits =
  '--filter @rangefoundry/units --filter @rangefoundry/locale-format --filter @rangefoundry/shot-groups --filter @rangefoundry/schema --filter @rangefoundry/importers --filter @rangefoundry/catalog --filter @rangefoundry/target-recognition --filter @rangefoundry/use-cases --filter @rangefoundry/api --filter @rangefoundry/docs --filter @rangefoundry/tools'

it('tests every workspace of every group without a list of affected ones', () => {
  expect(testJobs()).toEqual([
    { name: 'drawing', filter: '--filter @rangefoundry/svg-drawings', e2eUnit: false },
    { name: 'web', filter: '--filter @rangefoundry/web', e2eUnit: false },
    { name: 'packages', filter: packages, e2eUnit: true },
    { name: 'ballistics', filter: '--filter @rangefoundry/ballistics', e2eUnit: false },
    { name: 'cli', filter: '--filter @rangefoundry/cli', e2eUnit: false },
    { name: 'ui', filter: '--filter @rangefoundry/ui', e2eUnit: false },
  ])
})

it('tests the workspaces a change reaches and leaves out the groups it does not', () => {
  // a change of units as pnpm selects it: units and every workspace that depends on it
  const units = [
    'units',
    'locale-format',
    'ballistics',
    'shot-groups',
    'web',
    'cli',
    'docs',
    'api',
    'tools',
    'schema',
    'catalog',
    'importers',
    'use-cases',
    'target-recognition',
  ]
  expect(plan(['packages/units/src/units.ts'], closure, units).tests).toEqual([
    { name: 'web', filter: '--filter @rangefoundry/web', e2eUnit: false },
    { name: 'packages', filter: reachedByUnits, e2eUnit: false },
    { name: 'ballistics', filter: '--filter @rangefoundry/ballistics', e2eUnit: false },
    { name: 'cli', filter: '--filter @rangefoundry/cli', e2eUnit: false },
  ])
  expect(plan(['packages/svg-drawings/src/index.ts'], closure, ['svg-drawings', 'web', 'cli']).tests).toEqual([
    { name: 'drawing', filter: '--filter @rangefoundry/svg-drawings', e2eUnit: false },
    { name: 'web', filter: '--filter @rangefoundry/web', e2eUnit: false },
    { name: 'cli', filter: '--filter @rangefoundry/cli', e2eUnit: false },
  ])
  expect(plan(['apps/cli/src/main.ts'], closure, ['cli', 'docs']).tests).toEqual([
    { name: 'packages', filter: '--filter @rangefoundry/docs', e2eUnit: false },
    { name: 'cli', filter: '--filter @rangefoundry/cli', e2eUnit: false },
  ])
  expect(plan(['apps/e2e/tests/web/groups.spec.ts'], closure, ['e2e']).tests).toEqual([
    { name: 'packages', filter: '', e2eUnit: true },
  ])
})

it('tests every group for a change outside the workspaces, an unknown or empty selection, and none for prose', () => {
  for (const f of ['pnpm-lock.yaml', 'package.json', '.github/workflows/ci.yml', 'tsconfig.base.json'])
    expect(plan(['packages/svg-drawings/src/index.ts', f], closure, ['svg-drawings']).tests, f).toEqual(testJobs())
  expect(plan(['packages/svg-drawings/src/index.ts'], closure).tests).toEqual(testJobs())
  // a folder of packages/ that is no workspace: pnpm selects nothing for it
  expect(plan(['packages/stray/src/index.ts'], closure, []).tests).toEqual(testJobs())
  // and it selects the workspaces beside it alone
  expect(
    plan(['packages/stray/src/index.ts', 'packages/svg-drawings/src/index.ts'], closure, ['svg-drawings']).tests,
  ).toEqual(testJobs())
  // a workspace that no group lists (a new one)
  expect(testJobs(['svg-drawings', 'stray'])).toEqual(testJobs())
  // the catalog reader, which writes the bundle other workspaces' tests read
  expect(plan(['tools/src/catalog/build.ts'], closure, ['tools', 'cli', 'docs']).tests).toEqual(testJobs())
  // the program lookup this plan imports
  expect(plan(['tools/src/executable.ts'], closure, ['tools', 'docs']).tests).toEqual(testJobs())
  expect(plan(['packages/catalog-files/src/read-kind.ts'], closure, ['catalog-files', 'cli', 'tools'])).toMatchObject({
    e2e: true,
    prerender: 'full',
    tests: testJobs(),
  })
  // the test fixture records, which the web, CLI and e2e tests read by path
  expect(plan(['tooling/test-kit/records/bullets/fixture-bullet-168.json'], closure, ['test-kit'])).toMatchObject({
    e2e: true,
    prerender: 'sample',
    tests: testJobs(),
  })
  expect(plan(['apps/docs/docs/research/index.md'], closure, ['docs']).tests).toEqual(testJobs(['docs']))
  // a Markdown fixture a test reads
  expect(plan(['tools/test/fixtures/markdown-meaning.md'], closure, ['tools']).tests).toEqual(testJobs(['tools']))
  expect(plan(['CONTRIBUTING.md'], closure, []).tests).toEqual([])
})

// A test reads these workspaces' files without importing them; each reader declares the workspace it reads as a devDependency, so pnpm selects the reader when that workspace changes.
it.each([
  ['catalog', 'shot-groups'], // the event types and target faces (shot-groups/test)
  ['catalog', 'target-recognition'], // the target faces (target-recognition/test/face-render.ts)
  ['catalog', 'svg-drawings'], // the bullet records (svg-drawings/test/bullet-outline.test.ts)
  ['web', 'docs'], // files named in `Code:` lines, the photo checks (docs/scripts/photo-guide.test.mts)
  ['web', 'e2e'], // the German catalogue (e2e/scripts/visual-check.test.ts)
  ['web', 'tools'], // the browser sources (tools/test/browser-builtins.test.ts)
  ['importers', 'docs'], // the table fields (docs/scripts/table-import.test.mts)
  ['importers', 'tools'], // the browser sources and exports (tools/test)
  ['svg-drawings', 'tools'], // the browser sources and exports (tools/test)
  ['cli', 'docs'], // files named in `Code:` lines and the research log
  ['tools', 'docs'], // files named in `Code:` lines and the research log
])('selects %s and its reader %s for a change of %s', (read, reader) => {
  expect(selected(`...${workspaceNames().get(read)}`)).toContain(reader)
})

it('tests every workspace that has tests, in exactly one group', () => {
  const members = Object.values(testGroups).flat()
  const dirs = [
    ...['packages', 'apps', 'tooling'].flatMap((d) => readdirSync(`${root}${d}`).map((n) => `${d}/${n}`)),
    'tools',
  ]
  const withTests = dirs.flatMap((dir) => {
    const file = `${root}${dir}/package.json`
    if (!existsSync(file)) return []
    const { name, scripts } = JSON.parse(readFileSync(file, 'utf8')) as {
      name: string
      scripts?: Record<string, string>
    }
    return scripts?.test === undefined ? [] : [name.replace(/^@rangefoundry\//, '')]
  })
  expect(members.length).toBe(new Set(members).size)
  expect([...members].sort()).toEqual(withTests.sort())
})

it('reads both scopes while the packages move to @rangefoundry', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-plan-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const put = (name: string, content: string) => {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    writeFileSync(path.join(dir, name), content)
  }
  for (const r of ['cartridges', 'bullets', 'powders', 'cases', 'primers', 'targets', 'disciplines', 'federations'])
    put(`apps/web/src/routes/${r}/$id.tsx`, '')
  put(
    'apps/web/src/routes/bullets/$id.tsx',
    "import { a } from '@rangefoundry/units/convert'\nimport { b } from '@rangefoundry/svg-drawings'\n",
  )
  put('packages/units/package.json', '{"name":"@rangefoundry/units"}')
  put('packages/svg-drawings/package.json', '{"name":"@rangefoundry/svg-drawings"}')
  put('tools/package.json', '{"name":"@rangefoundry/tools"}')
  mkdirSync(path.join(dir, 'tooling'))
  expect([...recordClosure(dir).packages].sort()).toEqual(['svg-drawings', 'units'])
  const names = workspaceNames(dir)
  expect(testJobs(['units', 'svg-drawings', 'tools'], names)).toEqual([
    { name: 'drawing', filter: '--filter @rangefoundry/svg-drawings', e2eUnit: false },
    {
      name: 'packages',
      filter: '--filter @rangefoundry/units --filter @rangefoundry/tools',
      e2eUnit: false,
    },
  ])
  // a filter for a name pnpm does not know would select nothing, and the job would pass
  expect(() => testJobs(['web'], names)).toThrow('no workspace web')
})

it('leaves the root project out of the selection: plan reads its files itself', () => {
  expect(selected('workbench')).toEqual([])
  expect(selected('@rangefoundry/cli')).toEqual(['cli'])
})

it('falls back in ci.yml to the test jobs of every group', () => {
  expect(readFileSync(`${root}.github/workflows/ci.yml`, 'utf8')).toContain(JSON.stringify(testJobs()))
})

it('falls back to a full build when the change list is empty', () => {
  expect(plan([], closure)).toMatchObject({ check: true, e2e: true, prerender: 'full' })
})

const run = (env: Record<string, string>, ...args: string[]) =>
  execFileSync('node', ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', script, ...args], {
    env: { ...process.env, EVENT_NAME: '', BASE_SHA: '', LIGHT: '', ...env },
    stdio: ['ignore', 'pipe', 'ignore'],
  }).toString()

it('is full unless the event is a pull request with a base commit that exists', () => {
  const full = `check=true\ne2e=true\ndocs=true\nprerender=full\ntests=${JSON.stringify(testJobs())}\n`
  expect(run({ EVENT_NAME: 'push', BASE_SHA: 'HEAD' })).toBe(full)
  expect(run({ EVENT_NAME: 'release', BASE_SHA: 'HEAD' })).toBe(full)
  expect(run({})).toBe(full)
  expect(run({ EVENT_NAME: 'pull_request' })).toBe(full)
  expect(run({ EVENT_NAME: 'pull_request', BASE_SHA: '0'.repeat(40) })).toBe(full)
  expect(run({ EVENT_NAME: 'pull_request', BASE_SHA: 'not a revision' })).toBe(full)
})

it('skips every job for a light release pull request, and only for a pull request', () => {
  const full = `check=true\ne2e=true\ndocs=true\nprerender=full\ntests=${JSON.stringify(testJobs())}\n`
  expect(run({ EVENT_NAME: 'pull_request', LIGHT: 'true' })).toBe(
    'check=false\ne2e=false\ndocs=false\nprerender=sample\ntests=[]\n',
  )
  expect(run({ EVENT_NAME: 'push', BASE_SHA: 'HEAD', LIGHT: 'true' })).toBe(full)
  expect(run({ EVENT_NAME: 'pull_request', LIGHT: '' })).toBe(full)
})
