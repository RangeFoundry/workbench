import { z } from 'zod'
import type { Exact } from './exact.ts'
import { recordId } from './ids.ts'
import { source } from './provenance.ts'

/** A full git commit id: 40 lowercase hex digits. */
const commitId = z.string().regex(/^[0-9a-f]{40}$/)

const retirementParser = z.object({
  commit: commitId.describe('Commit of the source the record is no longer in.'),
  date: z.iso.date().describe('Date of that commit, ISO 8601.'),
})

/**
 * Marks a record of a data set that has left its source: it keeps the values the source last
 * published and still resolves by id, but lists and searches leave it out.
 * Inferred type: {@link Retirement}.
 */
export const retirement: z.ZodObject<{ commit: z.ZodString; date: z.ZodISODate }> =
  retirementParser satisfies Exact<typeof retirement, typeof retirementParser>

const count = z.number().int().nonnegative()

const dataSetParser = z
  .object({
    id: recordId.describe('Id of the set, also the name of its folder.'),
    title: z.string().min(1).describe('Full name of the source the set credits.'),
    label: z.string().min(1).describe("Short label that marks the set's records in lists."),
    idPrefix: recordId.describe(
      "Prefix of the ids of the set's bullets and powders: each starts with `<idPrefix>-`.",
    ),
    source: recordId.describe(
      "Id of the source record in the set's `sources/` that every record of the set cites.",
    ),
    license: source.shape.license.unwrap().describe("SPDX id of the license of the set's records."),
    attribution: z
      .string()
      .min(1)
      .describe(
        "Credit, license and changes made in the conversion, shown with the set's records.",
      ),
    url: source.shape.url.unwrap().describe('URL of the source data at `commit`.'),
    removalContact: source.shape.url.unwrap().describe('URL to ask for removal of set records.'),
    commit: commitId.describe('Commit of the source the records were converted from.'),
    committed: z.iso.date().describe('Date of that commit, ISO 8601.'),
    counts: z
      .object({ manufacturers: count, bullets: count, powders: count })
      .describe('Records of the set by kind, retired records not counted.'),
  })
  .strict()

/**
 * The manifest of a data set (`sets/<id>/set.json`): records from another project, converted to
 * this catalog's record kinds and read as an extra records root beside the built-in catalog.
 * Inferred type: {@link DataSet}.
 */
export const dataSet: z.ZodObject<
  {
    id: typeof recordId
    title: z.ZodString
    /** Shown next to the set's records, with the title as its full name. */
    label: z.ZodString
    idPrefix: typeof recordId
    source: typeof recordId
    license: z.ZodString
    attribution: z.ZodString
    url: z.ZodURL
    /** Also given in `attribution`, whose contact line names it. */
    removalContact: z.ZodURL
    commit: z.ZodString
    committed: z.ZodISODate
    counts: z.ZodObject<{ manufacturers: z.ZodNumber; bullets: z.ZodNumber; powders: z.ZodNumber }>
  },
  z.core.$strict
> = dataSetParser satisfies Exact<typeof dataSet, typeof dataSetParser>

/** The retired marker of a data set record: the commit and date at which it left the source. */
export interface Retirement extends z.infer<typeof retirement> {}
/** The manifest of a data set. */
export interface DataSet extends z.infer<typeof dataSet> {}

/** The note of a ChamberSim Reloaded bullet's published source when a user of that project checked it against a real bullet (its `gValid`). */
export const checkedAgainstBullet = 'Checked against a real bullet by a ChamberSim Reloaded user'
