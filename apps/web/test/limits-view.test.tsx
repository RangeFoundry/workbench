import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { LimitsView } from '../src/components/workbench-readouts.tsx'
import type { InteriorResponse } from '../src/lib/api-types.ts'
import { Providers } from './providers.tsx'

const body = {
  limits: [
    {
      cartridge: '308-win',
      revised: '2008-09-23',
      symbol: 'Pmax',
      method: null,
      pressure: 415e6,
      compared: false,
      reason: 'noValue',
    },
  ],
} as InteriorResponse

it('labels every limit cell with its column header, for the phone card layout', () => {
  const html = renderToStaticMarkup(
    <Providers>
      <LimitsView body={body} />
    </Providers>,
  )
  const headers = [...html.matchAll(/<th\b[^>]*scope="col"[^>]*role="columnheader"[^>]*>([^<]*)<\/th>/g)].map(
    (m) => m[1],
  )
  const labels = [...html.matchAll(/<td\b[^>]*data-label="([^"]*)"/g)].map((m) => m[1])
  expect(headers).toHaveLength(7)
  expect(labels).toEqual(headers)
  expect(html).toMatch(
    /<td\b[^>]*data-label="Value"[^>]*role="cell"[^>]*class="[^"]*\bnum\b[^"]*"[^>]*>4150 bar \(\d+ psi\)<\/td>/,
  )
})

const resolved = {
  ...body,
  resolved: {
    cartridge: {
      id: '308-win',
      name: '.308 Win.',
      provenance: { kind: 'published', sources: [{ title: 'Tables of Dimensions' }] },
    },
  },
} as InteriorResponse

const render = (printed: boolean) =>
  renderToStaticMarkup(
    <Providers>
      <LimitsView body={resolved} printed={printed} />
    </Providers>,
  )

it("links the cartridge record's sources on screen, in one short line", () => {
  const html = render(false)
  expect(html).toContain('Source: C.I.P. TDCC')
  expect(html).toContain('href="/cartridges/308-win/#record-sources"')
  expect(html).not.toContain('Tables of Dimensions')
  expect(html).not.toContain('<h3')
})

it('names the cartridge record on paper, without a link', () => {
  const html = render(true)
  expect(html).toContain('Pressure limits: C.I.P. TDCC, cartridge record .308 Win.')
  expect(html).not.toContain('record-sources')
})
