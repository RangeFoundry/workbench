import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DataError, NoInputError } from './errors.ts'
import { systemErrorCode } from './system-error.ts'

/** Provenance class of a load row: a load table a maker printed (with or without a pressure), independent measurement with method stated, or anything else. */
export const sourceClasses = ['maker-tested', 'independent', 'other'] as const

/** One of {@link sourceClasses}. */
export type SourceClass = (typeof sourceClasses)[number]

/** One load row: records by id, the load and the printed result. */
export interface Row {
  /** 1-based line in its file. */
  line: number
  cartridge: string
  bullet: string
  powder: string
  /** Charge, g. */
  charge: number
  /** Printed muzzle velocity, m/s; a velocity printed at `muzzleDistance` is corrected to the muzzle before the error. */
  velocity: number
  /** The velocity as printed where `velocity` is corrected to the muzzle, m/s. */
  printedVelocity?: number | undefined
  /** Printed peak pressure, bar. */
  pressure?: number | undefined
  /** Barrel length, mm. */
  barrel?: number | undefined
  /** Propellant temperature, degC. */
  temperature?: number | undefined
  /** Cartridge overall length, mm. */
  coal?: number | undefined
  /** The basis the printed peak pressure was measured on (free text): pressure errors are grouped by it, `unstated` without one. */
  pressureBasis?: string | undefined
  /** Bullet bearing length, mm, carried, not read yet. */
  bearing?: number | undefined
  /** Distance of the measuring point from the muzzle, m: the printed velocity is corrected to the muzzle. */
  muzzleDistance?: number | undefined
  /** Session, rifle and lot ids (free text): the fit groups the rows into sessions by them. */
  session?: string | undefined
  rifle?: string | undefined
  lot?: string | undefined
  /** Printed bullet mass, g, of a published row whose bullet is a stand-in. */
  bulletMass?: number | undefined
  /** The bullet as a published table prints it (free text): a row whose bullet is a stand-in is grouped by the construction its words name. */
  printedBullet?: string | undefined
  /** A free label of the source table: carried with the row, part of a result only as a factor key of `--pressure-factor table` or `table-cartridge` and as the source of a charge elasticity ladder. */
  table?: string | undefined
  /** Provenance class of the row (`maker-tested`, `independent` or `other`); defaults to `other` when omitted. */
  sourceClass?: SourceClass | undefined
}

/** The source class of `row`, defaulting to `other` when omitted. */
export const sourceClassOf = (row: Row): SourceClass => row.sourceClass ?? 'other'

/** The rows of a path and the bytes they were read from. */
export interface RowFiles {
  rows: Row[]
  /** The content of each file, in the order the rows were read. */
  files: Buffer[]
}

/** The columns of a rows file, with the kind of value each takes. */
const columns = {
  cartridge: 'id',
  bullet: 'id',
  powder: 'id',
  charge_g: 'positive',
  velocity_ms: 'positive',
  pressure_bar: 'positive',
  barrel_mm: 'positive',
  temperature_c: 'temperature',
  coal_mm: 'positive',
  bearing_mm: 'positive',
  muzzle_distance_m: 'positive',
  pressure_basis: 'text',
  session: 'text',
  rifle: 'text',
  lot: 'text',
  table: 'text',
  source_class: 'sourceClass',
} as const
type Column = keyof typeof columns
const isColumn = (name: string): name is Column => Object.hasOwn(columns, name)
const required: Column[] = ['cartridge', 'bullet', 'powder', 'charge_g', 'velocity_ms']
/** Most problems one file reports before the rest is counted only. */
const reportLimit = 10

/** One cell: a double-quoted field (doubled quotes inside) or plain text, and what ends it. */
const cellPattern = /(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r?\n|$)/y

/** The fields of the CSV records of `text`: commas, double-quoted fields, LF or CRLF; blank lines are skipped. */
function records(text: string, name: string): { fields: string[]; line: number }[] {
  const out: { fields: string[]; line: number }[] = []
  let fields: string[] = []
  let line = 1
  let start = 1
  for (let at = 0; ; ) {
    cellPattern.lastIndex = at
    const m = cellPattern.exec(text)
    if (!m) throw new DataError(`${name}:${line}: a quote is misplaced or not closed`)
    const [whole, quoted, plain = '', end] = m
    fields.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'))
    line += whole.split('\n').length - 1
    at += whole.length
    if (end === ',') continue
    if (fields.length > 1 || fields[0] !== '') out.push({ fields, line: start })
    fields = []
    start = line
    if (end === '') return out
  }
}

const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/

/** Whether `value` is a recognized validation source class. */
function isSourceClass(value: string): value is SourceClass {
  return sourceClasses.some((c) => c === value)
}

/** `value` as a source class when recognized, else undefined. */
function parseSourceClass(value: string): SourceClass | undefined {
  return isSourceClass(value) ? value : undefined
}

/** The problem with a value of the kind `kind`, or undefined. The value itself is never quoted. */
function valueProblem(kind: (typeof columns)[Column], value: string): string | undefined {
  if (kind === 'text') return undefined
  if (kind === 'id') return value === '' ? 'is empty' : undefined
  if (kind === 'sourceClass')
    return value === '' || isSourceClass(value)
      ? undefined
      : `must be one of ${sourceClasses.join(', ')}`
  return value === '' ? undefined : numberProblem(kind, value)
}

/** The problem with a non-empty value of a number kind, or undefined. */
function numberProblem(kind: (typeof columns)[Column], value: string): string | undefined {
  // Number() also reads 0x1F, 0b11 and 0o7: only decimal and exponent forms are numbers here
  const x = decimal.test(value) ? Number(value) : Number.NaN
  if (!Number.isFinite(x)) return 'is not a number'
  if (kind === 'positive' && x <= 0) return 'must be above 0'
  return kind === 'temperature' && x <= -273.15 ? 'must be above -273.15' : undefined
}

/** The problems of the cells of one record, as `column: problem`. */
function cellProblems(fields: string[], header: Column[]): string[] {
  return header.flatMap((name, i) => {
    const value = (fields[i] ?? '').trim()
    const problem = valueProblem(columns[name], value)
    if (problem) return [`${name} ${problem}`]
    return value === '' && required.includes(name) ? [`${name} is empty`] : []
  })
}

/** `fields` as a row, or the problems of its cells. */
function toRow(
  fields: string[],
  line: number,
  header: Column[],
): { row: Row } | { problems: string[] } {
  if (fields.length !== header.length)
    return { problems: [`has ${fields.length} fields, the header has ${header.length}`] }
  const problems = cellProblems(fields, header)
  if (problems.length > 0) return { problems }
  const cell = (name: Column) => {
    const i = header.indexOf(name)
    return i < 0 ? '' : (fields[i] ?? '').trim()
  }
  const num = (name: Column) => (cell(name) === '' ? undefined : Number(cell(name)))
  return {
    row: {
      line,
      cartridge: cell('cartridge'),
      bullet: cell('bullet'),
      powder: cell('powder'),
      charge: Number(cell('charge_g')),
      velocity: Number(cell('velocity_ms')),
      pressure: num('pressure_bar'),
      barrel: num('barrel_mm'),
      temperature: num('temperature_c'),
      coal: num('coal_mm'),
      bearing: num('bearing_mm'),
      muzzleDistance: num('muzzle_distance_m'),
      pressureBasis: cell('pressure_basis') || undefined,
      session: cell('session') || undefined,
      rifle: cell('rifle') || undefined,
      lot: cell('lot') || undefined,
      table: cell('table') || undefined,
      sourceClass: parseSourceClass(cell('source_class')),
    },
  }
}

/** The header columns of a file, or the problem with its header. */
function headerOf(fields: string[]): Column[] | string {
  const names = fields.map((f) => f.trim())
  // a first line without any required name is data, whose values are never printed
  if (!required.some((r) => names.includes(r)))
    return `the first line is not a header: it names none of ${required.join(', ')}`
  const unknown = names.flatMap((n, i) => (isColumn(n) ? [] : [n || `(empty, column ${i + 1})`]))
  if (unknown.length > 0) return `the header has unknown column(s) ${unknown.join(', ')}`
  if (new Set(names).size !== names.length) return 'the header repeats a column'
  const missing = required.filter((r) => !names.includes(r))
  return missing.length > 0 ? `the header lacks ${missing.join(', ')}` : names.filter(isColumn)
}

/** The rows of one CSV file's text; a `DataError` lists each problem as file, line and reason. */
export function parseRows(text: string, name: string): Row[] {
  const [head, ...body] = records(text.replace(/^\uFEFF/, ''), name)
  if (!head) throw new DataError(`${name}: the file is empty`)
  const header = headerOf(head.fields)
  if (typeof header === 'string') throw new DataError(`${name}:${head.line}: ${header}`)
  const rows: Row[] = []
  const problems: string[] = []
  for (const { fields, line } of body) {
    const parsed = toRow(fields, line, header)
    if ('row' in parsed) rows.push(parsed.row)
    else problems.push(`${name}:${line}: ${parsed.problems.join('; ')}`)
  }
  if (problems.length > 0)
    throw new DataError(
      [
        ...problems.slice(0, reportLimit),
        ...(problems.length > reportLimit ? [`${problems.length - reportLimit} more`] : []),
      ].join('\n'),
    )
  return rows
}

/** The `.csv` files of a folder in name order, or the file itself. */
function filesOf(path: string): string[] {
  let isDirectory: boolean
  try {
    isDirectory = statSync(path).isDirectory() // NOSONAR: the path is the argument the user gave
  } catch {
    throw new NoInputError('the --rows path (or BALLISTICS_ROWS) does not exist')
  }
  if (!isDirectory) return [path]
  const names = readdirSync(path) // NOSONAR: as above
    .filter((n) => /\.csv$/i.test(n))
    .toSorted()
  if (names.length === 0)
    throw new NoInputError('the --rows folder (or BALLISTICS_ROWS) holds no .csv file')
  return names.map((n) => join(path, n))
}

/** The bytes of a rows file, or of standard input for 0. */
function read(file: string | 0) {
  try {
    return readFileSync(file) // NOSONAR: the path is the argument the user gave
  } catch (error) {
    throw new NoInputError(`the rows cannot be read: ${systemErrorCode(error)}`)
  }
}

/** Reads the rows of a file, of every `.csv` file of a folder, or of standard input for `-`. */
export function readRows(path: string): RowFiles {
  const files =
    path === '-'
      ? [{ file: 'stdin', bytes: read(0) }]
      : filesOf(path).map((file) => ({ file, bytes: read(file) }))
  const rows = files.flatMap(({ file, bytes }) =>
    parseRows(bytes.toString('utf8'), file.split('/').at(-1) ?? file),
  )
  if (rows.length === 0) throw new DataError('the rows file holds no row')
  return { rows, files: files.map((f) => f.bytes) }
}
