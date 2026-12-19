import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { executable } from './executable.ts'

const root = path.join(import.meta.dirname, '../..')

/** The output of `git <args>` run in the repository root, file names unquoted, as git prints it: no trimmed text. */
export const git = (...args: string[]): string =>
  execFileSync(executable('git'), ['-c', 'core.quotePath=false', ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
