import { z } from 'zod'
import type { Exact } from './exact.ts'
import { disciplineCategory } from './federation.ts'
import { positiveLength } from './fields.ts'
import { recordId } from './ids.ts'
import { provenance } from './provenance.ts'
import { type QuantitySchema, quantity } from './units.ts'

const faceColourParser = z.enum([
  'black',
  'white',
  'grey',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'brown',
])

/** Printed color of a ring zone or ring line. */
export const faceColour: z.ZodEnum<
  z.core.util.ToEnum<
    'black' | 'white' | 'grey' | 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'brown'
  >
> = faceColourParser satisfies Exact<typeof faceColour, typeof faceColourParser>

const paperFormatParser = z.enum(['A2', 'A3', 'A4', 'A5', 'A6', 'other'])

/** Paper formats the sheet size can name; `other` for a sheet of no ISO A size. */
export const paperFormat: z.ZodEnum<
  z.core.util.ToEnum<'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'other'>
> = paperFormatParser satisfies Exact<typeof paperFormat, typeof paperFormatParser>

const isoA: Record<string, [number, number]> = {
  A2: [420, 594],
  A3: [297, 420],
  A4: [210, 297],
  A5: [148, 210],
  A6: [105, 148],
}

const targetFaceFields = z.object({
  id: recordId,
  name: z.string().min(1),
  federation: recordId.optional(),
  rings: z
    .array(
      z.object({
        value: z.int().positive(),
        diameter: positiveLength(),
        height: positiveLength().optional(),
        shape: z.enum(['circle', 'square', 'stadium']).optional(),
        fill: faceColour.optional(),
        line: faceColour.optional(),
      }),
    )
    .min(2),
  innerTen: z
    .object({
      diameter: positiveLength(),
      height: positiveLength().optional(),
      rule: z.enum(['touch', 'cover']).optional(),
    })
    .optional(),
  blackDiameter: positiveLength(),
  blackHeight: positiveLength().optional(),
  decimal: z.boolean().optional(),
  events: z
    .array(
      // strict: an event key this schema does not know rejects the record
      z.strictObject({
        id: recordId,
        name: z.string().min(1),
        distance: positiveLength(),
        gauge: positiveLength().optional(),
        scoring: z.enum(['touch', 'centre', 'outward']).optional(),
        federation: recordId.optional(),
        section: z.string().min(1).optional(),
        category: disciplineCategory.optional(),
      }),
    )
    .min(1),
  paper: z
    .object({
      format: paperFormat.optional(),
      width: positiveLength(),
      height: positiveLength(),
    })
    .optional(),
  bulls: z
    .array(
      z.object({
        x: quantity('length'),
        y: quantity('length'),
        zone: z.string().min(1).optional(),
      }),
    )
    .min(1)
    .optional(),
  numerals: z.boolean().optional(),
  photoSearch: z.boolean().optional(),
  note: z.string().min(1).optional(),
  provenance: provenance.optional(),
})

type Issue = (path: PropertyKey[], message: string) => void

type FaceFields = z.infer<typeof targetFaceFields>

/** Ring values and diameters from outer to inner, the inner ten, and oval heights. */
function checkRings(f: FaceFields, issue: Issue) {
  checkNesting(f, issue)
  const oval = f.rings.filter((r) => r.height).length
  checkOvalRings(f, oval, issue)
  checkStadium(f, issue)
  checkCircularRules(f, oval, issue)
  checkHeightOrder(f, issue)
}

/** Each ring one value above and smaller than the ring outside it, the inner ten within the innermost. */
function checkNesting(f: FaceFields, issue: Issue) {
  f.rings.forEach((r, i) => {
    const outer = f.rings[i - 1]
    if (!outer) return
    if (r.value !== outer.value + 1)
      issue(['rings', i, 'value'], 'must be one above the ring outside it')
    if (r.diameter.value >= outer.diameter.value)
      issue(['rings', i, 'diameter'], 'must be below the ring outside it')
  })
  const inner = f.rings.at(-1)
  if (f.innerTen && inner && f.innerTen.diameter.value > inner.diameter.value)
    issue(['innerTen', 'diameter'], 'must not exceed the innermost ring')
}

/** Oval rings: a height on all rings or on none, and never on a square. */
function checkOvalRings(f: FaceFields, oval: number, issue: Issue) {
  f.rings.forEach((r, i) => {
    if (r.shape === 'square' && r.height) issue(['rings', i, 'height'], 'a square has no height')
  })
  if (oval > 0 && oval < f.rings.length) issue(['rings'], 'height on all rings or on none')
}

/** Tenth values and a covering inner ten need circular rings; a height needs oval rings. */
function checkCircularRules(f: FaceFields, oval: number, issue: Issue) {
  if (f.decimal && !circularRings(f, oval))
    issue(['decimal'], 'tenth-ring values need circular rings')
  if (f.innerTen?.height && f.innerTen.rule === 'cover')
    issue(['innerTen', 'rule'], 'cover needs a circular inner ten')
  if (oval === 0 && (f.blackHeight || f.innerTen?.height))
    issue(['rings'], 'a height needs oval rings')
}

/** Whether every ring is a circle: no oval and no square. */
function circularRings(f: FaceFields, oval: number): boolean {
  return oval === 0 && !f.rings.some((r) => r.shape === 'square')
}

/** Oval heights from outer to inner, each below the one outside it. */
function checkHeightOrder(f: FaceFields, issue: Issue) {
  f.rings.forEach((r, i) => {
    const outer = f.rings[i - 1]
    if (r.height && outer?.height && r.height.value >= outer.height.value)
      issue(['rings', i, 'height'], 'must be below the ring outside it')
  })
}

/** Stadium rings on all rings, each with its height, the inner ten a stadium too. */
function checkStadium(f: FaceFields, issue: Issue) {
  const stadiums = f.rings.filter((r) => r.shape === 'stadium').length
  if (stadiums === 0) return
  if (stadiums < f.rings.length) issue(['rings'], 'stadium on all rings or on none')
  f.rings.forEach((r, i) => {
    if (r.shape !== 'stadium') return
    if (!r.height) issue(['rings', i, 'height'], 'a stadium needs a height')
    else if (r.height.value < r.diameter.value)
      issue(['rings', i, 'height'], 'a stadium is at least as high as it is wide')
  })
  const { innerTen } = f
  if (innerTen && !innerTen.height)
    issue(['innerTen', 'height'], 'a stadium inner ten needs a height')
  else if (innerTen?.height && innerTen.height.value < innerTen.diameter.value)
    issue(['innerTen', 'height'], 'a stadium is at least as high as it is wide')
  if (f.blackHeight && f.blackHeight.value < f.blackDiameter.value)
    issue(['blackHeight'], 'a stadium is at least as high as it is wide')
}

/** Event ids are unique within the face; outward gauging needs circular rings in whole rings. */
function checkEvents(f: z.infer<typeof targetFaceFields>, issue: Issue) {
  const seen = new Set<string>()
  const circular = f.rings.every((r) => !r.height && (r.shape ?? 'circle') === 'circle')
  f.events.forEach((e, i) => {
    if (seen.has(e.id)) issue(['events', i, 'id'], 'must be unique within the face')
    seen.add(e.id)
    if (e.scoring !== 'outward') return
    if (!circular) issue(['events', i, 'scoring'], 'outward gauging needs circular rings')
    if (f.decimal) issue(['events', i, 'scoring'], 'outward gauging scores whole rings only')
  })
}

/** Black zones on adjacent rings, the outermost one as wide as `blackDiameter`. */
function checkBlack(f: z.infer<typeof targetFaceFields>, issue: Issue) {
  const fills = f.rings.map((r, i) => ({ r, i })).filter(({ r }) => r.fill === 'black')
  const outermost = fills[0]
  if (!outermost) return
  if (fills.some(({ i }, k) => i !== outermost.i + k))
    issue(['rings'], 'black zones must be adjacent rings')
  if (outermost.r.diameter.value !== f.blackDiameter.value)
    issue(['blackDiameter'], 'must equal the diameter of the outermost black ring')
}

/** Sheet size against its ISO A format, and every bull on the sheet. */
function checkSheet(f: z.infer<typeof targetFaceFields>, issue: Issue) {
  if (!f.paper) return
  const { format, width, height } = f.paper
  const size = format ? isoA[format] : undefined
  const short = Math.min(width.value, height.value)
  const long = Math.max(width.value, height.value)
  if (size && (Math.abs(short - size[0]) > 1 || Math.abs(long - size[1]) > 1))
    issue(['paper'], `must have the size of ${format}`)
  f.bulls?.forEach((b, i) => {
    if (Math.abs(b.x.value) > width.value / 2 || Math.abs(b.y.value) > height.value / 2)
      issue(['bulls', i], 'must lie on the sheet')
  })
}

/** Bulls at least the outer ring's size apart, so the faces of a sheet never overlap. */
function checkBulls(f: z.infer<typeof targetFaceFields>, issue: Issue) {
  const outer = f.rings[0]
  if (!outer) return
  const size = Math.max(outer.diameter.value, outer.height?.value ?? 0)
  // Upright square faces overlap unless one axis separates them; the others fit in a circle of `size`.
  const gap = outer.shape === 'square' ? Math.max : Math.hypot
  const bulls = f.bulls ?? []
  bulls.forEach((b, i) => {
    const near = bulls
      .slice(0, i)
      .some((c) => gap(Math.abs(b.x.value - c.x.value), Math.abs(b.y.value - c.y.value)) < size)
    if (near) issue(['bulls', i], 'must lie at least the outer ring apart from every other bull')
  })
}

const targetFaceParser = targetFaceFields.superRefine((f, ctx) => {
  const issue: Issue = (path, message) => ctx.addIssue({ code: 'custom', path, message })
  checkRings(f, issue)
  checkEvents(f, issue)
  checkBlack(f, issue)
  checkSheet(f, issue)
  checkBulls(f, issue)
})

/**
 * A printed target face as a rule book defines it: scoring rings (diameters to the outside edge of
 * the ring line), the inner ten, the aiming black and the events that use it with their scoring
 * gauge. Scoring: `apps/docs/docs/models/ring-scoring.md`.
 * Inferred type: {@link TargetFace}.
 */
export const targetFace: z.ZodObject<{
  id: typeof recordId
  /** The face as the rule book names it. */
  name: z.ZodString
  /**
   * Id of the federation record whose rule book publishes the face. Absent: no federation, a face
   * a user draws for their own use.
   */
  federation: z.ZodOptional<typeof recordId>
  /**
   * Outer to inner; values rise by one ring to ring. `diameter` is the width of the ring; for an
   * oval ring `height` is its height (axis-aligned, the face upright; absent: a circle). A
   * `square` ring has the edge `diameter` and no `height` (absent: a circle). A `stadium` ring has
   * straight vertical sides and a half circle of the radius `diameter / 2` at each end, so its
   * `height` is at least its `diameter`; a face has stadium rings on all rings or on none, and its
   * inner ten and black area are stadiums too.
   * `fill` is the color of the zone that the ring line bounds on the outside (the area up to the
   * next ring, for the innermost ring the whole disc), `line` the color of the ring line.
   */
  rings: z.ZodArray<
    z.ZodObject<{
      value: z.ZodInt
      diameter: QuantitySchema
      height: z.ZodOptional<QuantitySchema>
      shape: z.ZodOptional<z.ZodEnum<z.core.util.ToEnum<'circle' | 'square' | 'stadium'>>>
      fill: z.ZodOptional<typeof faceColour>
      line: z.ZodOptional<typeof faceColour>
    }>
  >
  /**
   * The inner ten: `touch` counts a hole that touches its circle, `cover` only a hole that
   * covers it completely (shot out). Absent: the rule book does not state it; scored as `touch`.
   */
  innerTen: z.ZodOptional<
    z.ZodObject<{
      diameter: QuantitySchema
      height: z.ZodOptional<QuantitySchema>
      rule: z.ZodOptional<z.ZodEnum<z.core.util.ToEnum<'touch' | 'cover'>>>
    }>
  >
  /** Diameter (width) of the black aiming area: the outside of the outermost black zone. */
  blackDiameter: QuantitySchema
  /** Height of the black aiming area of an oval face. */
  blackHeight: z.ZodOptional<QuantitySchema>
  /**
   * The rule book allows decimal (tenth-ring) values for an event on this face (`true`) or states
   * whole rings only (`false`). Absent: the rule book does not state it; scored in whole rings.
   */
  decimal: z.ZodOptional<z.ZodBoolean>
  /** Events shot on this face, with the gauge diameter that scores them where the rules fix one. */
  events: z.ZodArray<
    z.ZodObject<
      {
        /** Id of the event within its face; a target mapping names the event by it. */
        id: typeof recordId
        name: z.ZodString
        distance: QuantitySchema
        /** Diameter of the hole as scored: a gauge's measuring edge, or its equivalent hole. */
        gauge: z.ZodOptional<QuantitySchema>
        /**
         * `touch`: the hole counts a ring when it touches the ring line. `centre`: only when the
         * center of the hole lies on its line or inside it (black-powder events); the hole size is
         * ignored. `outward`: only when the hole edge furthest from the center stays inside the
         * outer edge of the ring line; a hole touching the outside of the line takes the lower
         * value (outward gauging, circular rings and whole rings only). Absent: the rule book does
         * not state it; scored as `touch`.
         */
        scoring: z.ZodOptional<z.ZodEnum<z.core.util.ToEnum<'touch' | 'centre' | 'outward'>>>
        /** Id of the federation whose rule book lists the event, where it is not the face's. */
        federation: z.ZodOptional<typeof recordId>
        /** Section of that federation's rule book that lists the event. */
        section: z.ZodOptional<z.ZodString>
        /** Kind of firearm the event is shot with, for example `rifle` or `service-pistol`. */
        category: z.ZodOptional<typeof disciplineCategory>
      },
      z.core.$strict
    >
  >
  /**
   * Paper size of the sheet the face is printed on, `width` and `height` as the sheet lies
   * upright.
   */
  paper: z.ZodOptional<
    z.ZodObject<{
      format: z.ZodOptional<typeof paperFormat>
      width: QuantitySchema
      height: QuantitySchema
    }>
  >
  /**
   * Several scoring centers on one sheet: position of each center from the sheet center (x right,
   * y up), all with the rings of this record. Two scoring zones on one card are two entries with
   * a `zone` label each. Absent: one bull.
   */
  bulls: z.ZodOptional<
    z.ZodArray<
      z.ZodObject<{ x: QuantitySchema; y: QuantitySchema; zone: z.ZodOptional<z.ZodString> }>
    >
  >
  /** The ring values are printed on the face. */
  numerals: z.ZodOptional<z.ZodBoolean>
  /**
   * `false`: the photo face search skips the face, the user picks it from the face list. Absent:
   * the face search tries it.
   */
  photoSearch: z.ZodOptional<z.ZodBoolean>
  note: z.ZodOptional<z.ZodString>
  /** Where the values of the record come from, wherever the record has a source: a kind and at least one source. */
  provenance: z.ZodOptional<typeof provenance>
}> = targetFaceParser satisfies Exact<typeof targetFace, typeof targetFaceParser>

/** A printed target face record: ring diameters in mm, inner ten, events. */
export interface TargetFace extends z.infer<typeof targetFace> {}
