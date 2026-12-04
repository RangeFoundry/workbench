import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { executable } from '../src/executable.ts'

const temporary: string[] = []

function directory(): string {
  const dir = mkdtempSync(join(tmpdir(), 'executable-'))
  temporary.push(dir)
  return dir
}

afterEach(() => {
  vi.unstubAllEnvs()
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true })
})

it('finds pnpm by an absolute path', () => {
  expect(isAbsolute(executable('pnpm'))).toBe(true)
})

it('finds a program through PATH', () => {
  const dir = directory()
  writeFileSync(join(dir, 'a-program-on-path'), '', { mode: 0o755 })
  vi.stubEnv('PATH', dir)
  expect(executable('a-program-on-path')).toBe(join(dir, 'a-program-on-path'))
})

it('skips a file on PATH that cannot run', () => {
  const dir = directory()
  writeFileSync(join(dir, 'a-program-not-runnable'), '', { mode: 0o644 })
  vi.stubEnv('PATH', dir)
  expect(() => executable('a-program-not-runnable')).toThrow('a-program-not-runnable not found')
})

it('takes git from the folder of Node before PATH', () => {
  const node = directory()
  const path = directory()
  writeFileSync(join(node, 'git'), '', { mode: 0o755 })
  writeFileSync(join(path, 'git'), '', { mode: 0o755 })
  vi.stubEnv('PATH', path)
  const execPath = process.execPath
  process.execPath = join(node, 'node')
  try {
    expect(executable('git')).toBe(join(node, 'git'))
  } finally {
    process.execPath = execPath
  }
})

it('finds pnpm next to the script that runs it', () => {
  const dir = directory()
  writeFileSync(join(dir, 'pnpm-a-program-only-there'), '', { mode: 0o755 })
  vi.stubEnv('PATH', directory())
  vi.stubEnv('npm_execpath', join(dir, 'pnpm.cjs'))
  expect(executable('pnpm-a-program-only-there')).toBe(join(dir, 'pnpm-a-program-only-there'))
})

it('refuses a program that is not installed', () => {
  expect(() => executable('no-such-program')).toThrow('no-such-program not found')
})
