/** The cartridge designer's symbols, field groups and label-free field specs, without texts to load: what the record pages read. */

import type { Side } from '@rangefoundry/svg-drawings/cartridge'
import { type FieldSpec, storedToSi } from './field-spec.ts'

/** The field groups of the designer, in order. */
export const groups = {
  head: 'Head, rim and groove',
  body: 'Body',
  shoulder: 'Shoulder',
  neck: 'Neck and length',
  throat: 'Throat and leade',
} as const

export type Group = keyof typeof groups

export const both: Side[] = ['cartridge', 'chamber']
const cartridge: Side[] = ['cartridge']
const chamber: Side[] = ['chamber']

/** The CIP symbols the outline reads (`cipProfile` of `@rangefoundry/svg-drawings/cartridge`): the typical largest value sets the length limit (2.5 times it, 50 mm for a diameter); not read for an angle. */
const symbols: [string, string, Side[], Group, number, 'length' | 'angle'][] = [
  ['R1', 'rim diameter at the head', both, 'head', 35, 'length'],
  ['R', 'rim thickness', both, 'head', 10, 'length'],
  [
    'E',
    'head to the start of P1; in the chamber the depth of the rim recess',
    both,
    'head',
    10,
    'length',
  ],
  ['E1', 'extractor groove diameter', cartridge, 'head', 35, 'length'],
  ['e', 'extractor groove width at E1', cartridge, 'head', 10, 'length'],
  [
    'delta',
    'groove front cone angle from the axis (table III: belt cone)',
    cartridge,
    'head',
    90,
    'angle',
  ],
  ['R3', 'belt diameter (table III)', both, 'head', 35, 'length'],
  ['f', 'rim chamfer length along the axis', cartridge, 'head', 10, 'length'],
  ['beta', 'rim chamfer angle from the head face', cartridge, 'head', 90, 'angle'],
  ['r0', 'radius of the rim corner at the head face', cartridge, 'head', 10, 'length'],
  ['P1', 'body diameter at E', both, 'body', 35, 'length'],
  ['P0', 'body diameter at L0 (double taper)', both, 'body', 35, 'length'],
  ['L0', 'head to P0', both, 'body', 200, 'length'],
  ['P2', 'shoulder diameter at L1', both, 'shoulder', 35, 'length'],
  ['L1', 'head to the shoulder start (P2)', both, 'shoulder', 200, 'length'],
  ['L2', 'head to the neck start (H1)', both, 'shoulder', 200, 'length'],
  ['H1', 'neck diameter at L2', both, 'shoulder', 35, 'length'],
  ['alpha', 'included shoulder angle', both, 'shoulder', 180, 'angle'],
  ['S', 'head to where the shoulder cone meets the axis', both, 'shoulder', 200, 'length'],
  ['r1', 'radius at the shoulder start', both, 'shoulder', 30, 'length'],
  ['r2', 'radius at the neck start', both, 'shoulder', 30, 'length'],
  ['H2', 'neck diameter at the mouth', both, 'neck', 35, 'length'],
  ['L3', 'case length', both, 'neck', 200, 'length'],
  ['L6', 'cartridge length', cartridge, 'neck', 200, 'length'],
  ['G1', 'bullet diameter', cartridge, 'neck', 35, 'length'],
  ['G1', 'throat diameter', chamber, 'throat', 35, 'length'],
  ['h', 'length of the cone from H2 down to G1, from L3', chamber, 'throat', 10, 'length'],
  ['alpha1', 'included angle of the h cone', chamber, 'throat', 180, 'angle'],
  ['s', 'L3 to the leade start (freebore)', chamber, 'throat', 50, 'length'],
  ['i', 'leade angle', chamber, 'throat', 90, 'angle'],
  ['G', 'L3 to the end of the leade', chamber, 'throat', 50, 'length'],
  ['F', 'bore diameter', chamber, 'throat', 35, 'length'],
]

/** A number field of the designer without its label; `key` is `<side>.<symbol>`. */
export interface SymbolSpec extends Omit<FieldSpec, 'label'> {
  side: Side
  symbol: string
  meaning: string
  group: Group
  /** Largest length accepted, SI: the layout time grows with the size of the drawing. */
  limit?: number
}

export const symbolSpecs: SymbolSpec[] = symbols.flatMap(
  ([symbol, meaning, sides, group, size, q]) =>
    sides.map((side) => ({
      key: `${side}.${symbol}`,
      quantity: q,
      min: 0,
      ...(q === 'angle'
        ? { max: 180 }
        : { limit: size === 35 ? 50e-3 : storedToSi(q, 2.5 * size) }),
      side,
      symbol,
      meaning,
      group,
    })),
)
