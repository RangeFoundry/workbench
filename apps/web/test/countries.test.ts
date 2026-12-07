import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { countryOf, parseCountries } from '../src/lib/countries.ts'
import { defined } from './defined.ts'

const formerStates = new Set(['ussr', 'serbie and montenegro'])

const dir = new URL('../../../packages/catalog/records/cartridges/', import.meta.url)

describe('parseCountries', () => {
  it('split several and give their codes', () => {
    expect(parseCountries('Italy, Germany')).toEqual([
      { name: 'Italy', code: 'IT' },
      { name: 'Germany', code: 'DE' },
    ])
    // the records print some names in sentence case; each word starts upper case for display
    expect(parseCountries('United states')).toEqual([{ name: 'United States', code: 'US' }])
    expect(defined(parseCountries('Czech republic')[0]).name).toBe('Czech Republic')
    expect(defined(parseCountries('USSR')[0]).name).toBe('USSR')
    expect(defined(parseCountries('Serbie and Montenegro')[0]).name).toBe('Serbie and Montenegro')
    // a record that prints the code shows the country's name
    expect(parseCountries('US, IT')).toEqual([
      { name: 'United States', code: 'US' },
      { name: 'Italy', code: 'IT' },
    ])
  })

  it('give every country of the cartridge records a code or list it as a former state', () => {
    const names = new Set<string>()
    for (const f of readdirSync(dir)) {
      const { country } = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as {
        country?: string | undefined
      }
      if (country) for (const c of country.split(',')) names.add(c.trim())
    }
    expect(names.size).toBeGreaterThan(20)
    for (const name of names) {
      const { code } = defined(parseCountries(name)[0])
      // former states have no current code
      expect(code !== undefined || formerStates.has(name.toLowerCase()), name).toBe(true)
    }
  })
})

describe('countryOf', () => {
  it('names the country of an ISO code, with the code of its flag', () => {
    expect(countryOf('FI')).toEqual({ name: 'Finland', code: 'FI' })
    expect(countryOf('AU')).toEqual({ name: 'Australia', code: 'AU' })
    expect(countryOf('GB').name).toBe('United Kingdom')
  })

  // one code of its own, so the test runs while no bullet or powder record names a country
  const codes = new Set(['US'])
  for (const kind of ['bullets', 'powders']) {
    const dir = new URL(`../../../packages/catalog/records/${kind}/`, import.meta.url)
    for (const f of readdirSync(dir)) {
      const { country } = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as {
        country?: string | undefined
      }
      if (country) codes.add(country)
    }
  }
  it('names every country code of the bullet and powder records', () => {
    for (const code of codes) {
      expect(countryOf(code).name, code).not.toBe(code)
    }
  })
})
