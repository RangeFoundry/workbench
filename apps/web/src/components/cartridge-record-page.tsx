import { useLingui } from '@lingui/react'
import { recordFigures } from '@rangefoundry/svg-drawings/cartridge'
import { useEffect, useState } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import { apiFetch } from '../lib/api-fetch.ts'
import type { CartridgeDetail } from '../lib/api-types.ts'
import {
  combinedRows,
  dimensionStripValues,
  inReadingOrder,
  pressureStripNote,
  pressureStripValues,
  variantMatrix,
} from '../lib/cartridge-record.ts'
import { drawable } from '../lib/cartridge-sheet.ts'
import { recordConfidence } from '../lib/confidence.ts'
import { parseCountries } from '../lib/countries.ts'
import { workbenchHref } from '../lib/query.ts'
import { methodWording } from '../lib/record-values.ts'
import { verbatim } from '../lib/wording.ts'
import englishMessages from '../locales/en/components/cartridge-record-page.json' with {
  type: 'json',
}
import { ByLengthUnit } from './by-length-unit.tsx'
import { CartridgeBullets } from './cartridge-bullets.tsx'
import { CartridgeDrawing } from './cartridge-drawing.tsx'
import {
  CartridgeSides,
  RecordFacts,
  RecordScope,
  StandardFacts,
  VariantMatrix,
  VariantSelect,
} from './cartridge-record.tsx'
import { Noted } from './field-table.tsx'
import { Panel } from './panel.tsx'
import { RecordPage } from './record-page.tsx'
import { RecordView } from './record-view.tsx'
import { GapBadge, StandardBadge } from './standard-badge.tsx'

loadEnglish(englishMessages)

function RecordBadges({ aliases, gap }: { aliases: string[]; gap: boolean }) {
  const { i18n } = useLingui()
  return (
    <>
      <StandardBadge label="CIP" />
      {gap && <GapBadge />}
      {aliases.length > 0 && (
        <Noted
          inline
          className="record-badge record-aliases"
          value={aliases.join(', ')}
          notes={[
            i18n._({
              id: 'cartridgeRecord.alsoPrintedAs',
              message: 'Also printed as: {aliases}',
              values: { aliases: aliases.join(', ') },
            }),
          ]}
        />
      )}
    </>
  )
}

/** How many bullets fit the cartridge by the CIP rule (`GET /bullets?cartridge`), read once the page is drawn. */
function useFittingBullets(id: string) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const read = new AbortController()
    apiFetch(`bullets?cartridge=${encodeURIComponent(id)}&limit=1`, { signal: read.signal })
      .then((res) => (res.ok ? res.json() : undefined))
      .then((list: { total: number } | undefined) => setCount(list?.total ?? 0))
      // the link is an extra: without the catalogue the page shows no count
      .catch(() => {})
    return () => read.abort()
  }, [id])
  return count
}

/** The page content of one cartridge record. */
export function Cartridge({ c }: { c: CartridgeDetail }) {
  const { i18n } = useLingui()
  const sheet = drawable(c)
  const list = recordFigures(sheet)
  const rows = inReadingOrder(combinedRows(c, list, i18n))
  const matrix = variantMatrix(c, i18n)
  const facts = [...pressureStripValues(c), ...dimensionStripValues(c)]
  const aliases = c.aliases ?? []
  const date = c.revised ?? c.published
  // a record without values: nothing to switch, draw or design
  const gap = c.values.length === 0
  // each side in the Settings length unit
  const drawing = (side: 'cartridge' | 'chamber', variant?: string) => (
    <ByLengthUnit
      mm={<CartridgeDrawing spec={sheet} list={list} side={side} variant={variant} />}
      inch={<CartridgeDrawing spec={sheet} list={list} side={side} variant={variant} unit="in" />}
    />
  )
  const bullets = useFittingBullets(c.id)
  const pairs = (matrix.variants.length ? matrix.variants : [undefined]).map((variant) => ({
    variant,
    cartridge: drawing('cartridge', variant),
    chamber: drawing('chamber', variant),
  }))
  return (
    <RecordScope variants={matrix.variants}>
      <RecordPage
        className={matrix.rows.length > 0 ? 'cartridge-record has-variants' : 'cartridge-record'}
        title={c.name}
        badges={[verbatim('CIP'), ...aliases.map(verbatim)]}
        badgeNodes={<RecordBadges aliases={aliases} gap={gap} />}
        workbench={workbenchHref('cartridge', c.id)}
        design={gap ? undefined : `/cartridges/designer?from=${encodeURIComponent(c.id)}`}
        provenance={c.provenance}
        sourceFacts={
          <StandardFacts
            table={c.table}
            date={{
              label: c.revised
                ? /*i18n*/ { id: 'cartridgeRecord.revised', message: 'Revised' }
                : /*i18n*/ { id: 'cartridgeRecord.published', message: 'Published' },
              value: date,
            }}
            countries={c.country ? parseCountries(c.country) : undefined}
            method={c.pressureMethod && methodWording(c.pressureMethod)}
            confidence={gap ? undefined : recordConfidence(c, 'values')}
          />
        }
        strip={
          <>
            <RecordFacts
              values={facts}
              notes={facts.map((v) => pressureStripNote(v, c.table, i18n))}
              caseType={c.caseType}
            >
              {bullets > 0 && <CartridgeBullets id={c.id} count={bullets} />}
            </RecordFacts>
            {gap && (
              <p className="record-gap">
                {i18n._({
                  id: 'cartridgeRecord.noValues',
                  message: 'No dimensions or pressures in this record',
                })}
              </p>
            )}
            {/* a shotshell's pressures and lengths by variant, across the page */}
            {matrix.rows.length > 0 && (
              <Panel
                id="record-variants"
                title={/*i18n*/ { id: 'cartridgeRecord.variants', message: 'Variants' }}
                translated
                className="record-variants"
                controls={<VariantSelect variants={matrix.variants} />}
              >
                <VariantMatrix
                  variants={matrix.variants}
                  rows={matrix.rows}
                  labelledBy="record-variants"
                />
              </Panel>
            )}
          </>
        }
        values={
          rows.length > 0 && (
            <CartridgeSides
              pairs={pairs}
              rows={rows}
              table={c.table}
              drawn={[...new Set(list.flatMap((f) => f.drawn.map((d) => d.side)))]}
            />
          )
        }
      />
    </RecordScope>
  )
}

/** The cartridge record page: the content, drawing and print figures render here from the record's data file (`RecordView`). */
export function CartridgeRecordPage({ id, name }: { id: string; name: string }) {
  return (
    <RecordView<CartridgeDetail> kind="cartridges" id={id} name={name} what="Cartridge">
      {(c) => <Cartridge c={c} />}
    </RecordView>
  )
}
