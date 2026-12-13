/** Messages between the target editor and the hole detection worker, in photo px of the turned photo. */
import type { TargetFace } from '@rangefoundry/schema'
import type {
  FaceGeometry,
  FaceSearch,
  FlaggedRegion,
  HoleExample,
  HoleProposal,
  ReferenceCartridge,
  ReferenceObjectFit,
} from '@rangefoundry/target-recognition'
import type { QualityIssue, TargetLayout } from './photo-quality.ts'
import type { Point } from './target-geometry.ts'

export type Rgb = { r: number; g: number; b: number }

export type Photo = {
  photo: Blob
  /** The photo's size as the editor shows it; a decode of another size is refused. */
  width: number
  height: number
  /** The photo's turn on screen, rad counter-clockwise about its middle. */
  photoRotation: number
}

type Search = {
  /** The marked region; absent: the paper the module finds in the whole turned photo. */
  region?: Point[]
  /** The face recognized or chosen: the print filters and the black area as background. */
  face?: FaceGeometry
  /** The face is one of several on the sheet: its outline is the region, so their holes stay out. */
  faceOnly?: boolean
  /** A sheet of several faces placed whole: a hole far from the others is a shot. */
  fliers?: boolean
  pxPerM: number
  /** Expected hole diameter, m. */
  holeDiameter: number
  minContrast: number
  /** The site root the served model loads under (`modelRoot`); absent: the classical detector. */
  model?: string | undefined
  /** The run sizes the holes for the scale (`sizeByHoles`): the classical detector answers, since it measures each hole. */
  measure?: boolean
}

export type WorkerRequest =
  | (Photo &
      Search & {
        kind: 'detect'
        backing?: Rgb
        polarity?: 'dark' | 'light'
        /** Try hole sizes around `holeDiameter` (the bullet) and keep the one the holes show (`autoDetect`). */
        auto?: boolean
      })
  /** `pxPerMm` is the photo's known scale, `holeDiameter` (m) the bullet's, for the face search and the quality check's hole size; `cartridges` gives candidate catalogue cartridges for reference-object scale; `layout` is a hint for the check. */
  | (Photo & {
      kind: 'face'
      faces: TargetFace[]
      pxPerMm?: number
      holeDiameter?: number
      cartridges?: ReferenceCartridge[] | undefined
      layout?: TargetLayout | undefined
    })
  /** Detection from the hole under `at` (`detectFromExample`); `holeDiameter` sets the sizes it tries. */
  | (Photo & Search & { kind: 'example'; at: Point })

export type WorkerReply =
  | { kind: 'progress'; done: number }
  /** The set model did not load in time or did not match its manifest; the classical detector answers. */
  | { kind: 'fallback' }
  | {
      kind: 'proposals'
      proposals: HoleProposal[]
      flagged: FlaggedRegion[]
      /** The hole size an auto or example run kept, m; absent when it kept none. */
      holeDiameter?: number
      /** What the picked hole showed; absent when no hole was found there. */
      example?: HoleExample
    }
  /** The search on the photo's px (`fits` is empty when no face is proposed), an optional reference object on the target plane, the photo's quality problems, the paper's outline, photo px, and whether it has an edge (`paperEdge`). */
  | {
      kind: 'face'
      search: FaceSearch<TargetFace>
      referenceObject?: ReferenceObjectFit | undefined
      quality: QualityIssue[]
      paper: Point[]
      paperEdge: boolean
    }
  | { kind: 'error'; message: string }
