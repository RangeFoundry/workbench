import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { checkBullet } from '@rangefoundry/catalog/plausibility'
import { type Bullet, recordConfidenceOptions } from '@rangefoundry/schema'
import { FlaskConical } from 'lucide-react'
import { loadEnglish } from '../i18n/lingui.ts'
import { compareFrom } from '../lib/compare-ids.ts'
import { bulletIncomplete } from '../lib/complete-records.ts'
import { translateMessage } from '../lib/core-messages.ts'
import { countryOf } from '../lib/countries.ts'
import { checkedBullet } from '../lib/data-sets.ts'
import {
  fetchManufacturers,
  type ManufacturerNames,
  type ManufacturerRegistry,
  manufacturerNames,
  manufacturerRegistry,
  productLabel,
} from '../lib/manufacturers.ts'
import { workbenchHref } from '../lib/query.ts'
import { ballisticCoefficientRows, bulletDataGroups, bulletStrip } from '../lib/record-fields.ts'
import englishMessages from '../locales/en/components/bullet-record-page.json' with { type: 'json' }
import { BulletCartridges } from './bullet-cartridges.tsx'
import { BulletDrawing } from './bullet-drawing.tsx'
import { ByLengthUnit } from './by-length-unit.tsx'
import { RecordScope, UnitSwitch } from './cartridge-record.tsx'
import { FieldStrip } from './field-strip.tsx'
import { CoefficientTable, FieldPanel } from './field-table.tsx'
import { Panel } from './panel.tsx'
import { LinkButton } from './record-actions.tsx'
import { RecordPage } from './record-page.tsx'
import { RecordViewWith } from './record-view.tsx'
import { SetCredit, SourceMark, useRecordSource } from './source-mark.tsx'

loadEnglish(englishMessages)

/** The cartridges a bullet fits, by name. */
type Fits = { id: string; name: string }[]

function BulletRecord({
  b,
  label,
  makers,
  fits,
}: {
  b: Bullet
  label: string
  makers: ManufacturerRegistry
  fits: Fits
}) {
  const { i18n } = useLingui()
  const confidenceOptions = recordConfidenceOptions('bullets', b, makers)
  // each named, as a badge holds no heading
  const named: (MessageDescriptor | '' | false | undefined)[] = [
    b.productLine && /*i18n*/ {
      id: 'bulletRecord.line',
      message: 'Line {line}',
      values: { line: b.productLine },
    },
    b.caliber && /*i18n*/ {
      id: 'bulletRecord.caliber',
      message: 'Caliber {caliber}',
      values: { caliber: b.caliber },
    },
    b.productNumber && /*i18n*/ {
      id: 'bulletRecord.product',
      message: 'Product {number}',
      values: { number: b.productNumber },
    },
    bulletIncomplete(b) && /*i18n*/ {
      id: 'bulletRecord.valuesMissing',
      message: 'Values missing: the record only names the bullet',
    },
  ]
  const badges: MessageDescriptor[] = named.filter((x): x is MessageDescriptor => !!x)
  const coefficientsTitle = /*i18n*/ {
    id: 'bulletRecord.coefficients',
    message: 'Ballistic coefficients',
  }
  const coefficients = ballisticCoefficientRows(b, confidenceOptions)
  const { origin, set, listed } = useRecordSource('bullets', b.id)
  return (
    <RecordScope>
      <RecordPage
        title={label}
        className="bullet-record"
        // the strip carries them from 48em, the line under the title on a phone
        badges={badges}
        workbench={workbenchHref('bullet', b.id)}
        compare={compareFrom(b.id, b.diameter?.value)}
        design={`/bullets/designer?from=${encodeURIComponent(b.id)}`}
        provenance={b.provenance}
        mark={<SourceMark origin={origin} sets={listed} checked={checkedBullet(b)} />}
        credit={set && <SetCredit set={set} />}
        warnings={set ? checkBullet(b).map((f) => translateMessage(f.message, i18n)) : []}
        strip={
          <>
            <FieldStrip
              items={bulletStrip(b, confidenceOptions)}
              country={b.country ? countryOf(b.country) : undefined}
              tags={badges}
            />
            {/* below 75em the bar keeps its actions behind Page actions: the primary one stays in view */}
            <LinkButton
              href={workbenchHref('bullet', b.id)}
              icon={<FlaskConical aria-hidden="true" />}
              primary
              className="phone-action"
            >
              {i18n._({ id: 'bulletRecord.useInWorkbench', message: 'Use in workbench' })}
            </LinkButton>
          </>
        }
        figure={
          <>
            <Panel
              id="record-drawing"
              title={/*i18n*/ { id: 'bulletRecord.drawing', message: 'Drawing' }}
              translated
              // the drawing needs the length; without it the panel holds the reason
              controls={b.length && <UnitSwitch />}
            >
              <ByLengthUnit
                mm={<BulletDrawing record={b} label={label} />}
                inch={<BulletDrawing record={b} label={label} unit="in" />}
              />
            </Panel>
            {coefficients.length > 0 && (
              <Panel id="record-coefficients" title={coefficientsTitle} translated>
                <CoefficientTable label={coefficientsTitle} rows={coefficients} />
              </Panel>
            )}
          </>
        }
        values={
          <>
            <FieldPanel
              id="record-data"
              title={/*i18n*/ { id: 'bulletRecord.data', message: 'Bullet data' }}
              groups={bulletDataGroups(b, confidenceOptions)}
            >
              {b.note && <p className="record-note">{b.note}</p>}
            </FieldPanel>
            <BulletCartridges fits={fits} />
          </>
        }
      />
    </RecordScope>
  )
}

/** `fits` (the cartridges it fits by the CIP rule, `fitsOf`) comes from the build: the API has no route that lists them and the browser no fit code. */
export function BulletRecordPage({ id, name, fits }: { id: string; name: string; fits: Fits }) {
  return (
    <RecordViewWith<Bullet, { names: ManufacturerNames; makers: ManufacturerRegistry }>
      kind="bullets"
      id={id}
      name={name}
      what="Bullet"
      extras={async () => {
        const items = await fetchManufacturers()
        return { names: manufacturerNames(items), makers: manufacturerRegistry(items) }
      }}
    >
      {(b, { names, makers }) => (
        <BulletRecord b={b} label={productLabel(b, names)} makers={makers} fits={fits} />
      )}
    </RecordViewWith>
  )
}
