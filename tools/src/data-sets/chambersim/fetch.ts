import { gunzipSync } from 'node:zlib'
import { z } from 'zod'
import type { SourceFiles } from './source-schema.ts'

const repository = 'Schildkroet/ChamberSim-Reloaded'

/** Byte caps on the untrusted archive: the download, the tar it unpacks to and each data file read from it. */
const archiveLimits = { download: 50 * 2 ** 20, unpacked: 256 * 2 ** 20, file: 8 * 2 ** 20 }
type ArchiveLimits = typeof archiveLimits

/** Fetches `url` and returns the response, which must be OK. */
async function get(url: string, fetcher: typeof fetch): Promise<Response> {
  const response = await fetcher(url, { headers: { 'user-agent': 'rangefoundry-data-set' } })
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response
}

/** A string field of a tar header, up to its first NUL. */
const field = (block: Uint8Array, start: number, length: number) => {
  const bytes = block.subarray(start, start + length)
  const end = bytes.indexOf(0)
  return new TextDecoder().decode(end === -1 ? bytes : bytes.subarray(0, end))
}

/** The `path` of a pax extended header, the only key the archive's entry names need. */
const paxPath = (data: Uint8Array) =>
  /(?:^|\n)\d+ path=([^\n]*)\n/.exec(new TextDecoder().decode(data))?.[1]

/** `<top>/data/projectiles/<file>.json`, `<top>/data/propellants/<file>.json`; GitHub's archives hold one top folder. */
const dataFile = /^[^/]+\/data\/(projectiles|propellants)\/([^/]+\.json)$/
const licenseFile = /^[^/]+\/data\/LICENSE\.md$/

/** The body of `response` from `url`, refused once its declared or its read length passes `max`. */
async function readBody(url: string, response: Response, max: number) {
  const tooLong = (bytes: number) => new Error(`${url}: ${bytes} bytes, more than ${max}`)
  const declared = Number(response.headers.get('content-length'))
  if (declared > max) throw tooLong(declared)
  const chunks: Uint8Array[] = []
  let read = 0
  for await (const chunk of response.body ?? []) {
    read += chunk.length
    if (read > max) throw tooLong(read)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

/** The tar of a gzipped `archive`, refused once it passes `max` bytes. */
function gunzip(archive: Uint8Array, max: number) {
  try {
    return gunzipSync(archive, { maxOutputLength: max })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ERR_BUFFER_TOO_LARGE') throw error
    throw new Error(`the archive unpacks to more than ${max} bytes`, { cause: error })
  }
}

/** The data files and `data/LICENSE.md` of a gzipped tar archive, read in memory: the archive is untrusted, so nothing is extracted or run. */
function readArchive(archive: Uint8Array, limits: ArchiveLimits): SourceFiles {
  const tar = gunzip(archive, limits.unpacked)
  const files = { projectiles: new Map<string, string>(), propellants: new Map<string, string>() }
  let license: string | undefined
  let longPath: string | undefined
  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512)
    if (header.every((b) => b === 0)) break
    const size = Number.parseInt(field(header, 124, 12).trim() || '0', 8)
    const data = tar.subarray(at + 512, at + 512 + size)
    at += 512 + Math.ceil(size / 512) * 512
    const type = String.fromCharCode(header[156] ?? 0)
    if (type === 'x') {
      longPath = paxPath(data)
      continue
    }
    const prefix = field(header, 345, 155)
    const name = field(header, 0, 100)
    const path = longPath ?? (prefix ? `${prefix}/${name}` : name)
    longPath = undefined
    if (type !== '0' && type !== '\0') continue
    const text = () => {
      if (size > limits.file) throw new Error(`${path}: ${size} bytes, more than ${limits.file}`)
      return new TextDecoder('utf-8', { fatal: true }).decode(data)
    }
    const match = dataFile.exec(path)
    if (match?.[1] === 'projectiles' || match?.[1] === 'propellants')
      files[match[1]].set(match[2] ?? '', text())
    else if (licenseFile.test(path)) license = text()
  }
  if (license === undefined) throw new Error('the archive holds no data/LICENSE.md')
  return { ...files, license }
}

/** Downloads the source repository at `commit` and returns its data files. */
export async function fetchSource(
  commit: string,
  fetcher: typeof fetch = fetch,
  limits: ArchiveLimits = archiveLimits,
) {
  const url = `https://codeload.github.com/${repository}/tar.gz/${commit}`
  const response = await get(url, fetcher)
  return readArchive(await readBody(url, response, limits.download), limits)
}

const commitResponse = z.object({
  sha: z.string(),
  commit: z.object({ committer: z.object({ date: z.iso.datetime() }) }),
})

/** The full id of `commit` and the date (UTC, ISO 8601) its committer gave it, from the GitHub API. */
export async function commitInfo(commit: string, fetcher: typeof fetch = fetch) {
  const response = await get(
    `https://api.github.com/repos/${repository}/commits/${commit}`,
    fetcher,
  )
  const { sha, commit: c } = commitResponse.parse(await response.json())
  return { commit: sha, committed: c.committer.date.slice(0, 10) }
}
