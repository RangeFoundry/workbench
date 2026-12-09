/** Fails when the changed lines that the coverage of the given workspaces measures are covered below `floor` percent: `node tools/src/changed-lines.ts <pnpm filters>` after their tests, against `BASE_SHA` or else the merge base with `origin/main`, uncommitted and untracked files included; a workspace whose `test` script runs no `--coverage` counts no line. */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { executable } from './executable.ts'

/** Percent of the changed lines that the tests must run, fixed by the handbook's Testing rules. */
export const floor = 80

const root = path.join(import.meta.dirname, '../..')

/** The added line numbers by file in the output of `git diff --unified=0`. */
export function addedLines(diff: string): Map<string, number[]> {
  const added = new Map<string, number[]>()
  let lines: number[] = []
  let header = false
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      header = true
      lines = []
    }
    const file = header ? /^\+\+\+ (?:b\/(.*?)\t?|\/dev\/null)$/.exec(line) : null
    if (file?.[1] !== undefined) added.set(file[1], lines)
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (hunk === null) continue
    header = false
    const start = Number(hunk[1])
    for (let n = 0; n < Number(hunk[2] ?? 1); n++) lines.push(start + n)
  }
  return added
}

/** The hits of each measured line by file, relative to the repository root, from an lcov report whose paths are relative to `dir`. */
export function lineHits(lcov: string, dir: string): Map<string, Map<number, number>> {
  const hits = new Map<string, Map<number, number>>()
  let lines = new Map<number, number>()
  for (const line of lcov.split('\n')) {
    if (line.startsWith('SF:')) {
      lines = new Map()
      hits.set(
        path.relative(root, path.resolve(dir, line.slice(3))).replaceAll(path.sep, '/'),
        lines,
      )
    } else if (line.startsWith('DA:')) {
      const [number, count] = line.slice(3).split(',')
      lines.set(Number(number), Number(count))
    }
  }
  return hits
}

if (import.meta.main) {
  const run = (command: string, ...args: string[]) =>
    execFileSync(executable(command), args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (process.argv.length < 3) throw new Error('changed-lines: name the workspaces as pnpm filters')
  const git = (...args: string[]) => run('git', '-c', 'core.quotePath=false', ...args)
  const base = process.env.BASE_SHA || git('merge-base', 'origin/main', 'HEAD').trim()
  const added = addedLines(
    git(
      'diff',
      '--unified=0',
      '--no-color',
      '--no-ext-diff',
      '--src-prefix=a/',
      '--dst-prefix=b/',
      '--find-renames',
      base,
    ),
  )
  const untracked = new Set(git('ls-files', '--others', '--exclude-standard').split('\n'))
  const workspaces = JSON.parse(
    run('pnpm', ...process.argv.slice(2), 'ls', '--depth', '-1', '--json'),
  ) as { path: string }[]
  if (workspaces.length === 0) throw new Error('changed-lines: the filters name no workspace')
  const uncovered: string[] = []
  let measured = 0
  for (const { path: dir } of workspaces) {
    const { scripts } = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
      scripts?: { test?: string }
    }
    // a workspace whose tests measure no coverage has no floor
    if (!scripts?.test?.includes('--coverage')) continue
    const report = path.join(dir, 'coverage/lcov.info')
    if (!existsSync(report))
      throw new Error(`changed-lines: ${report} is missing; run the tests first`)
    for (const [file, lines] of lineHits(readFileSync(report, 'utf8'), dir))
      for (const line of untracked.has(file) ? lines.keys() : (added.get(file) ?? [])) {
        const count = lines.get(line)
        if (count === undefined) continue
        measured++
        if (count === 0) uncovered.push(`${file}:${line}`)
      }
  }
  const percent = measured === 0 ? 100 : (100 * (measured - uncovered.length)) / measured
  console.log(
    `changed lines: ${measured - uncovered.length} of ${measured} covered (${percent.toFixed(1)} %), floor ${floor} %`,
  )
  if (percent < floor) {
    console.log(`not covered:\n${uncovered.join('\n')}`)
    process.exitCode = 1
  }
}
