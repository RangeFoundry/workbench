import { afterEach, describe, expect, it, vi } from 'vitest'
import { changeDraftLoad, dropAdopted, gatherDrafts, removeDraftTab, renewDraftKey } from '../src/lib/load-draft.ts'

const tab = (name: string, charge: number, file: Record<string, unknown> = {}) => ({
  name,
  data: { origin: 'user', cartridge: 'catalogue:308-win', charge: { value: charge } },
  file,
  changed: true,
})
const text = (tabs: unknown[], active = 0) => JSON.stringify({ tabs, active })

// the shared draft as the workbench wrote it before drafts were kept per tab
const before = JSON.stringify({
  tabs: [
    {
      name: '308 ladder',
      custom: '308 ladder',
      data: {
        origin: 'user',
        cartridge: 'catalogue:308-win',
        charge: { value: 2.85 },
        analysis: { ladder: { stepCount: 5, step: 0.05, direction: 'around' } },
      },
      file: {
        id: '00000000-0000-4000-8000-000000000001',
        known: '2026-12-01T10:00:00.000Z',
        saved: { file: '308 ladder (browser)', json: '{}' },
      },
      changed: true,
    },
  ],
  active: 0,
})

describe('gatherDrafts', () => {
  it('opens the shared draft of earlier versions as it was, and takes it over', () => {
    expect(gatherDrafts([['loadDraft', before]], 'loadDraft.a', new Set(['loadDraft']))).toEqual({
      draft: {
        tabs: [
          {
            name: '308 ladder',
            custom: '308 ladder',
            data: {
              origin: 'user',
              cartridge: 'catalogue:308-win',
              charge: { value: 2.85 },
              analysis: { ladder: { stepCount: 5, step: 0.05, direction: 'around' } },
            },
            file: {
              id: '00000000-0000-4000-8000-000000000001',
              known: '2026-12-01T10:00:00.000Z',
              saved: { file: '308 ladder (browser)', json: '{}' },
              initial: undefined,
            },
            changed: true,
          },
        ],
        active: 0,
      },
      adopted: [['loadDraft', before]],
      ownKept: false,
    })
  })

  it("opens this tab's draft first, then those of closed tabs, and leaves open tabs' drafts alone", () => {
    const closed = text([tab('B', 2.9)])
    const { draft, adopted } = gatherDrafts(
      [
        ['loadDraft.closed', closed],
        ['loadDraft.open', text([tab('C', 3.0)])],
        ['loadDraft.mine', text([tab('X', 2.7), tab('A', 2.8)], 1)],
        ['loadDraftTab', 'mine'],
      ],
      'loadDraft.mine',
      new Set(['loadDraft.closed']),
    )
    expect(draft?.tabs.map((t) => t.name)).toEqual(['X', 'A', 'B'])
    expect(draft?.active).toBe(1)
    expect(adopted).toEqual([['loadDraft.closed', closed]])
  })

  it('shows the draft a closed tab showed when this tab has none', () => {
    const { draft } = gatherDrafts(
      [['loadDraft.closed', text([tab('B', 2.9), tab('D', 3.1)], 1)]],
      'loadDraft.mine',
      new Set(['loadDraft.closed']),
    )
    expect(draft?.active).toBe(1)
  })

  it('keeps a damaged draft, or one with a tab this version cannot read, stored and opens nothing of it', () => {
    const unreadable = text([tab('B', 2.9), { ...tab('C', 3.0), data: { origin: 'later' } }])
    expect(
      gatherDrafts(
        [
          ['loadDraft.closed', '{"tabs":'],
          ['loadDraft.later', unreadable],
          ['loadDraft', 'null'],
        ],
        'loadDraft.mine',
        new Set(['loadDraft.closed', 'loadDraft.later']),
      ),
    ).toEqual({ draft: undefined, adopted: [], ownKept: false })
  })

  it("keeps this tab's own draft stored and unopened when it holds a tab this version cannot read", () => {
    const later = text([tab('A', 2.8), { ...tab('C', 3.0), data: { origin: 'later' } }])
    expect(gatherDrafts([['loadDraft.mine', later]], 'loadDraft.mine', new Set())).toEqual({
      draft: undefined,
      adopted: [],
      ownKept: true,
    })
  })

  it('keeps a second draft of one saved load as unsaved work of its own', () => {
    const file = { id: '00000000-0000-4000-8000-000000000002', saved: { file: 'L', json: '{}' } }
    const { draft } = gatherDrafts(
      [
        ['loadDraft.mine', text([tab('A', 2.8, file)])],
        ['loadDraft.closed', text([tab('A', 2.9, file)])],
      ],
      'loadDraft.mine',
      new Set(['loadDraft.closed']),
    )
    expect(draft?.tabs.map((t) => [t.data.charge?.value, t.file])).toEqual([
      [2.8, { id: file.id, saved: file.saved, known: undefined, initial: undefined }],
      [2.9, { initial: '' }],
    ])
  })
})

afterEach(() => vi.unstubAllGlobals())

it('removes a taken-over draft only while it holds the text read, so a later write by an earlier version stays', () => {
  const stored = new Map([
    ['loadDraft', 'written again'],
    ['loadDraft.closed', 'read'],
  ])
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    removeItem: (k: string) => stored.delete(k),
  })
  dropAdopted([
    ['loadDraft', 'read'],
    ['loadDraft.closed', 'read'],
  ])
  expect([...stored]).toEqual([['loadDraft', 'written again']])
})

it('without Web Locks a tab whose shared draft it cannot read takes no key, so that draft stays', async () => {
  vi.stubGlobal('navigator', {})
  expect(await renewDraftKey()).toBe('')
})

it('Range mode leaves a draft that an earlier version wrote while its copy was stored', async () => {
  const stored = new Map([['loadDraft', text([tab('A', 2.8)])]])
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v),
    removeItem: (k: string) => stored.delete(k),
  })
  vi.stubGlobal('navigator', {
    locks: {
      request: (_: string, __: unknown, f: (lock: object) => unknown) => Promise.resolve(f({})),
    },
  })
  const read = stored.get('loadDraft') ?? ''
  const later = text([tab('A', 2.9)])
  const removed = await removeDraftTab(
    { key: 'loadDraft', text: read, index: 0, tab: tab('A', 2.8) as never },
    async () => void stored.set('loadDraft', later),
  )
  expect([removed, stored.get('loadDraft')]).toEqual([false, later])
})

it("Range mode writes a step's shots into one tab of this tab's draft and keeps the rest as written", () => {
  const stored = new Map([
    ['loadDraft.a', JSON.stringify({ tabs: [tab('A', 2.8), { ...tab('B', 2.9), later: 1 }], active: 1 })],
  ])
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v),
  })
  const records = [{ kind: 'charge' as const, value: 2.9, strings: [{ shots: [{ velocity: { value: 851 } }] }] }]
  changeDraftLoad('loadDraft.a', 1, (l) => ({ ...l, ladderRecords: records }))
  expect(JSON.parse(stored.get('loadDraft.a') ?? '')).toEqual({
    tabs: [tab('A', 2.8), { ...tab('B', 2.9), later: 1, data: { ...tab('B', 2.9).data, ladderRecords: records } }],
    active: 1,
  })
  const before = stored.get('loadDraft.a')
  expect(() => changeDraftLoad('loadDraft.a', 2, (l) => l)).toThrow('no longer open')
  expect(stored.get('loadDraft.a')).toBe(before)
})
