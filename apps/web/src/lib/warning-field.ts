/** Where a result note has its hint: an input of the load, or the Model parameters row of the Powder card. */
export type WarningField = 'charge' | 'twist' | 'volume' | 'bulletLength' | 'model'

/** The codes of the advisory registry and of the notes the page adds, by the input each one reads. */
const fields: ReadonlyMap<string, WarningField> = new Map([
  ['limitExceeded', 'charge'],
  ['chargeTooSmall', 'charge'],
  ['loadRatioHigh', 'charge'],
  ['solidFill', 'charge'],
  ['gyrationRadiusWithoutTwist', 'twist'],
  ['volumeNotMeasured', 'volume'],
  ['caseFillVolume', 'volume'],
  ['bulletLengthMissing', 'bulletLength'],
  ['startPressureBelowResistance', 'model'],
  ['startPressureHeldOnce', 'model'],
  ['resistanceNotApplied', 'model'],
])

/** The field a note of `code` points at; none for a note about the run as a whole (an incomplete range, no cartridge, no comparable limit). */
export const warningField = (code: string | undefined): WarningField | undefined =>
  code === undefined ? undefined : fields.get(code)
