import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { type DataSet, dataSet } from '@rangefoundry/schema'
import { z } from 'zod'
import {
  checkSet,
  idPrefixesOverlap,
  readSwitch,
} from '../../../../packages/catalog-files/src/records.ts'
import { readRecords } from '../../catalog/catalog-records.ts'
import { recordText } from '../record-text.ts'
import {
  type ConvertedSet,
  convert,
  type IdOf,
  type KeyKind,
  keyText,
  makerMap,
  projectileKey,
  propellantKey,
  type SourceCommit,
  type SourceKey,
  slugId,
} from './convert.ts'
import { dropRefusal, updateReport } from './diff.ts'
import { excludedKeys, exclusions } from './excluded.ts'
import { commitInfo, fetchSource } from './fetch.ts'
import { entryKey, keyKinds, type Ledger, ledger, updateLedger } from './ledger.ts'
import { parseSource, type SourceFiles } from './source-schema.ts'

const repository = join(import.meta.dirname, '..', '..', '..', '..')
const defaultOut = join(repository, 'packages', 'catalog', 'sets', 'chambersim-reloaded')

/** The committed maker map `makers.json`. */
export const readMakers = () =>
  makerMap.parse(JSON.parse(readFileSync(join(import.meta.dirname, 'makers.json'), 'utf8')))

/** The source files of a local copy of the source's `data/` folder. */
export function readDataFolder(dir: string): SourceFiles {
  const folder = (name: string) =>
    new Map(
      readdirSync(join(dir, name))
        .filter((f) => f.endsWith('.json'))
        .map((f) => [f, readFileSync(join(dir, name, f), 'utf8')]),
    )
  return {
    projectiles: folder('projectiles'),
    propellants: folder('propellants'),
    license: readFileSync(join(dir, 'LICENSE.md'), 'utf8'),
  }
}

/** The JSON of a file of the set folder `out`, or `fallback` when the file is missing. */
const readJson = (out: string, file: string, fallback: unknown): unknown =>
  existsSync(join(out, file)) ? JSON.parse(readFileSync(join(out, file), 'utf8')) : fallback

const recordFile = z.looseObject({ id: z.string() })
const namesMaker = z.object({ manufacturer: z.string() })

/** The record files of `kind` in the set folder `out`, by id. */
function readFiles(out: string, kind: ConvertedKind) {
  const dir = join(out, kind)
  const names = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []
  return new Map(
    names.map((f) => {
      const record = recordFile.parse(JSON.parse(readFileSync(join(dir, f), 'utf8')))
      return [record.id, record] as const
    }),
  )
}

type ConvertedKind = 'manufacturers' | KeyKind

/** The files of a set: its manifest, its source record and its records by kind. */
type SetFiles = Pick<ConvertedSet, 'set' | 'source'> &
  Record<ConvertedKind, readonly { id: string }[]>

/** Writes the set into `out`: `set.json`, its source record and one file per record, and deletes the record files of other ids, such as an excluded record's. */
export function writeSet(set: SetFiles, out: string) {
  const files: [string, unknown][] = [
    ['set.json', set.set],
    [`sources/${set.source.id}.json`, set.source],
    ...(['manufacturers', 'bullets', 'powders'] as const).flatMap((kind) =>
      set[kind].map((r): [string, unknown] => [`${kind}/${r.id}.json`, r]),
    ),
  ]
  for (const [path, json] of files) {
    mkdirSync(dirname(join(out, path)), { recursive: true })
    writeFileSync(join(out, path), recordText(json))
  }
  const written = new Set(files.map(([path]) => path))
  for (const kind of ['manufacturers', 'bullets', 'powders'] as const)
    for (const [id] of readFiles(out, kind))
      if (!written.has(`${kind}/${id}.json`)) rmSync(join(out, kind, `${id}.json`))
}

/** `set` with the retired records of `book` in their last files of `out`, marked at `at` when they left the source now, and the set's own manufacturers those records still name. */
function withRetired(set: ConvertedSet, book: Ledger, out: string): SetFiles {
  const at = { commit: set.set.commit, date: set.set.committed }
  const retired = (kind: KeyKind) => {
    const files = readFiles(out, kind)
    return book[kind]
      .filter((e) => e.retired)
      .map((e) => {
        const file = files.get(e.id)
        if (!file) throw new Error(`${kind}/${e.id}.json: missing, and ids.json retires it`)
        return file.retired === undefined ? { ...file, retired: at } : file
      })
  }
  const bullets = retired('bullets')
  const powders = retired('powders')
  const named = new Set([...bullets, ...powders].map((r) => namesMaker.parse(r).manufacturer))
  const converted = new Set(set.manufacturers.map((m) => m.id))
  const makers = [...readFiles(out, 'manufacturers').values()].filter(
    (m) => named.has(m.id) && !converted.has(m.id),
  )
  const sorted = (list: { id: string }[]) => list.toSorted((a, b) => (a.id < b.id ? -1 : 1))
  const all = {
    manufacturers: sorted([...set.manufacturers, ...makers]),
    bullets: sorted([...set.bullets, ...bullets]),
    powders: sorted([...set.powders, ...powders]),
  }
  return {
    ...set,
    set: { ...set.set, counts: { ...set.set.counts, manufacturers: all.manufacturers.length } },
    ...all,
  }
}

/** The error of a set that takes the id or the id prefix of a set the switch `sets.json` beside `out` lists as removed. */
function removedSetError(out: string, set: ConvertedSet['set']): string | undefined {
  const dir = dirname(out)
  if (!existsSync(join(dir, 'sets.json'))) return undefined
  const errors: string[] = []
  const gone = readSwitch(dir, errors).removed.find(
    (r) => r.id === set.id || idPrefixesOverlap(r.idPrefix, set.idPrefix),
  )
  if (errors.length > 0) return errors.join('\n')
  return gone && `the set ${set.id} takes the id or id prefix of the removed set ${gone.id}`
}

/** The flags of a run, or the usage error. */
function readFlags(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      commit: { type: 'string' },
      from: { type: 'string' },
      out: { type: 'string' },
      'accept-drop': { type: 'string' },
      rename: { type: 'string', multiple: true },
    },
  })
  const accepted = values['accept-drop']?.split(',') ?? []
  const renames = values.rename ?? []
  const kinds: readonly string[] = keyKinds
  if (values.from && !values.commit)
    return { error: '--from needs --commit <sha>, the commit the set will name for the folder' }
  if (!accepted.every((k) => kinds.includes(k)) || renames.some((r) => r.indexOf('=') < 1))
    return { error: '--accept-drop takes bullets, powders; --rename takes <old id>=<source key>' }
  const pair = (r: string, i = r.indexOf('=')): [string, string] => [r.slice(0, i), r.slice(i + 1)]
  return { ...values, accepted, renames: new Map(renames.map((r) => pair(r))) }
}

/** Updates the set folder `out` from `files` at `at`: ids, retired and excluded records, the report and the drop guard; returns the written set, or the exit code when nothing is written. */
function update(
  out: string,
  from: DataSet | undefined,
  at: SourceCommit,
  files: SourceFiles,
  flags: { accepted: string[]; renames: Map<string, string> },
): SetFiles | number {
  const data = parseSource(files)
  const makers = readMakers()
  const previous = ledger.parse(readJson(out, 'ids.json', { bullets: [], powders: [] }))
  const keys = (key: SourceKey) => ({ key, slugId: slugId(key, makers) })
  const {
    ledger: book,
    ids,
    events,
  } = updateLedger(
    previous,
    {
      bullets: data.projectiles.map((p) => keys(projectileKey(p))),
      powders: data.propellants.map((p) => keys(propellantKey(p))),
    },
    excludedKeys(exclusions.parse(readJson(out, 'excluded.json', []))),
    flags.renames,
    at.commit,
  )
  const idOf: IdOf = (kind, key) => {
    const id = ids[kind].get(keyText(key))
    if (id === undefined) throw new Error(`${kind} ${keyText(key)}: no id in the ledger`)
    return id
  }
  const current = {
    projectiles: data.projectiles.filter((p) => ids.bullets.has(keyText(projectileKey(p)))),
    propellants: data.propellants.filter((p) => ids.powders.has(keyText(propellantKey(p)))),
  }
  const converted = convert(current, at, makers, idOf)
  const removed = removedSetError(out, converted.set)
  if (removed) {
    console.error(removed)
    return 2
  }
  const changes = (kind: KeyKind) => ({
    events: events[kind],
    before: readFiles(out, kind),
    after: new Map<string, Record<string, unknown>>(converted[kind].map((r) => [r.id, r])),
    keys: new Map(book[kind].map((e) => [e.id, keyText(entryKey(e))])),
  })
  const report = updateReport(from?.commit, at.commit, {
    bullets: changes('bullets'),
    powders: changes('powders'),
  })
  console.log(report.text)
  const refusals = keyKinds.flatMap((kind) => {
    const was = previous[kind].filter((e) => !e.retired && !e.excluded).length
    const refusal = dropRefusal(kind, events[kind].retired.length, was)
    return refusal && !flags.accepted.includes(kind) ? [refusal] : []
  })
  if (refusals.length > 0) {
    for (const refusal of refusals) console.error(refusal)
    return 1
  }
  const set = withRetired(converted, book, out)
  writeSet(set, out)
  writeFileSync(join(out, 'ids.json'), recordText(book))
  // a rerun that changes nothing keeps the report of the last update
  if (report.changed || !existsSync(join(out, 'CHANGES.md')))
    writeFileSync(join(out, 'CHANGES.md'), report.text)
  return set
}

/** `data-set:chambersim [--commit <sha>] [--from <data folder> --commit <sha>] [--out <set folder>] [--accept-drop bullets,powders] [--rename <old id>=<maker / name[ / lot]>]...`: converts the source at the commit (default: the one in `set.json`), or the folder labeled with that commit, keeps the ids of `ids.json`, leaves out the keys of `excluded.json`, writes the set and the update report `CHANGES.md`, checks the set against the catalog and returns the exit code. */
export async function main(args: string[], cwd: string, fetcher: typeof fetch = fetch) {
  const flags = readFlags(args)
  if ('error' in flags) {
    console.error(flags.error)
    return 2
  }
  if (flags.from)
    console.warn(`${flags.from} is not checked against ${flags.commit}, which the set names`)
  const out = flags.out ? resolve(cwd, flags.out) : defaultOut
  const manifestPath = join(out, 'set.json')
  const manifest = existsSync(manifestPath)
    ? dataSet.parse(JSON.parse(readFileSync(manifestPath, 'utf8')))
    : undefined
  if (manifest && !existsSync(join(out, 'ids.json'))) {
    console.error(
      'set.json without ids.json: restore ids.json from the git history first, or ids may change',
    )
    return 2
  }
  const wanted = flags.commit ?? manifest?.commit
  if (!wanted) {
    console.error('no set.json in the set folder yet: pass --commit <sha>')
    return 2
  }
  // the date is asked for once per commit, then read from set.json
  const at =
    manifest?.commit === wanted
      ? { commit: manifest.commit, committed: manifest.committed }
      : await commitInfo(wanted, fetcher)
  const files = flags.from
    ? readDataFolder(resolve(cwd, flags.from))
    : await fetchSource(at.commit, fetcher)
  const set = update(out, manifest, at, files, flags)
  if (typeof set === 'number') return set
  const check = checkSet(out, readRecords().bundle)
  for (const error of check.errors) console.error(error)
  const { manufacturers, bullets, powders } = set.set.counts
  console.log(
    `${set.set.id} at ${at.commit} (${at.committed}): ${bullets} bullets, ${powders} powders, ${manufacturers} manufacturers; ${check.errors.length} errors`,
  )
  return check.errors.length > 0 ? 1 : 0
}

if (import.meta.main)
  process.exitCode = await main(process.argv.slice(2), process.env.INIT_CWD ?? process.cwd())
