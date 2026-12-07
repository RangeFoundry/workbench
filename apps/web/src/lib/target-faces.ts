/** The target face list's rows and search, and a face record's value groups and event rows. */
import type { I18n, MessageDescriptor } from '@lingui/core'
import {
  compareDisciplines,
  compareNames,
  type DisciplineKey,
  type TargetFace,
  type TargetMapping,
  toSi,
  type UserRecord,
} from '@rangefoundry/schema'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/target-faces.json' with { type: 'json' }
import { recordFieldConfidence, type ValueConfidence } from './confidence.ts'
import type { DisciplineSummary, FederationSummary, MappingSummary } from './face-disciplines.ts'
import type { Face } from './face-organization.ts'
import { colourWord } from './face-words.ts'
import type { Facet } from './facets.ts'
import { matchesQuery } from './lists.ts'
import { nth } from './nth.ts'
import type { FieldGroup, FieldRow, StripItem } from './record-fields.ts'
import { userRowId } from './sources.ts'
import type { LinguiWording } from './wording.ts'

loadEnglish(englishMessages)

/** One row of the target face list, `origin` `user` a face design of the browser. Lengths in mm, distances in m. */
export type TargetFaceRow = {
  id: string
  origin?: 'user' | undefined
  name: string
  organization: string
  distances: number[]
  /** Absent for a design without an outer ring width yet. */
  outer?: number | undefined
  rings: number
  disciplines: number
  /** The ids of those disciplines. */
  disciplineIds: string[]
  /** The event names and their organizations, for the search. */
  events: string[]
}

/** The distances of a face's events in m, each once, ascending. */
const faceDistances = (f: Pick<Face, 'events'>) =>
  [...new Set(f.events.map((e) => toSi('length', e.distance.value)))].sort((a, b) => a - b)

/** The list row of a face; `mappings` of every face, counted by distinct discipline. */
export function targetFaceRow(f: Face, mappings: readonly MappingSummary[]): TargetFaceRow {
  const disciplineIds = [
    ...new Set(mappings.filter((m) => m.face === f.id).map((m) => m.discipline)),
  ]
  return {
    id: f.id,
    name: f.name,
    organization: f.organization,
    distances: faceDistances(f),
    outer: nth(f.rings, 0).diameter.value,
    rings: f.rings.length,
    disciplines: disciplineIds.length,
    disciplineIds,
    events: f.events.flatMap((e) => [e.name, e.organization ?? '']),
  }
}

/** No federation or disciplines; the distances of events that have one. */
export function userFaceRows(records: readonly UserRecord[]): TargetFaceRow[] {
  return records.flatMap((r) => {
    if (r.kind !== 'targetFaceDesign') return []
    const { rings, events } = r.data
    const mm = events.flatMap((e) => (e.distance === undefined ? [] : [e.distance]))
    return [
      {
        id: userRowId(r.id),
        origin: 'user' as const,
        name: r.name,
        organization: '',
        distances: [...new Set(mm.map((d) => toSi('length', d)))].sort((a, b) => a - b),
        outer: rings[0]?.diameter,
        rings: rings.length,
        disciplines: 0,
        disciplineIds: [],
        events: events.map((e) => e.name),
      },
    ]
  })
}

/** The URL keys of the face list's choice filters. */
export const faceFacetKeys = ['org', 'discipline', 'dist', 'rings']

/** Federation by abbreviation, discipline by id, event distance in m, ring count. */
export function faceFacets(
  disciplines: ReadonlyMap<string, string>,
  /** The text of a distance in m: with the range unit shown. */
  distance: (metres: number) => string = (m) => `${m} m`,
): Facet<TargetFaceRow>[] {
  return [
    {
      key: 'org',
      label: /*i18n*/ { id: 'targets.facet.org', message: 'Federation' },
      values: (r) => (r.organization ? [r.organization] : []),
    },
    {
      key: 'discipline',
      label: /*i18n*/ { id: 'targets.facet.discipline', message: 'Discipline' },
      values: (r) => r.disciplineIds,
      text: (v) => disciplines.get(v) ?? v,
    },
    {
      key: 'dist',
      label: /*i18n*/ { id: 'targets.facet.dist', message: 'Distance' },
      // keyed by the meters to 0.01 m, so a selection in the URL holds in either range unit
      values: (r) => [...new Set(r.distances.map((m) => String(Number(m.toFixed(2)))))],
      text: (v) => distance(Number(v)),
      order: (a, b) => Number(a) - Number(b),
    },
    {
      key: 'rings',
      label: /*i18n*/ { id: 'targets.facet.rings', message: 'Rings' },
      values: (r) => [String(r.rings)],
      order: (a, b) => Number(a) - Number(b),
    },
  ]
}

/** Whether a face row matches the search `query`. */
export const targetFaceMatches = (r: TargetFaceRow, query: string) =>
  matchesQuery([r.name, r.organization, ...r.events], query)

const length = (label: LinguiWording, mm: number | undefined, printed?: string): FieldRow[] =>
  mm === undefined
    ? []
    : [
        {
          label,
          value: { quantity: 'length', si: toSi('length', mm) },
          ...(printed && { printed }),
        },
      ]
const text = (label: LinguiWording, value: string | undefined): FieldRow[] =>
  value === undefined ? [] : [{ label, text: value }]
const yesNo = (i18n: I18n, v: boolean | undefined, unset?: string) =>
  v === undefined
    ? unset
    : v
      ? i18n._({ id: 'targets.yes', message: 'Yes' })
      : i18n._({ id: 'targets.no', message: 'No' })

const innerTenRule: Record<'touch' | 'cover', MessageDescriptor> = {
  touch: /*i18n*/ { id: 'targets.innerTenRule.touch', message: 'Counts when touched' },
  cover: /*i18n*/ { id: 'targets.innerTenRule.cover', message: 'Counts when covered' },
}

/** A ring's recorded colors after its label: " (black, line white)". */
const ringColours = (i18n: I18n, r: TargetFace['rings'][number]) => {
  const parts = [
    r.fill && colourWord(i18n, r.fill),
    r.line &&
      i18n._({
        id: 'targets.ringLine',
        message: 'line {colour}',
        values: { colour: colourWord(i18n, r.line) },
      }),
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : undefined
}

/** A ring's label: its value and, where recorded, its colors. */
const ringLabel = (i18n: I18n, r: TargetFace['rings'][number]): LinguiWording => {
  const colours = ringColours(i18n, r)
  return colours
    ? /*i18n*/ {
        id: 'targets.ringColors',
        message: 'Ring {value} ({colours})',
        values: { value: r.value, colours },
      }
    : /*i18n*/ { id: 'targets.ring', message: 'Ring {value}', values: { value: r.value } }
}

const withConfidence = (rows: FieldRow[], confidence: ValueConfidence | undefined): FieldRow[] =>
  confidence ? rows.map((row) => ({ ...row, confidence })) : rows

/** The face's facts under the page bar: federation, distances, outer diameter, black area, rings. */
export function targetFaceStrip(
  f: Omit<Face, 'provenance'> & { provenance?: TargetFace['provenance'] | undefined },
  i18n: I18n,
): StripItem[] {
  const outer = nth(f.rings, 0)
  const oval = outer.height !== undefined
  const of = (path: string) => recordFieldConfidence(f.provenance, path)
  const item = (icon: StripItem['icon'], label: MessageDescriptor, rows: FieldRow[]) =>
    rows[0] ? [{ icon, label: i18n._(label), row: rows[0] }] : []
  const labels = {
    federation: /*i18n*/ { id: 'targets.row.federation', message: 'Federation' },
    distance: /*i18n*/ { id: 'targets.row.distance', message: 'Distance' },
    outerDiameter: /*i18n*/ { id: 'targets.row.outerDiameter', message: 'Outer diameter' },
    blackArea: /*i18n*/ { id: 'targets.row.blackArea', message: 'Black area' },
    rings: /*i18n*/ { id: 'targets.row.rings', message: 'Rings' },
  }
  return [
    ...item('federation', labels.federation, text(labels.federation, f.organization)),
    ...item(
      'distance',
      labels.distance,
      withConfidence(
        [
          {
            label: labels.distance,
            text: faceDistances(f).join(', '),
            numeric: true,
            unit: 'm',
          },
        ],
        of('events.distance'),
      ),
    ),
    ...item(
      'diameter',
      oval
        ? /*i18n*/ { id: 'targets.strip.outerDiameterWidth', message: 'Outer diameter width' }
        : labels.outerDiameter,
      withConfidence(
        length(labels.outerDiameter, outer.diameter.value, outer.diameter.raw),
        of('rings'),
      ),
    ),
    ...item(
      'black',
      oval
        ? /*i18n*/ { id: 'targets.strip.blackAreaWidth', message: 'Black area width' }
        : labels.blackArea,
      withConfidence(
        length(labels.blackArea, f.blackDiameter.value, f.blackDiameter.raw),
        of('blackDiameter'),
      ),
    ),
    ...item(
      'rings',
      labels.rings,
      withConfidence(text(labels.rings, String(f.rings.length)), of('rings')),
    ),
  ]
}

/** The face's values beyond the strip: scoring and sheet, then the ring diameters outer to inner and the inner ten. */
export function targetFaceGroups(
  f: Omit<TargetFace, 'provenance'> & { provenance?: TargetFace['provenance'] | undefined },
  i18n: I18n,
): FieldGroup[] {
  const oval = nth(f.rings, 0).height !== undefined
  const unset = i18n._({ id: 'targets.notStated', message: 'Not stated' })
  const of = (path: string) => recordFieldConfidence(f.provenance, path)
  const ringsConfidence = of('rings')
  return [
    {
      title: /*i18n*/ { id: 'targets.group.target', message: 'Target' },
      rows: [
        ...withConfidence(
          length(
            /*i18n*/ { id: 'targets.row.blackAreaHeight', message: 'Black area height' },
            f.blackHeight?.value,
            f.blackHeight?.raw,
          ),
          of('blackHeight'),
        ),
        ...withConfidence(
          text(
            /*i18n*/ { id: 'targets.row.innerTenRule', message: 'Inner ten rule' },
            f.innerTen && (f.innerTen.rule ? i18n._(innerTenRule[f.innerTen.rule]) : unset),
          ),
          f.innerTen?.rule ? of('innerTen.rule') : undefined,
        ),
        ...withConfidence(
          text(
            /*i18n*/ { id: 'targets.row.tenthRingValues', message: 'Tenth-ring values' },
            yesNo(i18n, f.decimal, unset),
          ),
          f.decimal !== undefined ? of('decimal') : undefined,
        ),
        ...withConfidence(
          text(
            /*i18n*/ { id: 'targets.row.numeralsPrinted', message: 'Numerals printed' },
            yesNo(i18n, f.numerals, unset),
          ),
          f.numerals !== undefined ? of('numerals') : undefined,
        ),
        ...(f.paper
          ? withConfidence(
              [
                {
                  label: /*i18n*/ { id: 'targets.row.sheet', message: 'Sheet' },
                  text: `${f.paper.format && f.paper.format !== 'other' ? `${f.paper.format}, ` : ''}${f.paper.width.value} × ${f.paper.height.value} mm`,
                  numeric: true as const,
                },
              ],
              of('paper'),
            )
          : []),
        ...withConfidence(
          text(
            /*i18n*/ { id: 'targets.row.scoringCenters', message: 'Scoring centers on the sheet' },
            f.bulls && String(f.bulls.length),
          ),
          of('bulls'),
        ),
      ],
    },
    {
      title: oval
        ? /*i18n*/ { id: 'targets.group.ringDiametersWidth', message: 'Ring diameters width' }
        : /*i18n*/ { id: 'targets.group.ringDiameters', message: 'Ring diameters' },
      rows: [
        ...withConfidence(
          f.rings.flatMap((r) => [
            ...length(ringLabel(i18n, r), r.diameter.value, r.diameter.raw),
            ...length(
              /*i18n*/ {
                id: 'targets.ringHeight',
                message: 'Ring {value} height',
                values: { value: r.value },
              },
              r.height?.value,
              r.height?.raw,
            ),
          ]),
          ringsConfidence,
        ),
        ...withConfidence(
          length(
            /*i18n*/ { id: 'targets.row.innerTen', message: 'Inner ten' },
            f.innerTen?.diameter.value,
            f.innerTen?.diameter.raw,
          ),
          of('innerTen.diameter'),
        ),
        ...withConfidence(
          length(
            /*i18n*/ { id: 'targets.row.innerTenHeight', message: 'Inner ten height' },
            f.innerTen?.height?.value,
            f.innerTen?.height?.raw,
          ),
          of('innerTen.height'),
        ),
      ],
    },
  ]
}

/** A face event: from its target mapping and discipline where one maps it, else the event alone. */
export type FaceEventRow = {
  id: string
  /** The discipline record's id; absent where no listed discipline maps the event. */
  disciplineId?: string
  federation: string
  number?: string
  /** The discipline's name, else the event's. */
  discipline: string
  stage?: string
  /** As the rule book prints it, else the meters. */
  distance: { raw?: string | undefined; metres: number }
  /** Gauge diameter, mm. */
  gauge?: number
  shotCount?: number
  category?: string
  scoring?: TargetFace['events'][number]['scoring']
  section?: string
}

type EventMapping = Pick<
  TargetMapping,
  'id' | 'discipline' | 'event' | 'stage' | 'gauge' | 'shotCount'
> &
  Partial<Pick<TargetMapping, 'provenance'>>

function disciplineKeyOf(
  d: DisciplineSummary | undefined,
  e: Face['events'][number],
  federation: string,
): DisciplineKey {
  return {
    federation,
    number: d?.number,
    name: d?.name ?? e.name,
    category: d?.category ?? e.category,
    distanceMm: d?.distanceMm ?? e.distance.value,
  }
}

/** The event's section, else the page the mapping's source cites for the event. */
function sectionOf(e: Face['events'][number], m: EventMapping | undefined) {
  return e.section ?? m?.provenance?.sources.find((x) => x.fields?.includes('event'))?.page
}

/** The discipline's federation by its abbreviation, else the event's or the face's organization. */
function federationOf(
  f: Pick<Face, 'organization' | 'events'>,
  e: Face['events'][number],
  d: DisciplineSummary | undefined,
  abbreviation: ReadonlyMap<string, string>,
) {
  return d ? (abbreviation.get(d.federation) ?? d.federation) : (e.organization ?? f.organization)
}

/** The row of event `e` for its mapping `m`, with its sort key; the event alone without a mapping. */
function eventRow(
  f: Pick<Face, 'organization' | 'events'>,
  e: Face['events'][number],
  m: EventMapping | undefined,
  byId: ReadonlyMap<string, DisciplineSummary>,
  abbreviation: ReadonlyMap<string, string>,
  event: Pick<FaceEventRow, 'distance' | 'category' | 'scoring'>,
): FaceEventRow & { key: DisciplineKey } {
  const d = m && byId.get(m.discipline)
  const gauge = m?.gauge ?? e.gauge
  const section = sectionOf(e, m)
  const federation = federationOf(f, e, d, abbreviation)
  return {
    key: disciplineKeyOf(d, e, federation),
    id: m?.id ?? e.id,
    ...(d && { disciplineId: d.id }),
    federation,
    ...(d?.number && { number: d.number }),
    discipline: d?.name ?? e.name,
    ...(m?.stage && { stage: m.stage }),
    ...(gauge && { gauge: gauge.value }),
    ...(m?.shotCount && { shotCount: m.shotCount }),
    ...(section && { section }),
    ...event,
  }
}

/** One row per event of the face (one per mapping where several map it), in the order of `compareDisciplines`, then by stage. */
export function faceEventRows(
  f: Pick<Face, 'organization' | 'events'>,
  mappings: readonly EventMapping[],
  disciplines: readonly DisciplineSummary[],
  federations: readonly FederationSummary[],
): FaceEventRow[] {
  const byId = new Map(disciplines.map((d) => [d.id, d]))
  const abbreviation = new Map(federations.map((x) => [x.id, x.abbreviation]))
  return f.events
    .flatMap((e) => {
      const own = mappings.filter((m) => m.event === e.id)
      const event = {
        distance: { raw: e.distance.raw, metres: toSi('length', e.distance.value) },
        ...(e.category && { category: e.category }),
        ...(e.scoring && { scoring: e.scoring }),
      }
      return (own.length > 0 ? own : [undefined]).map((m) =>
        eventRow(f, e, m, byId, abbreviation, event),
      )
    })
    .sort((a, b) => compareDisciplines(a.key, b.key) || compareNames(a.stage ?? '', b.stage ?? ''))
    .map(({ key: _, ...row }) => row)
}
