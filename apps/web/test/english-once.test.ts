import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { englishOnce } from '../scripts/english-once.ts'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** A `src` folder of `files` (path to text), returning the plugin's output for each module. */
function build(files: Record<string, string>) {
  const src = mkdtempSync(path.join(tmpdir(), 'english-once-'))
  dirs.push(src)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(src, name)), { recursive: true })
    writeFileSync(path.join(src, name), text)
  }
  const plugin = englishOnce(src)
  const transform = plugin.transform as (code: string, id: string) => { code: string } | null
  const context = {
    error: (m: string) => {
      throw new Error(m)
    },
  }
  return (name: string) =>
    transform.call(context, files[name] ?? '', path.join(src, name))?.code ?? null
}

const catalog = (ids: string[]) =>
  JSON.stringify({ messages: Object.fromEntries(ids.map((id) => [id, id])) })

it('drops the English of ids its own catalog holds when the module loads that catalog at its top level', () => {
  const out = build({
    'page.tsx': [
      "import english from './locales/en/page.json' with { type: 'json' }",
      'loadEnglish(english)',
      "export const a = { id: 'page.a', message: 'A' }",
      "export const b = (i18n) => i18n._('page.b', { n: 1 }, { message: 'B {n}' })",
      "export const c = { id: 'page.c', message: 'C' }",
      '',
    ].join('\n'),
    'locales/en/page.json': catalog(['page.a', 'page.b']),
  })
  expect(out('page.tsx')).toBe(
    [
      "import english from './locales/en/page.json' with { type: 'json' }",
      'loadEnglish(english)',
      "export const a = { id: 'page.a' }",
      "export const b = (i18n) => i18n._('page.b', { n: 1 }, {  })",
      "export const c = { id: 'page.c', message: 'C' }",
      '',
    ].join('\n'),
  )
})

it('keeps the English where the catalog loads inside a function or only in some modules that run it', () => {
  const out = build({
    'late.ts': [
      "import english from './locales/en/late.json' with { type: 'json' }",
      'export const start = () => loadEnglish(english)',
      "export const a = { id: 'late.a', message: 'A' }",
      '',
    ].join('\n'),
    'locales/en/late.json': catalog(['late.a']),
    'part.ts': "export const a = { message: 'A', id: 'part.a' }\n",
    'locales/en/part.json': catalog(['part.a']),
    'loads.ts': [
      "import english from './locales/en/part.json' with { type: 'json' }",
      "import { a } from './part.ts'",
      'loadEnglish(english)',
      'export { a }',
      '',
    ].join('\n'),
    'skips.ts': "export { a } from './part.ts'\n",
  })
  expect(out('late.ts')).toBeNull()
  expect(out('part.ts')).toBeNull()
})

it('drops the English of a module every module that runs it covers', () => {
  const out = build({
    'part.ts': "export const a = { message: 'A', id: 'part.a' }\n",
    'locales/en/part.json': catalog(['part.a']),
    'loads.ts': [
      "import english from './locales/en/part.json' with { type: 'json' }",
      "import { a } from './part.ts'",
      'loadEnglish(english)',
      'export { a }',
      '',
    ].join('\n'),
  })
  expect(out('part.ts')).toBe("export const a = { id: 'part.a' }\n")
})
