import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
/** git by an absolute path of a system directory, never through `PATH`. */
const git = ['/usr/bin', '/usr/local/bin', '/bin'].map((d) => `${d}/git`).find(existsSync)

/** A width or height query in the legacy `min-`/`max-` form, in a media or container query or a `matchMedia` string. */
const legacy = /\(\s*(?:min|max)-(?:width|height)\s*:/gi

/** `line: text` for each line of `text` where a legacy width or height query starts. */
function legacyQueries(text: string): string[] {
  const lines = text.split('\n')
  const starts = new Set(
    [...text.matchAll(legacy)].map((m) => text.slice(0, m.index).split('\n').length),
  )
  return [...starts].map((n) => `${n}: ${lines[n - 1]?.trim()}`)
}

test('finds a legacy query, not a max-width property or a range query', () => {
  assert.deepEqual(
    legacyQueries(
      [
        '@media (min-width: 997px) and (max-width: 1250px) {',
        '  .a { max-width: 9rem; }',
        '@media (997px <= width <= 1250px) {',
        "const compact = matchMedia('(max-width: 996px)').matches",
        '@container (min-height:20rem) {',
        '@media ( MIN-WIDTH : 20em) {',
        '@media (',
        '  max-width: 30em) {',
      ].join('\n'),
    ),
    [
      '1: @media (min-width: 997px) and (max-width: 1250px) {',
      "4: const compact = matchMedia('(max-width: 996px)').matches",
      '5: @container (min-height:20rem) {',
      '6: @media ( MIN-WIDTH : 20em) {',
      '7: @media (',
    ],
  )
})

test('writes every width and height query in range syntax', () => {
  assert.ok(git, 'git not found in the system directories')
  const files = execFileSync(git, ['ls-files', '-z', '--', '*.css', '*.ts', '*.tsx', '*.mts'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\0')
    .filter((f) => f !== '' && f !== 'apps/docs/scripts/media-range.test.mts')
  const found = files.flatMap((f) =>
    legacyQueries(readFileSync(join(root, f), 'utf8')).map((l) => `${f}:${l}`),
  )
  assert.deepEqual(found, [])
})
