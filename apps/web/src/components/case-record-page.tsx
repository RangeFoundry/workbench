import { type CatalogueCase, recordConfidenceOptions } from '@rangefoundry/schema'
import { loadEnglish } from '../i18n/lingui.ts'
import { fetchRecord } from '../lib/api-fetch.ts'
import type { CartridgeDetail } from '../lib/api-types.ts'
import {
  fetchManufacturers,
  type ManufacturerNames,
  type ManufacturerRegistry,
  manufacturerNames,
  manufacturerRegistry,
  productLabel,
} from '../lib/manufacturers.ts'
import { caseRowGroups, caseStrip } from '../lib/record-fields.ts'
import { refId } from '../lib/record-metadata.ts'
import englishMessages from '../locales/en/components/case-record-page.json' with { type: 'json' }
import { CaseCartridgeFact } from './case-cartridge-fact.tsx'
import { FieldStrip } from './field-strip.tsx'
import { FieldPanel } from './field-table.tsx'
import { RecordPage } from './record-page.tsx'
import { RecordViewWith } from './record-view.tsx'

loadEnglish(englishMessages)

/** What the page reads besides the record: the manufacturer names and registry, and the cartridge the case is for. */
interface Extras {
  names: ManufacturerNames
  makers: ManufacturerRegistry
  cartridge: CartridgeDetail | undefined
}

function CaseRecord({ c, names, makers, cartridge }: { c: CatalogueCase } & Extras) {
  const maker = names.get(refId(c.manufacturer))
  const confidenceOptions = recordConfidenceOptions('cases', c, makers)
  const groups = caseRowGroups(c, confidenceOptions).filter((g) => g.rows.length > 0)
  return (
    <RecordPage
      title={productLabel({ name: c.name, ...(maker && { manufacturerName: maker }) })}
      badges={[]}
      provenance={c.provenance}
      strip={
        <FieldStrip items={caseStrip(c, maker, confidenceOptions)}>
          {cartridge && <CaseCartridgeFact id={cartridge.id} name={cartridge.name} />}
        </FieldStrip>
      }
      className="plain-record"
      values={
        <FieldPanel
          id="record-data"
          title={/*i18n*/ { id: 'caseRecord.data', message: 'Properties' }}
          groups={groups}
          symbols={false}
        >
          {c.note && <p className="record-note">{c.note}</p>}
        </FieldPanel>
      }
    />
  )
}

/** The case record page: the record from its data file, rendered in the browser. */
export function CaseRecordPage({ id, name }: { id: string; name: string }) {
  return (
    <RecordViewWith<CatalogueCase, Extras>
      kind="cases"
      id={id}
      name={name}
      what="Case"
      extras={async (c, signal) => {
        const [items, cartridge] = await Promise.all([
          fetchManufacturers(),
          fetchRecord<CartridgeDetail>('cartridges', refId(c.cartridge), signal),
        ])
        return { names: manufacturerNames(items), makers: manufacturerRegistry(items), cartridge }
      }}
    >
      {(c, extras) => <CaseRecord c={c} {...extras} />}
    </RecordViewWith>
  )
}
