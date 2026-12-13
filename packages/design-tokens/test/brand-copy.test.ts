import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const tokens = new URL('../tokens/', import.meta.url)
const pin = 'BRAND_COMMIT'

it('keeps tokens/ a byte-for-byte copy of RangeFoundry/brand tokens/ at BRAND_COMMIT', { timeout: 60_000 }, () => {
  const commit = readFileSync(new URL(pin, tokens), 'utf8')
  expect(commit).toMatch(/^[0-9a-f]{40}\n$/)
  const sha = commit.trim()
  const gitDir = mkdtempSync(join(tmpdir(), 'brand-'))
  const git = (...args: string[]) => execFileSync('git', [`--git-dir=${gitDir}`, ...args], { encoding: 'utf8' })
  try {
    git('init', '--quiet', '--bare')
    git('fetch', '--quiet', '--depth=1', 'https://github.com/RangeFoundry/brand.git', sha)
    const brandFiles = git('ls-tree', '--name-only', `${sha}:tokens`).split('\n').filter(Boolean)
    const copyFiles = readdirSync(tokens).filter((name) => name !== pin)
    expect(copyFiles.toSorted()).toEqual(brandFiles.toSorted())
    for (const name of brandFiles) {
      expect(readFileSync(new URL(name, tokens), 'utf8'), name).toBe(git('cat-file', 'blob', `${sha}:tokens/${name}`))
    }
  } finally {
    rmSync(gitDir, { recursive: true, force: true })
  }
})
