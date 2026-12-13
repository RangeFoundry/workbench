import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const tokens = new URL('../tokens/', import.meta.url)
const pin = 'BRAND_COMMIT'
const brand = 'https://github.com/RangeFoundry/brand.git'
// the user's git config must not rewrite the URL or prompt; execFileSync blocks, so Vitest's timeout cannot stop it
const gitOptions = {
  encoding: 'utf8',
  timeout: 50_000,
  env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
} as const

it('keeps tokens/ a byte-for-byte copy of RangeFoundry/brand tokens/ at BRAND_COMMIT', { timeout: 120_000 }, () => {
  const commit = readFileSync(new URL(pin, tokens), 'utf8')
  expect(commit).toMatch(/^[0-9a-f]{40}\n$/)
  const sha = commit.trim()
  const gitDir = mkdtempSync(join(tmpdir(), 'brand-'))
  const git = (...args: string[]) => execFileSync('git', [`--git-dir=${gitDir}`, ...args], gitOptions)
  try {
    git('init', '--quiet', '--bare')
    git('fetch', '--quiet', '--filter=tree:0', brand, 'main')
    expect(() => git('merge-base', '--is-ancestor', sha, 'FETCH_HEAD'), `${sha} is on brand's main`).not.toThrow()
    git('fetch', '--quiet', '--depth=1', brand, sha)
    const brandFiles = git('ls-tree', '--name-only', `${sha}:tokens`).split('\n').filter(Boolean)
    const copyFiles = readdirSync(tokens).filter((name) => name !== pin && !name.startsWith('.'))
    expect(copyFiles.toSorted()).toEqual(brandFiles.toSorted())
    for (const name of brandFiles) {
      expect(readFileSync(new URL(name, tokens), 'utf8'), name).toBe(git('cat-file', 'blob', `${sha}:tokens/${name}`))
    }
  } finally {
    rmSync(gitDir, { recursive: true, force: true })
  }
})
