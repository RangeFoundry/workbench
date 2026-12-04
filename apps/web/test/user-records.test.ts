import { expect, it, vi } from 'vitest'

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  ...(await import('./fake-hooks.ts')).fakeHooks,
}))
const reads = vi.hoisted(
  () => [] as { resolve: (v: unknown) => void; reject: (e: unknown) => void }[],
)
vi.mock('../src/platform/user-store.ts', () => ({
  storedRecords: () =>
    new Promise((resolve, reject) => {
      reads.push({ resolve, reject })
    }),
  deleteRecords: () => Promise.resolve(),
}))
vi.mock('@lingui/react', async () => {
  const lingui = await import('../src/i18n/lingui.ts')
  return { useLingui: () => ({ i18n: lingui.linguiOf('en') }) }
})

const { renderHook } = await import('./fake-hooks.ts')
const { useUserRecords } = await import('../src/components/list-sources.tsx')

/** Lets the settled promises of the reads run their handlers. */
const settle = () => new Promise((r) => setTimeout(r))
const read = (i: number) => {
  const r = reads[i]
  if (!r) throw new Error(`no read ${i}`)
  return r
}

it('keeps a failed read of the store, and Retry reads again', async () => {
  const view = renderHook(() => useUserRecords())
  read(0).reject(new Error('The browser refused'))
  await settle()
  const [records, , answered, failed, retry] = view.rerender()
  expect([records, answered, failed]).toEqual([[], false, 'The browser refused'])
  retry()
  expect(view.rerender()[3]).toBeUndefined()
  expect(reads).toHaveLength(2)
  const record = { kind: 'powder', id: 'p1', name: 'P1' }
  read(1).resolve({ records: [record], invalid: [] })
  await settle()
  const [after, , readAfter, failedAfter] = view.rerender()
  expect([after, readAfter, failedAfter]).toEqual([[record], true, undefined])
})
