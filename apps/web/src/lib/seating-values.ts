import { loadRatio } from '@rangefoundry/ballistics'
import { toSi } from '@rangefoundry/schema'
import { type Annotation, angleText, face, greek } from '@rangefoundry/svg-drawings'
import type { Seating } from '@rangefoundry/svg-drawings/seating'
import { formatNumber } from '../i18n/number.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import { formatQuantity, type UnitSystem, unitsOf } from './units.ts'

/** The powder charge in the seated case, as the seating figure draws it. */
export type ChargeFill =
  | { missing: Message[] }
  | {
      /** Charge, kg. */
      charge: number
      /** Charge bulk volume over the free volume behind the bullet (`loadRatio`), the case fill. */
      ratio: number
      /** The free volume behind the bullet, m³: the case capacity less the seated bullet's share. */
      volume: number
      /** Charge over the free volume, kg/m³. */
      loadingDensity: number
      /** The charge level from the head, mm in the part frame. */
      level: number
      /** The bullet base reaches into the charge: the case fill is over 1. */
      compressed: boolean
    }

/** `base` in mm from the head; charge kg, bulk density kg/m³, free volume m³; without one of the three inputs, what is missing. */
export function chargeFill(o: {
  charge: number | undefined
  bulkDensity: number | undefined
  volume: number | undefined
  base: number
}): ChargeFill {
  const { charge, bulkDensity, volume } = o
  const missing = [
    ...(charge === undefined ? [msg('a charge')] : []),
    ...(volume === undefined || !(volume > 0) ? [msg('a case capacity')] : []),
    ...(!bulkDensity ? [msg('the bulk density of the powder')] : []),
  ]
  if (missing.length > 0 || charge === undefined || volume === undefined) return { missing }
  // defined: the bulk density is given and the volume positive
  const ratio = loadRatio(charge, bulkDensity, volume) as number
  return {
    charge,
    ratio,
    volume,
    loadingDensity: charge / volume,
    // shortcut: the free volume is even from head to bullet base (no case interior, web or taper), upgrade when the case interior is modeled.
    level: o.base * Math.min(ratio, 1),
    compressed: ratio > 1,
  }
}

/** The powder's fill of the volume the run uses: `volume` (m³, the Usable case volume field) where given, else the volume behind the seated bullet; none without a powder or a seating. */
export function seatedFill(
  powder:
    | { charge: number | undefined; bulkDensity: number | undefined; volume?: number | undefined }
    | undefined,
  seating: Seating | undefined,
) {
  if (!powder || !seating) return
  const behind = seating.volumeBehindBullet?.value
  return chargeFill({
    charge: powder.charge,
    bulkDensity: powder.bulkDensity,
    volume: powder.volume ?? (behind === undefined ? undefined : unitsOf.capacity.cm3.toSi(behind)),
    base: seating.basePosition,
  })
}

/** A row of the seating figure's values table: the name, the value and its unit. */
type ValueRow = { name: string; value: string; unit: string }

/** `Dimension.value` is mm; angles in degrees, Rt/R as stored. */
function dimensionRows(annotation: Annotation, system: UnitSystem): ValueRow[] {
  const length = (mm: number) => formatQuantity('length', system, toSi('length', mm))
  return [
    ...annotation.dimensions.map((d) =>
      d.symbol === 'Rt/R'
        ? { name: d.symbol, value: String(d.value), unit: '' }
        : {
            name: `${d.kind === 'diameter' ? face.diameterSign : ''}${d.symbol}`,
            value: length(d.value),
            unit: system.length.symbol,
          },
    ),
    ...annotation.radii.map((r) => ({
      name: r.symbol,
      value: length(r.value),
      unit: system.length.symbol,
    })),
    ...annotation.angles.map((a) => ({
      name: greek[a.symbol] ?? a.symbol,
      value: angleText(a.value).replace('°', ''),
      unit: '°',
    })),
  ]
}

/** The case fill as the workbench's Case fill readout writes it, percent without the sign. */
export const fillPercent = (ratio: number) => formatNumber(ratio * 100, 0)

/** Combined draws no dimensions and so lists COAL and CBTO. */
export function seatingValueRows(
  o: {
    annotation: Annotation | undefined
    seating: Seating
    fill: ChargeFill | undefined
    system: UnitSystem
  },
  t: Translator['t'],
): ValueRow[] {
  const { annotation, seating, fill, system } = o
  const length = (mm: number) => ({
    value: formatQuantity('length', system, toSi('length', mm)),
    unit: system.length.symbol,
  })
  const drawn = annotation ? dimensionRows(annotation, system) : []
  const seated = drawn.some((r) => r.name === 'COAL')
    ? []
    : [
        { name: 'COAL', ...length(seating.coal.value) },
        ...(seating.cbto ? [{ name: 'CBTO', ...length(seating.cbto.value) }] : []),
      ]
  const volume = seating.volumeBehindBullet
  const filled = fill && !('missing' in fill) ? fill : undefined
  return [
    ...drawn,
    ...seated,
    { name: t('Seating depth'), ...length(seating.depth.value) },
    ...(volume
      ? [
          {
            name: t('Volume behind the bullet'),
            value: formatQuantity('capacity', system, unitsOf.capacity.cm3.toSi(volume.value)),
            unit: system.capacity.symbol,
          },
        ]
      : []),
    ...(filled
      ? [
          {
            name: t('Charge'),
            value: formatQuantity('charge', system, filled.charge),
            unit: system.charge.symbol,
          },
          { name: t('Case fill'), value: fillPercent(filled.ratio), unit: '%' },
          {
            // German writes the case fill as Ladedichte: this row is the charge over the volume
            name: t('fill\u0004Loading density'),
            value: formatQuantity('density', system, filled.loadingDensity),
            unit: system.density.symbol,
          },
        ]
      : []),
  ]
}
