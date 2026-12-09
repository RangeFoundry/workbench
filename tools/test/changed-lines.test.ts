import path from 'node:path'
import { expect, it } from 'vitest'
import { addedLines, lineHits } from '../src/changed-lines.ts'

it('reads the added lines of each changed file, without deleted files or header-like content', () => {
  const diff = [
    'diff --git a/apps/web/src/a.ts b/apps/web/src/a.ts',
    'index 1..2 100644',
    '--- a/apps/web/src/a.ts',
    '+++ b/apps/web/src/a.ts',
    '@@ -3 +3,2 @@ export',
    '-old',
    '+new',
    '+++ b/apps/web/src/b.ts',
    '@@ -9,2 +10,0 @@',
    '-gone',
    '-gone',
    '@@ -20 +20 @@',
    '-x',
    '+y',
    'diff --git a/apps/web/src/d e.ts b/apps/web/src/d e.ts',
    '--- a/apps/web/src/d e.ts\t',
    '+++ b/apps/web/src/d e.ts\t',
    '@@ -0,0 +1 @@',
    '+d',
    'diff --git a/tools/src/c.ts b/tools/src/c.ts',
    'deleted file mode 100644',
    '--- a/tools/src/c.ts',
    '+++ /dev/null',
    '@@ -1 +0,0 @@',
    '-c',
    '',
  ].join('\n')
  expect([...addedLines(diff)]).toEqual([
    ['apps/web/src/a.ts', [3, 4, 20]],
    ['apps/web/src/d e.ts', [1]],
  ])
})

it('maps the lines of an lcov report to repository paths with their hits', () => {
  const root = path.join(import.meta.dirname, '../..')
  const lcov = 'TN:\nSF:src/a.ts\nFN:1,f\nDA:1,3\nDA:2,0\nend_of_record\n'
  const hits = lineHits(lcov, path.join(root, 'apps/api'))
  expect([...hits].map(([file, lines]) => [file, [...lines]])).toEqual([
    [
      'apps/api/src/a.ts',
      [
        [1, 3],
        [2, 0],
      ],
    ],
  ])
})
