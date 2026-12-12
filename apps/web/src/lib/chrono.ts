import {
  type ChronoFormatId,
  type ChronoImport,
  type ChronoParserOptions,
  chronoFormats,
  decodeText,
  isWorkbook,
  parseChrono,
  ReaderError,
  readWorkbook,
  stringifyRangeFoundryJson,
  type VelocityUnit,
} from '@rangefoundry/importers'
import { formatNumber } from '../i18n/number.ts'
import { english, type Message, msg } from '../i18n/translate.ts'
import { toCsv } from './csv.ts'
import { stringName } from './string-name.ts'
import { stringStats } from './string-stats.ts'
import type { Unit } from './units.ts'

export type Shot = ChronoImport['session']['strings'][number]['shots'][number]

export const formatNames = Object.fromEntries(chronoFormats.map((f) => [f.id, f.name])) as Record<
  ChronoFormatId,
  string
>

/** Formats read in the browser: a delimited file needs a column mapping, which the browser does not take. */
export const formats = Object.entries(formatNames)
  .filter(([k]) => k !== 'delimited')
  .map(([, name]) => name)
  .join(', ')

/** The RangeFoundry JSON template: the members the importer reads (velocities in m/s) and two made-up strings. */
export const templateJson = `${JSON.stringify(
  {
    format: 'rangefoundry-session',
    version: 1,
    date: '2026-03-05',
    device: { kind: 'other', manufacturerName: 'Manufacturer', model: 'Model' },
    strings: [
      {
        label: 'A',
        shots: [{ velocity: 852, coldBore: true }, { velocity: 856 }, { velocity: 854, excluded: 'flyer' }],
      },
      { label: 'B', shots: [{ velocity: 863 }] },
    ],
  },
  null,
  2,
)}\n`

/** The RangeFoundry CSV template: the column names the importer reads and two made-up strings. */
export const templateCsv = `${[
  'string,velocity,velocityUnit,coldBore,excluded',
  'A,2795,fps,yes,',
  'A,2810,fps,,',
  'A,2803,fps,,flyer',
  'B,2831,fps,,',
].join('\n')}\n`

/** File name of the example session download. */
export const exampleSessionFileName = 'rangefoundry-example-session.csv'

const exampleShots: [string, number[]][] = [
  ['Example A', [2794, 2801, 2788, 2810, 2797, 2805, 2792, 2799, 2803, 2796]],
  ['Example B', [2831, 2824, 2838, 2829, 2835, 2827, 2840, 2833, 2826, 2832]],
  ['Example C', [2862, 2855, 2869, 2858, 2871, 2864, 2860, 2866, 2884, 2859]],
]

/** The example session of the session summary: three strings of ten made-up shots, labeled as an example. */
export const exampleCsv = `${[
  'string,velocity,velocityUnit,coldBore,excluded',
  ...exampleShots.flatMap(([label, shots]) =>
    shots.map(
      (v, k) =>
        `${label},${v},fps,${label === 'Example A' && k === 0 ? 'yes' : ''},${label === 'Example C' && k === 8 ? 'flyer' : ''}`,
    ),
  ),
].join('\n')}\n`

/** Largest file read, bytes: 32 MiB, the importers' limit for the unpacked parts of a workbook. */
const maxFileBytes = 32 * 1024 * 1024
const tooLarge = msg('The file is larger than 32 MiB.')
const notWorkbook = msg(
  "The workbook is not a recognized chronograph export. Reads {formats}: export the session from the device's app as CSV or XLSX.",
)
const notExport = msg(
  "The file is not a recognized chronograph export. Reads {formats}: export the session from the device's app as CSV or XLSX.",
)
/** The refusals this module throws itself, worded by `chronoErrorText`. */
export const chronoOwnMessages: readonly Message[] = [tooLarge, notWorkbook, notExport]

/** The bytes of a chosen file, its size checked before reading, so a large file chosen by mistake is never loaded. */
export async function chronoFileBytes(file: Blob) {
  if (file.size > maxFileBytes) throw new Error(tooLarge)
  return new Uint8Array(await file.arrayBuffer())
}

/** A chronograph export told by its content and parsed in the caller's process; nothing is sent. */
export async function readChrono(bytes: Uint8Array, options: ChronoParserOptions): Promise<ChronoImport> {
  if (isWorkbook(bytes)) {
    const result = parseChrono(await readWorkbook(bytes), options)
    if (result) return result
    throw new Error(notWorkbook)
  }
  if (bytes.length > maxFileBytes) throw new Error(tooLarge)
  const text = decodeText(bytes)
  const result = parseChrono(text, options)
  if (result) return result
  throw new Error(notExport)
}

/** `fallback` only when the file names no unit the importers know. */
export async function readSession(bytes: Uint8Array, fileName: string, fallback: VelocityUnit): Promise<ChronoImport> {
  try {
    return await readChrono(bytes, { fileName })
  } catch (first) {
    try {
      return await readChrono(bytes, { fileName, velocityUnit: fallback })
    } catch (second) {
      // the file names its unit, so the first reason is the one that counts
      throw second instanceof ReaderError && second.diagnostic.code === 'unitDiffersFromCaller' ? first : second
    }
  }
}

/** Result of reading one file in a multi-file chronograph import. */
export type SessionFileRead =
  | { ok: true; fileName: string; data: ChronoImport }
  | { ok: false; fileName: string; error: unknown }

/** Reads each file independently so one broken file is skipped while valid files still load. */
export async function readSessions(files: readonly File[], fallback: VelocityUnit): Promise<SessionFileRead[]> {
  return Promise.all(
    files.map(async (file): Promise<SessionFileRead> => {
      try {
        const data = await readSession(await chronoFileBytes(file), file.name, fallback)
        return { ok: true, fileName: file.name, data }
      } catch (error) {
        return { ok: false, fileName: file.name, error }
      }
    }),
  )
}

/** Header and one row per string (numbers with a point, whatever the language shown): shots, excluded, mean, SD, ES, min and max in `unit` with 1 decimal. */
function statisticsRows(data: ChronoImport, unit: Unit): (string | number)[][] {
  const v = (ms: number | undefined) => (ms === undefined ? '' : formatNumber(unit.fromSi(ms), 1, 'en'))
  const u = ` (${unit.symbol})`
  return [
    ['String', 'Shots', 'Excluded', ...['Mean', 'SD', 'ES', 'Min', 'Max'].map((h) => h + u)],
    ...data.session.strings.map((s, k) => {
      const st = stringStats(s.shots)
      return [
        stringName(data.stringLabels, k, english.t),
        st?.count ?? 0,
        st?.excluded ?? s.shots.length,
        v(st?.mean),
        v(st?.standardDeviation),
        v(st?.extremeSpread),
        v(st?.min),
        v(st?.max),
      ]
    }),
  ]
}

/** Header and one row per shot: string, number, velocity in `unit` with 1 decimal, cold bore, exclusion. */
function shotRows(data: ChronoImport, unit: Unit): (string | number)[][] {
  const v = (ms: number | undefined) => (ms === undefined ? '' : formatNumber(unit.fromSi(ms), 1, 'en'))
  return [
    ['String', 'Shot', `Velocity (${unit.symbol})`, 'Cold bore', 'Excluded'],
    ...data.session.strings.flatMap((s, k) =>
      s.shots.map((shot, n) => [
        stringName(data.stringLabels, k, english.t),
        n + 1,
        v(shot.velocity.value),
        shot.coldBore ? 'yes' : '',
        shot.excluded === true ? english.t('excluded at the range') : (shot.excluded ?? ''),
      ]),
    ),
  ]
}

/** No notice: a download carries the data only. */
export function sessionCsv(data: ChronoImport, unit: Unit): string {
  return `${toCsv(statisticsRows(data, unit))}\n\n${toCsv(shotRows(data, unit))}\n`
}

/** The JSON download: the session as RangeFoundry session JSON, velocities in m/s. */
export const sessionJsonBlob = (data: ChronoImport) =>
  new Blob([stringifyRangeFoundryJson(data)], { type: 'application/json' })

/** The CSV download: UTF-8 with a byte order mark, which spreadsheets need to read non-ASCII text. */
export const sessionCsvBlob = (data: ChronoImport, unit: Unit) =>
  new Blob(['\uFEFF', sessionCsv(data, unit)], { type: 'text/csv;charset=utf-8' })
