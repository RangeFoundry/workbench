import { I18nProvider } from '@lingui/react'
import type { Provenance, Source } from '@rangefoundry/schema'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { groupSources, RecordSourcesLink, Sources } from '../src/components/sources.tsx'
import { linguiOf } from '../src/i18n/lingui.ts'
import { dayText } from '../src/lib/dates.ts'
import { Providers } from './providers.tsx'

const hash = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

const sheet: Source = {
  title: 'Data sheet 2026',
  publisher: 'Example Bullets Inc.',
  url: 'https://example.com/sheet.pdf',
  license: 'LicenseRef-example-data',
  retrieved: '2026-05-01',
  sha256: hash,
}

const render = (source: Source) =>
  renderToStaticMarkup(
    <Providers>
      <Sources provenance={{ kind: 'published', sources: [source], note: 'Checked by hand.' }} />
    </Providers>,
  )

it('shows the title linked, the publisher, the edition, the retrieval day, the license and the terms, linked when they are a URL', () => {
  const linked = render({ ...sheet, edition: 'Stand 2026', terms: 'https://example.com/terms' })
  expect(linked).toContain('<a href="https://example.com/sheet.pdf">Data sheet 2026</a>')
  expect(linked).toContain('<span>Example Bullets Inc.</span><span>Stand 2026</span>')
  expect(linked).toContain('<time dateTime="2026-05-01">1 May 2026</time>')
  expect(linked).toContain('>LicenseRef-example-data</td>')
  expect(linked).toContain('<a href="https://example.com/terms">Terms</a></td>')
  expect(linked).toContain(
    'Facts as Example Bullets Inc. publishes them. Example Bullets Inc. has not reviewed this record; its terms apply.',
  )
  expect(linked).toContain('Checked by hand.')
  expect(render({ ...sheet, terms: 'written permission, 2026-11-02' })).toContain(
    '>written permission, 2026-11-02</td>',
  )
})

const renderRecord = (provenance: Provenance) =>
  renderToStaticMarkup(
    <Providers>
      <Sources provenance={provenance} />
    </Providers>,
  )

const leadLine =
  'Facts as Example Powders publishes them. Example Powders has not reviewed this record; its terms apply.'
const workedLine =
  'Values of kind derived, computed or fitted are worked out by this project from the cited source'
const powderSheet: Source = {
  title: 'Powder sheet',
  publisher: 'Example Powders',
  url: 'https://example.com/powders.pdf',
  terms: 'https://example.com/terms',
  fields: ['bulkDensity'],
}

it('shows the Kind column and that the project works out the values when the record kind is derived and no source states one', () => {
  const html = renderRecord({ kind: 'derived', sources: [powderSheet] })
  expect(html).toMatch(/Source<\/th><th[^>]*>Kind<\/th>/)
  expect(html).toContain('>derived</td>')
  expect(html).toContain(`${leadLine} ${workedLine}`)
})

it("shows each source's own kind and that the project works out the values when one source is derived", () => {
  const html = renderRecord({
    kind: 'published',
    sources: [powderSheet, { ...powderSheet, page: '4', kind: 'derived', fields: ['country'] }],
  })
  expect(html).toContain('>Kind</th>')
  expect(html).toContain('>published</td>')
  expect(html).toContain('>derived</td>')
  expect(html).toContain(workedLine)
})

it('says the project works out fitted values from an open-license source, without the publisher line', () => {
  const html = renderRecord({
    kind: 'fitted',
    sources: [
      {
        title: 'Open drag table',
        publisher: 'Example Lab',
        terms: 'https://example.com/terms',
        origin: 'public',
        license: 'CC-BY-4.0',
      },
    ],
  })
  expect(html).toContain('>fitted</td>')
  expect(html).toContain(workedLine)
  expect(html).not.toContain('Facts as')
  const unlicensedPublic = renderRecord({
    kind: 'published',
    sources: [{ ...powderSheet, origin: 'public' }],
  })
  expect(unlicensedPublic).toContain(leadLine)
  const statedTerms = renderRecord({
    kind: 'published',
    sources: [
      {
        title: 'IPSC Rules',
        publisher: 'IPSC',
        origin: 'standard',
        terms: 'All rights reserved by the publisher.',
      },
    ],
  })
  expect(statedTerms).toContain(
    'Facts as IPSC publishes them. IPSC has not reviewed this record; its terms apply.',
  )
  const unlicensedStandard = renderRecord({
    kind: 'published',
    sources: [{ title: 'C.I.P. TDCC', publisher: 'C.I.P.', origin: 'standard' }],
  })
  expect(unlicensedStandard).toContain(
    'Facts as C.I.P. publishes them. C.I.P. has not reviewed this record; its terms apply.',
  )
  const derivedStandard = renderRecord({
    kind: 'derived',
    sources: [{ title: 'C.I.P. TDCC', publisher: 'C.I.P.', origin: 'standard' }],
  })
  expect(derivedStandard).not.toContain('Facts as')
  expect(derivedStandard).toContain(workedLine)
})

it('names each publisher and links its terms, without a Kind column or the second sentence for published values', () => {
  const html = renderRecord({ kind: 'published', sources: [powderSheet] })
  expect(html).toContain(leadLine)
  expect(html).toMatch(/<a href="https:\/\/example.com\/terms">Terms<\/a><\/td>/)
  expect(html).not.toContain('Kind')
  expect(html).not.toContain(workedLine)
  expect(
    renderRecord({
      kind: 'published',
      sources: [powderSheet, { ...powderSheet, publisher: 'Example Magazine', title: 'Test' }],
    }),
  ).toContain(
    'Facts as Example Powders and Example Magazine publish them. They have not reviewed this record; their terms apply.',
  )
})

it('shows 12 digits of the hash, copies the full hash and keeps the rest in the text for print', () => {
  expect(render(sheet)).toContain(
    `<code>0123456789ab<span class="hash-rest">${hash.slice(12)}</span></code>`,
  )
  expect(render(sheet)).toContain(`aria-label="Copy hash ${hash.slice(0, 12)}"`)
})

it("links a record's Sources panel in a new tab", () => {
  // A record id with a space, so the test covers URL encoding of the path segment.
  const recordId = 'a b'
  const html = renderToStaticMarkup(
    <I18nProvider i18n={linguiOf('en')}>
      <RecordSourcesLink kind="bullets" id={recordId} />
    </I18nProvider>,
  )
  expect(html).toBe(
    '<a target="_blank" rel="noopener" href="/bullets/a%20b/#record-sources">Sources<span class="visually-hidden"> in a new tab</span></a>',
  )
})

it('writes a day as day, month name and year, the same in every time zone', () => {
  const tz = process.env.TZ
  process.env.TZ = 'America/Los_Angeles'
  try {
    expect(dayText('2026-05-01')).toBe('1 May 2026')
    expect(dayText('2025-12-31')).toBe('31 December 2025')
  } finally {
    if (tz === undefined) delete process.env.TZ
    else process.env.TZ = tz
  }
  expect(dayText('2026-13-40')).toBe('2026-13-40')
  expect(dayText('May 2026')).toBe('May 2026')
})

it('is a table of source, retrieval day, license and the fields it covers, a column no source fills left out', () => {
  const html = render({ ...sheet, origin: 'manufacturer', fields: ['diameter', 'mass'] })
  expect(html).toMatch(
    /Source<\/th><th[^>]*>Origin<\/th><th[^>]*>Retrieved<\/th><th[^>]*>License<\/th><th[^>]*>Covers<\/th><\/tr>/,
  )
  expect(html).toContain('2 fields')
  // no kind: the keys humanized
  expect(html).toContain('Diameter, Mass')
  expect(render(sheet)).not.toContain('Origin')
  expect(render(sheet)).not.toContain('Covers')
  const both = renderToStaticMarkup(
    <Providers>
      <Sources
        provenance={{ kind: 'published', sources: [sheet, { title: 'Manual', fields: ['mass'] }] }}
      />
    </Providers>,
  )
  expect(both).toContain('>Covers</th>')
  expect(both).toContain('whole record')
  expect(both).toContain('1 field')
})

it("names the fields a source covers by the record kind's field labels, a key without one humanized", () => {
  const html = renderToStaticMarkup(
    <Providers>
      <Sources
        kind="powders"
        provenance={{
          kind: 'fitted',
          sources: [
            {
              title: 'Fit',
              fields: [
                'name',
                'grainForm',
                'listedCartridges',
                'interior',
                'temperatureSensitivity',
              ],
            },
          ],
        }}
      />
    </Providers>,
  )
  expect(html).toContain(
    'Name, Form, Listed by the manufacturer for, Model parameters, Temperature sensitivity',
  )
})

// below 48em the cells are blocks: WebKit keeps the table semantics only with explicit roles
it('gives every table element of the sources its ARIA role', () => {
  const tags = [...render(sheet).matchAll(/<(table|thead|tbody|tr|th|td)\b([^>]*)>/g)]
  expect(tags.length).toBeGreaterThan(6)
  for (const [tag, , attrs] of tags) expect(attrs, tag).toMatch(/ role="[a-z]+"/)
  expect(render(sheet)).toContain('scope="row" role="rowheader"')
})

it('groups the sources of one document: title, publisher, edition and hash once, a row per page', () => {
  const book = { ...sheet, title: 'Rule book', edition: '2025' }
  const html = renderToStaticMarkup(
    <Providers>
      <Sources
        provenance={{
          kind: 'published',
          sources: [
            { ...book, page: 'p. 39', fields: ['name'] },
            { title: 'Manual' },
            { ...book, page: 'p. 342', note: 'Stated for the section.' },
            { ...book, retrieved: undefined },
          ],
        }}
      />
    </Providers>,
  )
  expect(groupSources([book, { title: 'Manual' }, book]).map((g) => g.length)).toEqual([2, 1])
  expect(html.match(/>Rule book<\/a>/g)).toHaveLength(1)
  expect(html.match(/<code>/g)).toHaveLength(1)
  expect(html).toMatch(/class="[^"]*source-group/)
  // the head row spans the columns (source, retrieved, license, covers, note)
  expect(html).toMatch(/<td(?=[^>]*colSpan="5")(?=[^>]*source-document)/)
  // the pages in the order cited, each with its own values; the document's first place kept
  expect(html).toMatch(
    /Page p\. 39<\/th>[\s\S]*Page p\. 342<\/th>[\s\S]*No page stated<\/th>[\s\S]*Manual/,
  )
  expect(html).toContain('Stated for the section.')
  expect(html.match(/<tbody/g)).toHaveLength(2)
})
