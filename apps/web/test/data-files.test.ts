import 'fake-indexeddb/auto'
import type { EmbeddedFile, UserRecord } from '@rangefoundry/schema'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { linguiOf } from '../src/i18n/lingui.ts'
import { english } from '../src/i18n/translate.ts'
import { commitImport, exportNotes, type ImportChoice, type ImportFile, readImport } from '../src/lib/data-files.ts'
import { exportAllText, validRecords } from '../src/lib/user-data.ts'
import type { Worded } from '../src/lib/wording.ts'
import {
  putInvalid,
  putPhoto,
  putRecords,
  storedPhoto,
  storedPhotoKeys,
  storedRecords,
} from '../src/platform/user-store.ts'
import { deleteUserDb } from './user-db-reset.ts'

const saved = '2026-10-13T10:00:00.000Z'
const bullet = (id: string, name: string): UserRecord => ({
  kind: 'bullet',
  id,
  name,
  saved,
  data: {
    origin: 'user',
    manufacturer: 'catalogue:example-a',
    overrides: {
      name: '168 gr',
      diameter: { value: 7.82 },
      mass: { value: 10.8862 },
      base: { type: 'boat-tail' },
      ogive: { form: 'tangent' },
    },
  },
})
const a = bullet('9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', 'A')
const b = bullet('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', 'B')
const c = bullet('2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e', 'C')
const bad = { kind: 'bulletDesign', id: 'old-1', name: 'Old', saved, data: 'not an object' }

beforeEach(deleteUserDb)

function file(name: string, records: UserRecord[], raw: unknown[] = []): ImportFile {
  const exported = exportAllText(records, [], validRecords(raw).invalid)
  if (!exported.ok) throw new Error(exported.reason)
  const bytes = new TextEncoder().encode(exported.text)
  return { name, read: async () => bytes }
}

const noRefs = async (_: UserRecord[]): Promise<Worded | undefined> => undefined

/** The report of an import that wrote. */
async function imported(...args: Parameters<typeof commitImport>) {
  const done = await commitImport(...args)
  if ('changed' in done) throw new Error('The store changed since the preview.')
  return done.report
}

/** Reads `files`, then writes them as `choice` says. */
async function run(files: ImportFile[], choice: ImportChoice = { replace: false, changed: false }, refs = noRefs) {
  const io = { onStored: vi.fn(), noteStorage: vi.fn(), refs }
  const preview = await readImport(files)
  return { io, preview, report: await imported(preview, choice, io) }
}

const ids = async () => (await storedRecords()).records.map((r) => r.id).sort()

it('stores two files and reports their records once', async () => {
  const { io, report } = await run([file('one.json', [a]), file('two.json', [b], [bad])])
  expect(io.onStored).toHaveBeenCalledOnce()
  expect(report).toMatchObject({ added: 2, replaced: 0, equal: 0, deleted: 0, kept: [], taken: { bullet: 2 } })
  expect(report.invalid).toEqual({ added: 1, kept: 0, unstorable: 0 })
})

it('writes nothing until the preview is imported, and counts each kind against the browser', async () => {
  await putRecords([a, { ...b, name: 'B old' }])
  const preview = await readImport([file('all.json', [a, b, c])])
  expect(await ids()).toEqual([b.id, a.id].sort())
  expect(preview.kinds).toEqual({ bullet: { file: 3, added: 1, equal: 1, changed: 1, blocked: 0 } })
})

it('skips a file that cannot be read with its reason and imports the others', async () => {
  const broken: ImportFile = { name: 'broken.json', read: () => Promise.reject(new Error('disk gone')) }
  const { report } = await run([file('three.json', [c]), broken])
  expect(report.skipped).toEqual([{ name: 'broken.json', reason: 'disk gone' }])
  expect(await ids()).toEqual([c.id])
})

it('merge keeps the browser copies that differ unless asked to replace them', async () => {
  await run([file('one.json', [a, b], [bad])])
  const again = file(
    'again.json',
    [
      { ...a, name: 'A2' },
      { ...b, name: 'B2' },
    ],
    [bad, { name: 'no id' }],
  )
  const kept = await run([again])
  expect(kept.report).toMatchObject({ added: 0, replaced: 0, equal: 0 })
  expect(kept.report.kept.map((r) => r.name)).toEqual(['A', 'B'])
  expect(kept.report.invalid).toEqual({ added: 0, kept: 1, unstorable: 1 })
  expect((await storedRecords()).records.map((r) => r.name).sort()).toEqual(['A', 'B'])

  const replaced = await run([again], { replace: false, changed: true })
  expect(replaced.report.replaced).toBe(2)
  expect((await storedRecords()).records.map((r) => r.name).sort()).toEqual(['A2', 'B2'])
})

it('imports a record once: equal again adds nothing, a repeated id with other content is left out', async () => {
  await run([file('one.json', [a])])
  const { preview, report } = await run([file('one.json', [a]), file('two.json', [{ ...c, id: a.id, name: 'C' }])])
  expect(preview.records).toHaveLength(1)
  expect(report).toMatchObject({ added: 0, equal: 1 })
  expect(report.repeated.map((r) => r.name)).toEqual(['C'])
})

it('notes the records that refer to what the browser lacks, once every file is stored', async () => {
  const d = bullet('3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f', 'D')
  const seen: string[][] = []
  const { report } = await run([file('d.json', [d])], undefined, (added) => {
    seen.push(added.map((r) => r.name))
    return Promise.resolve(() => 'D names a missing manufacturer.')
  })
  expect(seen).toEqual([['D']])
  expect(report.notes.map((n) => [n.name(english.t), n.note(english.t, linguiOf('en'))])).toContainEqual([
    'References',
    'D names a missing manufacturer.',
  ])
})

describe('a record another tab stores between the preview and the import', () => {
  const io = { noteStorage: vi.fn(), refs: noRefs }
  const names = async () => (await storedRecords()).records.map((r) => r.name).sort()

  it('Merge keeps it, also where the file has its id with other content', async () => {
    await putRecords([a])
    const preview = await readImport([file('all.json', [{ ...a, name: 'A2' }, b])])
    await putRecords([{ ...a, name: 'A other tab' }, { ...b, name: 'B other tab' }, c])
    const report = await imported(preview, { replace: false, changed: true }, io)
    expect(report).toMatchObject({ added: 0, replaced: 0 })
    expect(report.kept.map((r) => r.name)).toEqual(['A other tab', 'B other tab'])
    expect(await names()).toEqual(['A other tab', 'B other tab', 'C'])
  })

  it('Merge lands before or after a write the other tab starts with it, never between its plan and its write', async () => {
    const preview = await readImport([file('b.json', [b])])
    await Promise.all([
      imported(preview, { replace: false, changed: false }, io),
      putRecords([{ ...b, name: 'B other tab' }]),
    ])
    expect(await names()).toEqual(['B other tab'])
  })

  it('Replace all writes nothing and returns a fresh preview, which imports once confirmed', async () => {
    await putRecords([a])
    const preview = await readImport([file('b.json', [b])])
    expect(preview.gone.records).toBe(1)
    await putRecords([c])
    const done = await commitImport(preview, { replace: true }, io)
    expect(done).toMatchObject({ changed: { stored: 2, gone: { records: 2 } } })
    expect(await names()).toEqual(['A', 'C'])
    if (!('changed' in done)) throw new Error('Replace all wrote over a changed store.')
    expect(await imported(done.changed, { replace: true }, io)).toMatchObject({ added: 1, deleted: 2 })
    expect(await names()).toEqual(['B'])
  })
})

describe('a file with photos', () => {
  const sheet = (id: string, photo: string): UserRecord => ({
    kind: 'targetSheet',
    id,
    name: id,
    saved,
    data: { photo, references: [], targetRotation: 0, groups: [] },
  })
  const s1 = sheet('00000000-0000-4000-8000-000000007341', 'p1')
  const s2 = sheet('00000000-0000-4000-8000-000000007342', 'p2')
  const photo = (id: string): EmbeddedFile => ({ id, type: 'image/jpeg', data: 'AAAA' })

  function withPhotos(name: string, records: UserRecord[], photos: EmbeddedFile[]): ImportFile {
    const exported = exportAllText(records, photos)
    if (!exported.ok) throw new Error(exported.reason)
    const bytes = new TextEncoder().encode(exported.text)
    return { name, read: async () => bytes }
  }

  /** The browser's quota error on the second photo written, as a store that fills up gives. */
  function fullOnSecondPhoto() {
    const put = IDBObjectStore.prototype.put
    let photos = 0
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (this.name === 'files' && ++photos === 2) throw new DOMException('The quota is used up.', 'QuotaExceededError')
      return put.apply(this, args)
    })
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const file = () => withPhotos('sheets.json', [s1, s2, b], [photo('p1'), photo('p2')])

  it('stores none of its records and photos when the store fills up, and all once it has room', async () => {
    await putRecords([a])
    fullOnSecondPhoto()
    await expect(run([file()])).rejects.toThrow()
    expect(await ids()).toEqual([a.id])
    expect(await storedPhoto('p1')).toBeUndefined()

    vi.restoreAllMocks()
    await run([file()])
    expect(await ids()).toEqual([s1.id, s2.id, b.id, a.id].sort())
    expect((await storedPhoto('p1'))?.size).toBe(3)
    expect((await storedPhoto('p2'))?.size).toBe(3)
  })

  it('Replace all leaves the browser holding the file alone, and the photos the page shows', async () => {
    await putRecords([a, c, s2])
    await putPhoto('p2', new Blob(['old']))
    await putPhoto('shown', new Blob(['page']))
    await putPhoto('orphan', new Blob(['x']))
    const preview = await readImport([withPhotos('s1.json', [s1, b], [photo('p1')])], ['shown'])
    expect(preview.gone).toEqual({ records: 3, photos: 2 })
    const io = { onStored: vi.fn(), noteStorage: vi.fn(), refs: noRefs }
    const report = await imported(preview, { replace: true }, io, ['shown'])
    expect(await ids()).toEqual([s1.id, b.id].sort())
    expect((await storedPhotoKeys()).sort()).toEqual(['p1', 'shown'])
    expect(report).toMatchObject({ added: 2, deleted: 3 })
  })

  it('Replace all keeps the photo of an invalid sheet the file brings back', async () => {
    const badSheet = { ...s2, data: { photo: 'p2', groups: 'not a list' } }
    await putInvalid([badSheet])
    await putPhoto('p2', new Blob(['old']))
    const exported = exportAllText([b], [], validRecords([badSheet]).invalid)
    if (!exported.ok) throw new Error(exported.reason)
    const bytes = new TextEncoder().encode(exported.text)
    const preview = await readImport([{ name: 'bad.json', read: async () => bytes }])
    expect(preview.gone.photos).toBe(0)
    await commitImport(preview, { replace: true }, { noteStorage: vi.fn(), refs: noRefs })
    expect(await storedPhotoKeys()).toEqual(['p2'])
  })

  it('Merge that replaces a sheet drops its old photo, but never the one the page shows', async () => {
    await putRecords([s1, s2])
    await putPhoto('p1', new Blob(['one']))
    await putPhoto('p2', new Blob(['two']))
    const moved = [sheet(s1.id, 'n1'), sheet(s2.id, 'n2')]
    const preview = await readImport([withPhotos('new.json', moved, [photo('n1'), photo('n2')])])
    await commitImport(preview, { replace: false, changed: true }, { noteStorage: vi.fn(), refs: noRefs }, ['p2'])
    expect((await storedPhotoKeys()).sort()).toEqual(['n1', 'n2', 'p2'])
  })

  it('Replace all deletes nothing when the store fills up', async () => {
    await putRecords([a, c])
    fullOnSecondPhoto()
    const preview = await readImport([file()])
    const io = { onStored: vi.fn(), noteStorage: vi.fn(), refs: noRefs }
    await expect(commitImport(preview, { replace: true }, io)).rejects.toThrow()
    expect(await ids()).toEqual([a.id, c.id].sort())
  })
})

describe('exportNotes', () => {
  const sheet = (name: string, photo?: string) =>
    ({ kind: 'targetSheet', id: name, name, saved, data: { photo } }) as unknown as UserRecord
  const notes = (records: UserRecord[], invalid: number, left: string[]) =>
    exportNotes(records, validRecords(Array(invalid).fill(bad)).invalid, left, english.t, english.tn)

  it('says nothing for a whole export', () => {
    expect(notes([sheet('S', 'p1'), a], 0, [])).toBe('')
  })

  it('names the sheets whose photos were left out, never another kind', () => {
    expect(notes([sheet('S1', 'p1'), sheet('S2', 'p2'), sheet('S3'), a], 0, ['p1', 'p2'])).toBe(
      'Left out for the file size limit: the photos of S1, S2. Save on a sheet keeps its photo.',
    )
  })

  it('counts the invalid records first, singular and plural', () => {
    expect(notes([], 1, [])).toBe('1 invalid record is in it as stored.')
    expect(notes([sheet('S', 'p')], 2, ['p'])).toBe(
      '2 invalid records are in it as stored. Left out for the file size limit: the photos of S. Save on a sheet keeps its photo.',
    )
  })
})
