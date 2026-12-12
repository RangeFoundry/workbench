/** The outer ring's square gives perspective and scale in one; pure, no React or DOM. */
import {
  type CalibrationReference,
  type ShotGroup,
  type TargetFace,
  type TargetSheet,
  toSi,
} from '@rangefoundry/schema'
import { applyMatrix, rectangleCorners, solveHomography } from '@rangefoundry/shot-groups'
import type { FaceGeometry, FacePlane, ReferenceObjectFit } from '@rangefoundry/target-recognition'
import { type FederationData, mappingOf } from './face-disciplines.ts'
import { nth } from './nth.ts'
import { faceAlignment } from './ring-scoring.ts'
import { type Matrix, mul3, type Point } from './target-geometry.ts'

export type FoundFace = Pick<FacePlane, 'centre' | 'corners' | 'outer'> & {
  /** Id of the face record; absent for a plane from a typed diameter. */
  id?: string | undefined
  /** Id of the event the user chose; absent: the group's discipline, else an event at the group's distance. */
  event?: string
  /** Id of the federation that publishes the face. */
  federation?: string | undefined
  /** The events of the face with their distances, m, and the federation of an event of another one. */
  events?: ReadonlyArray<{ id: string; distance: number; federation?: string | undefined }> | undefined
  /** Index of the record's bull found, where the other faces of its sheet tell it. */
  bull?: number | undefined
}

/** The federation the user chose for the Discipline list, and the federations' disciplines and mappings. */
export type FaceScope = { federation?: string | undefined; data?: FederationData | undefined }

/** `sheet` calibrated on `found`; the active group `groupId` takes the face for ring scoring. */
export function calibrateSheetOnFace(
  sheet: TargetSheet,
  groupId: string | undefined,
  found: FoundFace,
  scope: FaceScope = {},
): TargetSheet {
  return {
    ...sheet,
    references: [faceReference(found)],
    targetRotation: 0,
    targetOrigin: { x: found.centre.x, y: found.centre.y },
    groups: sheet.groups.map((g) =>
      g.id === groupId ? groupFaceChoice(withoutBull(g), found, scope) : withoutBull(g),
    ),
  }
}

/** `sheet` with every group's bull dropped: a bull holds only while the origin and axes are those of its face. */
export function withoutBulls(sheet: TargetSheet): TargetSheet {
  return { ...sheet, groups: sheet.groups.map(withoutBull) }
}

function withoutBull(g: ShotGroup): ShotGroup {
  if (g.face?.bull === undefined) return g
  const { bull: _, ...face } = g.face
  return { ...g, face }
}

/** `sheet` calibrated on a detected reference object (coin, ID-1 card, cartridge or mm ruler); groups keep their face, without its bull. */
export function calibrateSheetOnObject(
  sheet: TargetSheet,
  object: Pick<ReferenceObjectFit, 'centre' | 'calibration'>,
): TargetSheet {
  const cal = object.calibration
  const reference: CalibrationReference =
    cal.kind === 'rectangle'
      ? {
          kind: 'rectangle',
          corners: [
            { x: cal.corners[0].x, y: cal.corners[0].y },
            { x: cal.corners[1].x, y: cal.corners[1].y },
            { x: cal.corners[2].x, y: cal.corners[2].y },
            { x: cal.corners[3].x, y: cal.corners[3].y },
          ],
          width: toSi('length', cal.widthMm),
          height: toSi('length', cal.heightMm),
        }
      : {
          kind: 'line',
          a: { x: cal.a.x, y: cal.a.y },
          b: { x: cal.b.x, y: cal.b.y },
          length: toSi('length', cal.lengthMm),
        }
  const targetRotation =
    reference.kind === 'rectangle'
      ? uprightRotation(reference.corners, reference.width, reference.height, object.centre)
      : 0
  return {
    ...withoutBulls(sheet),
    references: [reference],
    targetRotation,
    targetOrigin: { x: object.centre.x, y: object.centre.y },
  }
}

/** Counter-clockwise target rotation (rad) that aligns target +X with photo +x at `centre` for a rectangle reference. */
function uprightRotation(
  corners: readonly [Point, Point, Point, Point],
  width: number,
  height: number,
  centre: Point,
): number {
  try {
    const h = solveHomography(corners, rectangleCorners(width, height))
    const o = applyMatrix(h, centre)
    const ex = applyMatrix(h, { x: centre.x + 1, y: centre.y })
    const angle = Math.atan2(ex.y - o.y, ex.x - o.x)
    return Number.isFinite(angle) && Math.abs(angle) > 1e-6 ? angle : 0
  } catch {
    return 0
  }
}

/** The square about the outer ring as the rectangle reference, its side in m. */
function faceReference(found: FoundFace): TargetSheet['references'][number] {
  const size = toSi('length', 2 * found.outer)
  const [a, b, c, d] = found.corners
  const corner = (p: Point) => ({ x: p.x, y: p.y })
  return {
    kind: 'rectangle',
    corners: [corner(a), corner(b), corner(c), corner(d)],
    width: size,
    height: size,
  }
}

/** The same face keeps its event and marks; another starts afresh with the user's event, the discipline or `eventAt`; either takes the bull found, as the origin moves to it. */
function groupFaceChoice(g: ShotGroup, found: FoundFace, scope: FaceScope): ShotGroup {
  if (found.id === undefined) return g
  const bull = found.bull === undefined ? {} : { bull: found.bull }
  if (g.face?.id === found.id && !found.event) return { ...g, face: { ...g.face, ...bull } }
  const mappings = scope.data?.mappings ?? []
  const discipline = mappingOf(mappings, g.face)?.discipline
  const kept = mappings.find((m) => m.discipline === discipline && m.face === found.id)?.event
  const event = found.event ?? kept ?? eventAt(g.distance, found, scope)
  const marks = g.face?.id === found.id ? g.face.marks : undefined
  return { ...g, face: { id: found.id, ...(event && { event }), ...(marks && { marks }), ...bull } }
}

/** `distance` in m; undefined when no federation shoots it there or several others do: no federation is guessed. */
function eventAt(distance: number, found: FoundFace, { federation }: FaceScope) {
  const near = (found.events ?? []).filter((e) => Math.abs(e.distance - distance) < 0.5)
  const of = (e: (typeof near)[number]) => e.federation ?? found.federation
  if (federation) return near.find((e) => of(e) === federation)?.id
  const own = near.find((e) => !e.federation)
  if (own) return own.id
  return new Set(near.map(of)).size === 1 ? nth(near, 0).id : undefined
}

/** A sheet of several faces placed whole on its bull at the origin: a run searches every face of the photo and keeps a hole far from the others. */
export function placedWhole(group: ShotGroup | undefined, record: TargetFace | undefined): boolean {
  const choice = group?.face
  return !!choice && !choice.marks && choice.bull !== undefined && !!record?.bulls?.[choice.bull]
}

/** Photo px to face mm, x right and y up from the face center, only where one face lies on the sheet as known; a face on a sheet calibrated otherwise is centered on an origin that may be anywhere. */
export function faceGeometry(o: {
  sheet: TargetSheet
  group: ShotGroup | undefined
  record: TargetFace | undefined
  /** Photo px to target m of the sheet's calibration. */
  toTarget: Matrix | undefined
}): FaceGeometry | undefined {
  const { sheet, group, record, toTarget } = o
  const choice = group?.face
  if (!toTarget || !group || !choice || !record || record.id !== choice.id) return undefined
  if (placedWhole(group, record)) return undefined
  const outer = nth(record.rings, 0).diameter.value / 2
  const size = toSi('length', 2 * outer)
  const onFace = sheet.references.some(
    (r) => r.kind === 'rectangle' && Math.abs(r.width - size) < 1e-9 && Math.abs(r.height - size) < 1e-9,
  )
  if (!choice.marks && !onFace && !group.aim) return undefined
  try {
    const a = faceAlignment(record, choice.marks, choice.marks || !onFace ? group.aim : undefined)
    const k = 1 / toSi('length', a.scale)
    return {
      toFace: mul3([k, 0, -k * a.centre.x, 0, k, -k * a.centre.y, 0, 0, 1], toTarget),
      outer,
      black: record.blackDiameter.value / 2,
      rings: record.rings.map((r) => r.diameter.value / 2),
    }
  } catch {
    return undefined
  }
}
