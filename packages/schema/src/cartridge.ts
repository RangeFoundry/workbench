import { z } from 'zod'
import type { Exact } from './exact.ts'
import { catalogueRef, recordId } from './ids.ts'
import { primerSizes } from './primer.ts'
import { provenance } from './provenance.ts'
import { plausibilityException, pressureMethod, specValue } from './standards.ts'

const caseTypesParser = z.enum(['rimless', 'semi-rimmed', 'rimmed', 'rebated', 'belted'])

/**
 * The case head of a cartridge, derived from the sheet's R1 (rim), P1 (body at the head) and R3 (belt):
 * the API answers it as `caseType`, the web app lists it as a filter.
 * Inferred type: {@link CaseType}.
 */
export const caseTypes: z.ZodEnum<z.core.util.ToEnum<'rimless' | 'semi-rimmed' | 'rimmed' | 'rebated' | 'belted'>> =
  caseTypesParser satisfies Exact<typeof caseTypes, typeof caseTypesParser>

/** The case head of a cartridge. */
export type CaseType = z.infer<typeof caseTypes>

const cartridgeParser = z.object({
  id: recordId,
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)).min(1).optional(),
  table: z.string().min(1),
  country: z.string().min(1).optional(),
  published: z.iso.date(),
  revised: z.iso.date().optional(),
  pressureMethod: pressureMethod.optional(),
  verification: z.enum(['verified', 'unverified']),
  values: z.array(specValue),
  exceptions: z.array(plausibilityException).min(1).optional(),
  defaults: z
    .strictObject({
      capacity: catalogueRef('case capacity')
        .describe(
          'The case capacity record of a load that names no capacity record and no case record with a stated capacity.',
        )
        .optional(),
      primerSize: primerSizes.describe('The primer size of a load that names no primer record.').optional(),
      primerMagnum: z
        .boolean()
        .describe('Whether the source of `primerSize` calls for a magnum primer of that size.')
        .optional(),
    })
    .optional(),
  provenance: provenance.optional(),
  retired: z
    .strictObject({
      date: z.iso.date().describe('Date the record left the lists, ISO 8601.'),
      reason: z.string().min(1).describe('Why it left them.'),
    })
    .describe('Set on a record that left the lists: it keeps its values and still resolves by id.')
    .optional(),
})

/**
 * A cartridge as its C.I.P. sheet defines it: the names, the table, the dates and the values the
 * sheet prints, and the catalogue's `defaults` for it. Inferred type: {@link Cartridge}.
 */
export const cartridge: z.ZodObject<{
  id: typeof recordId
  /** The name as printed on the sheet. */
  name: z.ZodString
  /** Other names printed in the sheet's title or header, never derived from file names. */
  aliases: z.ZodOptional<z.ZodArray<z.ZodString>>
  /** Table of the C.I.P. sheets, for example `I` (rimless) to `VII` (shotshell). */
  table: z.ZodString
  /** Country of origin as printed. */
  country: z.ZodOptional<z.ZodString>
  published: z.ZodISODate
  revised: z.ZodOptional<z.ZodISODate>
  pressureMethod: z.ZodOptional<typeof pressureMethod>
  /** `verified`: every value checked by hand against the sheet. */
  verification: z.ZodEnum<z.core.util.ToEnum<'verified' | 'unverified'>>
  values: z.ZodArray<typeof specValue>
  exceptions: z.ZodOptional<z.ZodArray<typeof plausibilityException>>
  /** What a load of the cartridge uses for what it does not name; no value of the sheet. */
  defaults: z.ZodOptional<
    z.ZodObject<
      {
        /** Reference to a catalogue capacity of the cartridge, whose provenance is the source of the figure. */
        capacity: z.ZodOptional<z.ZodString>
        primerSize: z.ZodOptional<typeof primerSizes>
        primerMagnum: z.ZodOptional<z.ZodBoolean>
      },
      z.core.$strict
    >
  >
  /** Where the values of the record come from, wherever the record has a source: a kind and at least one source. */
  provenance: z.ZodOptional<typeof provenance>
  /** Set on a record that left the catalogue's lists and search; a saved reference still resolves it by id. */
  retired: z.ZodOptional<z.ZodObject<{ date: z.ZodISODate; reason: z.ZodString }, z.core.$strict>>
}> = cartridgeParser satisfies Exact<typeof cartridge, typeof cartridgeParser>

/** A cartridge record: the values of its C.I.P. sheet. */
export interface Cartridge extends z.infer<typeof cartridge> {}

/** Id of a cartridge's sheet revision, `cip-<id>-<revised or published>`, as figure ids use it. */
export const sheetId = (c: Pick<Cartridge, 'id' | 'published' | 'revised'>): string =>
  `cip-${c.id}-${c.revised ?? c.published}`
