/** A length in mm, as the quantity objects of a target face record carry it. */
export interface FaceLength {
  value: number
}

/** The ring fields the face figure reads; a `TargetFace` record fits. */
export interface FaceRing {
  value: number
  diameter: FaceLength
  /** Height of an oval ring; absent: a circle. */
  height?: FaceLength | undefined
  /**
   * `square`: a square of edge `diameter`; `stadium`: straight sides and half circle ends of the
   * radius `diameter / 2`; absent or `circle`: a circle or oval.
   */
  shape?: 'circle' | 'square' | 'stadium' | undefined
  fill?: string | undefined
  line?: string | undefined
}

/** The fields of a target face the figure reads; a `TargetFace` record fits. */
export interface FaceShape {
  /** Outer to inner. */
  rings: FaceRing[]
  innerTen?: { diameter: FaceLength; height?: FaceLength | undefined } | undefined
  blackDiameter: FaceLength
  blackHeight?: FaceLength | undefined
  /** Sheet the faces are printed on, as it lies upright. */
  paper?: { width: FaceLength; height: FaceLength } | undefined
  /** Scoring centers of a sheet with several faces, from the sheet center (x right, y up). */
  bulls?: readonly { x: FaceLength; y: FaceLength }[] | undefined
}

/**
 * An ellipse, or a rectangle when `square`, or a stadium when `stadium`, centered on the scoring
 * center, radii in mm.
 */
export interface FaceEllipse {
  rx: number
  ry: number
  /** The shape is a rectangle of half-width `rx` and half-height `ry`, not an ellipse. */
  square?: true
  /** The shape is a rectangle of half-width `rx` and half-height `ry` with half circle ends of the radius `rx`. */
  stadium?: true
  /** Ring value of the ring the ellipse is drawn for; absent for the paper, the black area and the inner ten. */
  ring?: number
  /** A color name of the face record, or `white` and `black`. */
  colour: string
}

/** A rectangle in drawing mm (y down). */
export interface FaceRect {
  x: number
  y: number
  width: number
  height: number
}

/** The face as ellipses in drawing order, with the frame around it. */
export interface FaceFigure {
  /** Frame in mm: the sheet, or the outer ring of every bull, and a margin. */
  frame: FaceRect
  /** The sheet around the sheet center, where the record has one. */
  paper?: FaceRect
  /** Center of each drawn face in drawing mm (y down): every bull of a sheet, else the face center. */
  bulls: { x: number; y: number }[]
  /** Paper inside the outer ring, then the colored zones (or the black area), filled. */
  zones: FaceEllipse[]
  /** Ring lines outer to inner, then the inner ten, stroked. */
  lines: FaceEllipse[]
}

const ellipse = (
  d: number,
  height: number | undefined,
  colour: string,
  ring?: number,
  shape?: FaceRing['shape'],
) => ({
  rx: d / 2,
  ry: (height ?? d) / 2,
  colour,
  ...(ring !== undefined && { ring }),
  ...(shape === 'square' && { square: true as const }),
  ...(shape === 'stadium' && { stadium: true as const }),
})

/**
 * A target face laid out from its record: the paper inside the outer ring, the zones in their
 * recorded colors (else the black area), the ring lines and the inner ten, drawn on each bull of
 * the record's sheet. Radii are the half of the recorded diameters and heights. A ring line on a
 * black zone is white, else black or the ring's own line color.
 */
export function targetFaceFigure(face: FaceShape): FaceFigure {
  const outer = face.rings[0]
  if (!outer) throw new Error('A target face needs at least one ring.')
  const w = outer.diameter.value
  const h = outer.height?.value ?? w
  const pad = w * 0.02
  const black = face.blackDiameter.value
  const fills = face.rings.some((r) => r.fill)
  // white on the black zone outside the line
  const onBlack = (i: number, d: number) =>
    fills ? face.rings[i - 1]?.fill === 'black' : d <= black
  const line = (i: number, d: number, colour?: string) =>
    colour ?? (onBlack(i, d) ? 'white' : 'black')
  const inner = face.innerTen
  // the black area and the inner ten take the shape of a stadium face
  const stadium = outer.shape === 'stadium' ? 'stadium' : undefined
  const bulls = face.bulls?.map((b) => ({ x: b.x.value, y: -b.y.value })) ?? [{ x: 0, y: 0 }]
  const paper = face.paper && {
    x: -face.paper.width.value / 2,
    y: -face.paper.height.value / 2,
    width: face.paper.width.value,
    height: face.paper.height.value,
  }
  const boxes = [
    ...bulls.map((b) => ({ x: b.x - w / 2, y: b.y - h / 2, width: w, height: h })),
    ...(paper ? [paper] : []),
  ]
  const left = Math.min(...boxes.map((b) => b.x)) - pad
  const top = Math.min(...boxes.map((b) => b.y)) - pad
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad
  return {
    frame: { x: left, y: top, width: right - left, height: bottom - top },
    ...(paper && { paper }),
    bulls,
    zones: [
      ellipse(w, outer.height?.value, 'white', undefined, outer.shape),
      ...(fills
        ? face.rings.map((r) =>
            ellipse(r.diameter.value, r.height?.value, r.fill ?? 'white', r.value, r.shape),
          )
        : [ellipse(black, face.blackHeight?.value, 'black', undefined, stadium)]),
    ],
    lines: [
      ...face.rings.map((r, i) =>
        ellipse(
          r.diameter.value,
          r.height?.value,
          line(i, r.diameter.value, r.line),
          r.value,
          r.shape,
        ),
      ),
      ...(inner
        ? [
            ellipse(
              inner.diameter.value,
              inner.height?.value,
              line(face.rings.length, inner.diameter.value),
              undefined,
              stadium,
            ),
          ]
        : []),
    ],
  }
}
