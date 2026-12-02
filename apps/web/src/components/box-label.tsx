import type { ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { storedRecords } from '@/platform/user-store.ts'
import { useTranslation } from '../i18n/language.ts'
import { type BoxLabel, boxLabel, qrModules } from '../lib/box-label.ts'
import type { LoadRecord } from '../lib/load-tabs.ts'
import { recordNames } from '../lib/records-csv.ts'
import type { UnitSystem } from '../lib/units.ts'
import { printAlone } from './print.ts'

/** The QR code of `text` as one path of unit squares, sharp at any print size. */
function QrCode({ text }: { text: string }) {
  const modules = qrModules(text)
  const d = modules
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('')
  return (
    <svg
      className="box-label-qr"
      viewBox={`0 0 ${modules.length} ${modules.length}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}

/** One box label: the load's values beside the QR code, its text printed under the code. */
export function BoxLabelSheet({ label }: { label: BoxLabel }) {
  return (
    <section className="box-label">
      <h1>{label.title}</h1>
      <div className="box-label-values">
        <table className="sheet-table">
          <tbody>
            {label.rows.map(([k, v]) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="box-label-code">
        <QrCode text={label.payload} />
        <p>{label.payload}</p>
      </div>
    </section>
  )
}

/** The label of `r` in the language shown. */
function PrintedLabel({
  r,
  nameOf,
  system,
}: {
  r: LoadRecord
  nameOf: Parameters<typeof boxLabel>[1]
  system: UnitSystem
}) {
  const { t } = useTranslation()
  return (
    <div className="box-labels">
      <BoxLabelSheet label={boxLabel(r, nameOf, system, t)} />
    </div>
  )
}

/** Prints the label alone (`<html data-print="box-label">`) from a portal of `body`, not a `react-dom/client` root of its own, which would split the page's bootstrap chunk. */
export async function printBoxLabel(
  r: LoadRecord,
  system: UnitSystem,
  show: (label: ReactNode) => void,
) {
  const { records } = await storedRecords()
  // the other loads' references are not asked for
  const nameOf = await recordNames(records.filter((x) => x.kind !== 'load' || x.id === r.id))
  // in the document before the browser takes its print snapshot
  flushSync(() =>
    show(createPortal(<PrintedLabel r={r} nameOf={nameOf} system={system} />, document.body)),
  )
  printAlone('box-label', () => show(undefined))
}
