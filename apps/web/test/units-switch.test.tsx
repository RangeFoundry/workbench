// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { UnitsProvider, useUnits } from '../src/components/units-settings.tsx'
import { UnitsSwitch } from '../src/components/units-switch.tsx'
import { Providers } from './providers.tsx'

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
})

function Probe() {
  const { choice, system } = useUnits()
  return (
    <output data-preset={choice.preset} data-charge={system.charge.symbol} data-velocity={system.velocity.symbol}>
      {JSON.stringify(choice)}
    </output>
  )
}

describe('UnitsSwitch', () => {
  it('preserves per-quantity overrides when switching between Metric and US', async () => {
    localStorage.setItem('units', JSON.stringify({ preset: 'metric-grains', overrides: { charge: 'g', length: 'in' } }))
    const box = document.createElement('div')
    document.body.append(box)
    const root = createRoot(box)
    await act(async () => {
      root.render(
        <Providers>
          <UnitsProvider>
            <UnitsSwitch />
            <Probe />
          </UnitsProvider>
        </Providers>,
      )
    })

    const output = () => box.querySelector('output')
    const click = async (name: 'Metric' | 'US') => {
      const input = [...box.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent === name)
      if (!input) throw new Error(`missing ${name} radio`)
      await act(async () => {
        input.click()
      })
    }

    expect(output()?.dataset).toMatchObject({ preset: 'metric-grains', charge: 'g', velocity: 'm/s' })

    await click('US')
    expect(output()?.dataset).toMatchObject({ preset: 'us', charge: 'g', velocity: 'ft/s' })
    expect(JSON.parse(output()?.textContent ?? '')).toEqual({ preset: 'us', overrides: { charge: 'g' } })
    expect(JSON.parse(localStorage.getItem('units') ?? '')).toEqual({ preset: 'us', overrides: { charge: 'g' } })
    expect(JSON.parse(localStorage.getItem('units-custom') ?? '')).toEqual({
      preset: 'metric-grains',
      overrides: { charge: 'g', length: 'in' },
    })

    await click('Metric')
    expect(output()?.dataset).toMatchObject({ preset: 'metric-grains', charge: 'g', velocity: 'm/s' })
    expect(JSON.parse(output()?.textContent ?? '')).toEqual({
      preset: 'metric-grains',
      overrides: { charge: 'g' },
    })

    act(() => root.unmount())
  })
})
