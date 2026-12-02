import type {
  BulletItem,
  CaliberClassItem,
  CartridgeItem,
  CaseItem,
  CatalogueKind,
  DisciplineItem,
  EventTypeItem,
  FederationItem,
  ManufacturerItem,
  PowderItem,
  PrimerItem,
  RecordOfKind,
  TargetFaceItem,
  TargetMappingItem,
} from '@rangefoundry/catalog'
import type {
  Bullet,
  CaliberClass,
  Cartridge,
  CatalogueCase,
  CatalogueCaseCapacity,
  DataSet,
  Discipline,
  EventType,
  Federation,
  Manufacturer,
  Powder,
  Primer,
  TargetFace,
  TargetMapping,
} from '@rangefoundry/schema'

// the Catalogue interface and its types belong to the catalog package; this entry passes them on with openCatalogue
export type {
  BulletItem,
  BulletQuery,
  CaliberClassItem,
  CartridgeItem,
  CartridgeQuery,
  CaseItem,
  CaseQuery,
  Catalogue,
  Catalogued,
  CatalogueKind,
  CataloguePage,
  DisciplineItem,
  EventTypeItem,
  FederationItem,
  ManufacturerItem,
  Paging,
  PowderInteriorItem,
  PowderItem,
  PowderQuery,
  PrimerItem,
  PrimerQuery,
  RecordOfKind,
  TargetFaceItem,
  TargetMappingItem,
} from '@rangefoundry/catalog'

/**
 * A row of the index: the list item, its order key (`sortKey` of the schema package) and search
 * key (`searchKey`). Rows are stored in the default order of their list.
 */
export interface IndexRow<T> {
  item: T
  sortKey: string
  search: string
  /** Id of the data set the row comes from; absent on a row of the built-in catalog. */
  origin?: string
  /** On a data set row: the ids of the built-in records it is a related entry of (`bulletRelatedKeys`, `powderRelatedKeys`), absent when it has none. */
  related?: string[]
}

/** The layout of the index and the record file; a file of another format is refused. */
export const catalogueFormat = 1

/**
 * The version of what `derive.ts` computes (list items, sort and search keys, revisions). Raise it
 * with any change to those, so a build made by older code is refused instead of read as current.
 */
export const deriveVersion = 7

/** The first fields of the index and of the record file: what built them. */
export interface CatalogueHeader {
  format: typeof catalogueFormat
  derive: typeof deriveVersion
}

/** The typed summary index: every list of the catalogue, each in its default order. */
export interface CatalogueIndex extends CatalogueHeader {
  cartridges: IndexRow<CartridgeItem>[]
  manufacturers: IndexRow<ManufacturerItem>[]
  powders: IndexRow<PowderItem>[]
  primers: IndexRow<PrimerItem>[]
  bullets: IndexRow<BulletItem>[]
  cases: IndexRow<CaseItem>[]
  targetFaces: IndexRow<TargetFaceItem>[]
  federations: IndexRow<FederationItem>[]
  disciplines: IndexRow<DisciplineItem>[]
  targetMappings: IndexRow<TargetMappingItem>[]
  caliberClasses: IndexRow<CaliberClassItem>[]
  eventTypes: IndexRow<EventTypeItem>[]
  /** The capacity record ids of each cartridge that has any, ordered by id. */
  capacities: Record<string, string[]>
}

/** The record file: the header and every record by id, one map per kind. */
export type RecordFile = CatalogueHeader & {
  [K in CatalogueKind]: Record<string, RecordOfKind[K]>
}

/** The records a catalogue is built from; `Bundle` of `@rangefoundry/catalog` has them. */
export interface CatalogueSource {
  cartridges: Cartridge[]
  manufacturers: Manufacturer[]
  powders: Powder[]
  primers: Primer[]
  bullets: Bullet[]
  cases: CatalogueCase[]
  capacities: CatalogueCaseCapacity[]
  targetFaces: TargetFace[]
  federations: Federation[]
  disciplines: Discipline[]
  targetMappings: TargetMapping[]
  caliberClasses: CaliberClass[]
  /** Absent: none, as in a bundle without event types. */
  eventTypes?: EventType[] | undefined
}

/** What `openCatalogue` opens: the index and the record file, or a function that reads it on first `get`. */
export interface CatalogueData {
  index: CatalogueIndex
  /** The record file, or a function that reads it. */
  records: RecordFile | (() => RecordFile)
  /** Data sets opened with the catalogue: their rows join its lists, their records answer `get`. */
  sets?: readonly SetData[] | undefined
}

/** The record kinds a data set holds, by their list in the index. */
export const setKinds = {
  manufacturers: 'manufacturer',
  powders: 'powder',
  bullets: 'bullet',
} as const

/** A list of the index that data sets add rows to. */
export type SetList = keyof typeof setKinds

/** The header of a data set's index and record file: what built them and the id of the set. */
export interface SetHeader extends CatalogueHeader {
  /** Id of the data set. */
  set: string
}

/** The index of a data set: the rows of its records that are not retired, each list in its default order. */
export type SetIndex = SetHeader & Pick<CatalogueIndex, SetList>

/** The record file of a data set: every record by id, retired ones included. */
export type SetRecordFile = SetHeader & {
  [L in SetList as (typeof setKinds)[L]]: Record<string, RecordOfKind[(typeof setKinds)[L]]>
}

/** A data set as `openCatalogue` opens it: its index and its record file, or a function that reads it. */
export interface SetData {
  /** The index of the set. */
  index: SetIndex
  /** The record file of the set, or a function that reads it. */
  records: SetRecordFile | (() => SetRecordFile)
}

/** The records a data set's index and record file are built from: its manifest and its own records. */
export interface SetSource {
  /** The manifest `set.json`. */
  set: DataSet
  /** The set's own manufacturers. */
  manufacturers: Manufacturer[]
  /** The set's powders, retired ones included. */
  powders: Powder[]
  /** The set's bullets, retired ones included. */
  bullets: Bullet[]
}
