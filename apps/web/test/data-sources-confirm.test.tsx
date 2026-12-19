// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { DataSourcesForm } from '../src/components/data-sources-settings.tsx'
import { Providers } from './providers.tsx'

const answer = vi.hoisted(() => ({ value: false, asked: [] as string[] }))
vi.mock('../src/components/confirm.tsx', () => ({
  confirmDialog: async (ask: { title: string }) => {
    answer.asked.push(ask.title)
    return answer.value
  },
}))

vi.mock('../src/lib/data-file.ts', () => ({ dataFile: async () => undefined }))

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
  answer.asked = []
})

const set = { id: 'demo', title: 'Demo database', label: 'DEMO', idPrefix: 'demo', excluded: [] }

async function turnOn(index: number) {
  const box = document.createElement('div')
  document.body.append(box)
  await act(async () => {
    createRoot(box).render(
      <Providers>
        <DataSourcesForm listed={[set]} />
      </Providers>,
    )
  })
  const input = box.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[index]
  if (!input) throw new Error('missing switch')
  await act(async () => {
    input.click()
  })
}

describe('the opt-in switches of the data settings', () => {
  it.each([
    ['low-confidence data', 0, 'showLowConfidence', 'true'],
    ['a data set', 1, 'dataSets', '["demo"]'],
  ])('%s: Cancel leaves it off, Confirm turns it on and stores it', async (_name, index, key, stored) => {
    answer.value = false
    await turnOn(index)
    expect(answer.asked).toHaveLength(1)
    expect(localStorage.getItem(key)).toBeNull()
    document.body.innerHTML = ''
    answer.value = true
    await turnOn(index)
    expect(localStorage.getItem(key)).toBe(stored)
  })
})
