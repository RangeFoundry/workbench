import { I18nProvider } from '@lingui/react'
import { MantineProvider } from '@mantine/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { NumberField } from '../src/components/number-field.tsx'
import { linguiOf } from '../src/i18n/lingui.ts'
import { setShownLanguage } from '../src/i18n/shown.ts'
import type { FieldSpec } from '../src/lib/field-spec.ts'
import { presetUnits } from '../src/lib/units.ts'

const system = presetUnits('metric-grams')

const field = (spec: Omit<FieldSpec, 'key' | 'label'>, text: string) =>
  renderToStaticMarkup(
    <I18nProvider i18n={linguiOf('en')}>
      <MantineProvider>
        <NumberField
          spec={{ key: 'x', label: { id: 'test.value', message: 'Value' }, ...spec }}
          system={system}
          value={{ text, si: Number(text) }}
          onChange={() => {}}
          unit="none"
        />
      </MantineProvider>
    </I18nProvider>,
  )

const inputOf = (html: string) => /<input[^>]*>/.exec(html)?.[0] ?? ''

afterEach(() => setShownLanguage('en'))

describe('a number field under English', () => {
  it('is a text input with the full keyboard for a signed quantity and shows the point', () => {
    // a native number input would show the browser's decimal mark ("12,5" in a German browser)
    const input = inputOf(field({ quantity: 'temperature' }, '12.5'))
    expect(input).not.toContain('type="number"')
    expect(input).not.toContain('inputMode')
    expect(input).toContain('value="12.5"')
  })

  it('is a text input that shows the point for an unsigned quantity', () => {
    expect(inputOf(field({ quantity: 'mass', min: 0 }, '2.5'))).toContain('value="2.5"')
  })
})

describe('a number field under German', () => {
  it('shows the decimal comma of the canonical text in a text input that takes both marks', () => {
    setShownLanguage('de')
    const unsigned = inputOf(field({ quantity: 'mass', min: 0 }, '2.5'))
    expect(unsigned).toContain('value="2,5"')
    expect(unsigned).not.toContain('type="number"')
    expect(unsigned).toContain('inputMode="decimal"')
    // a signed quantity is no native number input, which could not show the comma
    const signed = inputOf(field({ quantity: 'temperature' }, '-12.5'))
    expect(signed).toContain('value="-12,5"')
    expect(signed).not.toContain('type="number"')
    expect(signed).not.toContain('inputMode')
  })

  it('shows a twist with the comma', () => {
    setShownLanguage('de')
    expect(inputOf(field({ quantity: 'twist' }, '1:8.5'))).toContain('value="1:8,5"')
  })

  it('shows an integer unchanged', () => {
    setShownLanguage('de')
    expect(inputOf(field({ quantity: 'range', min: 0 }, '100'))).toContain('value="100"')
  })
})

describe('the description of a flagged field', () => {
  const described = (flag: { kind: 'exceeded' | 'record'; text: string }) => {
    const html = renderToStaticMarkup(
      <I18nProvider i18n={linguiOf('en')}>
        <MantineProvider>
          <NumberField
            spec={{
              key: 'x',
              label: { id: 'test.value', message: 'Value' },
              quantity: 'mass',
              min: 0,
              help: { id: 'test.aLongHelp', message: 'A long help.' },
            }}
            system={system}
            value={{ text: '2', si: 2 }}
            onChange={() => {}}
            unit="none"
            flag={flag}
          />
        </MantineProvider>
      </I18nProvider>,
    )
    return /<p[^>]*>([^<]*)<\/p>/.exec(html)?.[1]
  }

  it('says an error first, so the two-line help line cannot hide it', () => {
    expect(described({ kind: 'exceeded', text: 'Above the limit.' })).toBe(
      'Above the limit. A long help.',
    )
    expect(described({ kind: 'record', text: 'From the record.' })).toBe(
      'A long help. From the record.',
    )
  })
})
