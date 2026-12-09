import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fetchSource } from '../../../src/data-sets/chambersim/fetch.ts'

const commit = '0123456789abcdef0123456789abcdef01234567'
const url = `https://codeload.github.com/Schildkroet/ChamberSim-Reloaded/tar.gz/${commit}`
const roomy = { download: 2 ** 20, unpacked: 2 ** 20, file: 2 ** 20 }

/** A gzipped tar of `files`, path to text, with the header fields the reader uses. */
function archive(files: Record<string, string>) {
  const blocks: Uint8Array[] = []
  for (const [path, text] of Object.entries(files)) {
    const data = new TextEncoder().encode(text)
    const header = new Uint8Array(512)
    header.set(new TextEncoder().encode(path), 0)
    header.set(new TextEncoder().encode(data.length.toString(8).padStart(11, '0')), 124)
    header.set(new TextEncoder().encode('0'), 156)
    blocks.push(header, data, new Uint8Array((512 - (data.length % 512)) % 512))
  }
  return gzipSync(Buffer.concat([...blocks, new Uint8Array(1024)]))
}

/** An archive whose one data file holds 5000 bytes, a tar of 7 kB. */
const large = archive({
  'top/data/LICENSE.md': 'CC BY-SA 4.0',
  'top/data/projectiles/test.json': `[${' '.repeat(4998)}]`,
})

const fetchLarge = (limits: typeof roomy, headers: HeadersInit = {}) =>
  fetchSource(commit, async () => new Response(large, { headers }), limits)

describe('fetchSource', () => {
  it('refuses a download whose declared length passes the cap', async () => {
    await expect(fetchLarge({ ...roomy, download: 1000 }, { 'content-length': '2000000' })).rejects.toThrow(
      `${url}: 2000000 bytes, more than 1000`,
    )
  })

  it('refuses a download whose read bytes pass the cap', async () => {
    await expect(fetchLarge({ ...roomy, download: 10 })).rejects.toThrow(
      new RegExp(`^${url}: \\d+ bytes, more than 10$`),
    )
  })

  it('refuses an archive that unpacks past the cap', async () => {
    await expect(fetchLarge({ ...roomy, unpacked: 2000 })).rejects.toThrow(
      'the archive unpacks to more than 2000 bytes',
    )
  })

  it('refuses a data file past the cap before decoding it', async () => {
    await expect(fetchLarge({ ...roomy, file: 1000 })).rejects.toThrow(
      'top/data/projectiles/test.json: 5000 bytes, more than 1000',
    )
  })
})
