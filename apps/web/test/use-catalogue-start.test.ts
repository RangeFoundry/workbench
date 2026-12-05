import { expect, it, vi } from 'vitest'

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  ...(await import('./fake-hooks.ts')).fakeHooks,
}))

const { renderHook } = await import('./fake-hooks.ts')
const { useCatalogueStart } = await import('../src/components/use-catalogue-start.ts')

const text = { id: 'x' }

it('drops an earlier start of the same record that resolves last', async () => {
  const loads: ((design: string) => void)[] = []
  const shown: string[] = []
  const setup = {
    load: () =>
      new Promise<string>((resolve) => {
        loads.push(resolve)
      }),
    loadingText: text,
    failText: text,
  }
  const { result } = renderHook(() =>
    useCatalogueStart(
      setup,
      () => {},
      (design) => shown.push(design),
    ),
  )
  const first = result.start('r1')
  const second = result.start('r1')
  loads[1]?.('second')
  await second
  loads[0]?.('first')
  await first
  expect(shown).toEqual(['second'])
})
