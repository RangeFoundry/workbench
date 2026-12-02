import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { executable } from '../src/executable.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))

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

it('finds a legacy query, not a max-width property or a range query', () => {
  expect(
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
  ).toEqual([
    '1: @media (min-width: 997px) and (max-width: 1250px) {',
    "4: const compact = matchMedia('(max-width: 996px)').matches",
    '5: @container (min-height:20rem) {',
    '6: @media ( MIN-WIDTH : 20em) {',
    '7: @media (',
  ])
})

it('writes every width and height query in range syntax', () => {
  const files = execFileSync(
    executable('git'),
    ['ls-files', '-z', '--', '*.css', '*.ts', '*.tsx', '*.mts'],
    { cwd: root, encoding: 'utf8' },
  )
    .split('\0')
    .filter((f) => f !== '' && f !== 'tools/test/media-range.test.ts')
  const found = files.flatMap((f) =>
    legacyQueries(readFileSync(join(root, f), 'utf8')).map((l) => `${f}:${l}`),
  )
  expect(found).toEqual([])
})
