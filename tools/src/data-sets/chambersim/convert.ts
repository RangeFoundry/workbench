import {
  type Bullet,
  checkedAgainstBullet,
  type DataSet,
  type Manufacturer,
  type Powder,
  type Provenance,
  type SourceRecord,
  type SourceReference,
} from '@rangefoundry/schema'
import { z } from 'zod'
import type { Projectile, Propellant, SourceData } from './source-schema.ts'

const propellantBaseWord = /\b(single|double|triple)-base\b/

/** A phrase of a powder's `descr` that says the maker published `fields`; a phrase for `propellantBase` names the base. */
const publishedPhrase = z
  .strictObject({
    phrase: z.string().min(1),
    fields: z.array(z.enum(['bulkDensity', 'heatOfExplosion', 'propellantBase'])).min(1),
  })
  .refine((p) => !p.fields.includes('propellantBase') || propellantBaseWord.test(p.phrase), {
    message: 'a phrase for propellantBase names single-, double- or triple-base',
  })

/** `makers.json`: source maker names to catalog manufacturer ids, and per source maker the phrases of a `descr` that name the maker as the source of a value. */
export const makerMap = z.strictObject({
  manufacturers: z.record(z.string(), z.string()),
  published: z.record(z.string(), z.array(publishedPhrase)),
})
export type MakerMap = z.infer<typeof makerMap>

/** The source commit the records are converted from, and its date. */
export type SourceCommit = { commit: string; committed: string }

/** The record kinds a source key names. */
export type KeyKind = 'bullets' | 'powders'

/** What names a source record across commits: maker and name, and for a powder its lot. */
export type SourceKey = { maker: string; name: string; lot?: string }

/** The key of a source record as reports and `--rename` write it: `maker / name[ / lot]`. */
export const keyText = (key: SourceKey) => [key.maker, key.name, ...(key.lot ? [key.lot] : [])].join(' / ')

export const projectileKey = (p: Projectile): SourceKey => ({ maker: p.mname, name: p.pname })
export const propellantKey = (p: Propellant): SourceKey => ({
  maker: p.mname,
  name: p.pname,
  ...(p.lotid && { lot: p.lotid }),
})

/** The published source's note of a bullet a user of the source checked against a real one. */
const checkedNote = (p: Projectile) => (p.gValid ? { note: checkedAgainstBullet } : {})

/** Gives the id of a source record from its kind, key and {@link slugId}, which the converter takes as is by default. */
export type IdOf = (kind: KeyKind, key: SourceKey, slugId: string) => string

/** A record as its file holds it: the provenance cites source records by id. */
type FileRecord<T> = Omit<T, 'provenance'> & {
  provenance: { kind: Provenance['kind']; sources: SourceReference[] }
}

/** The records of the set as written to its folder, each kind sorted by id. */
export type ConvertedSet = {
  set: DataSet
  source: SourceRecord
  manufacturers: FileRecord<Manufacturer>[]
  bullets: FileRecord<Bullet>[]
  powders: FileRecord<Powder>[]
}

const setId = 'chambersim-reloaded'
const idPrefix = 'csr'
const sourceId = 'chambersim-reloaded-project-database'
const title = 'ChamberSim Reloaded project database'
const repository = 'https://github.com/Schildkroet/ChamberSim-Reloaded'
const license = 'CC-BY-SA-4.0'
const removalContact = 'https://github.com/RangeFoundry/workbench/issues'
/** Grams per grain. */
export const grain = 0.06479891

/** Rounds a converted value to 9 decimals: the factors and the source values are exact well within them, so this only drops binary noise. */
const exact = (x: number) => Number(x.toFixed(9))

/** Lowercase kebab case of `text`, accents dropped. */
const slug = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const lengthEstimated = /^Length estimated\b/
const tailEstimated = /\bboat tail (?:not published, )?estimated\b/

/** The catalog manufacturer id of a source maker name. */
const makerIdOf = (name: string, makers: MakerMap) => makers.manufacturers[name] ?? slug(name)

/** The id a source record gets from its maker, name and lot alone. */
export const slugId = (key: SourceKey, makers: MakerMap) => {
  const lot = key.lot ? `-${slug(key.lot)}` : ''
  return `${idPrefix}-${makerIdOf(key.maker, makers)}-${slug(key.name)}${lot}`
}

/** The credit, license, changes, origin of the powder values and removal contact the set shows with its records. */
const attribution = (dataUrl: string) =>
  [
    `Bullet and powder records from the ChamberSim Reloaded project database (${dataUrl}), licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).`,
    "These records are ChamberSim Reloaded's data, not RangeFoundry's, and the RangeFoundry catalog license does not apply to them.",
    "Converted to this app's record format: units and field names changed, values of the source program's solver left out or shown apart, values the record says its maker published given their own fields, makers matched to this app's maker list.",
    'The converted records are licensed under CC BY-SA 4.0.',
    "Powder burn values (Ba and the form function) are ChamberSim Reloaded's own fits to makers' published load tables.",
    "Some bulk densities come from makers' guides or from tireur_reloaded (https://github.com/fbastin/tireur_reloaded, MIT License).",
    `To ask for these records to be removed, open an issue at ${removalContact}.`,
  ].join(' ')

/** Converts the source records at `at` into the set's records, each with the id `ids` gives; two source keys that get one id throw. Pure: no clock, no I/O. */
export function convert(
  data: SourceData,
  at: SourceCommit,
  makers: MakerMap,
  ids: IdOf = (_kind, _key, id) => id,
): ConvertedSet {
  const dataUrl = `${repository}/tree/${at.commit}/data`
  const cite = (fields: string[], extra: Partial<SourceReference> = {}): SourceReference => ({
    source: sourceId,
    url: dataUrl,
    retrieved: at.committed,
    fields,
    ...extra,
  })
  const ownMakers = new Map<string, FileRecord<Manufacturer>>()
  const makerId = (name: string) => {
    const known = makers.manufacturers[name]
    if (known) return known
    const id = slug(name)
    ownMakers.set(id, {
      id,
      name,
      provenance: { kind: 'published', sources: [cite(['name'])] },
    })
    return id
  }

  const bullet = (p: Projectile): FileRecord<Bullet> => {
    const manufacturer = makerId(p.mname)
    const estimated = (pattern: RegExp) => p.descr !== undefined && pattern.test(p.descr)
    const base: Bullet['base'] =
      p.gtailtype === 2
        ? {
            type: 'boat-tail',
            ...(p.gtaildiaB !== undefined && { diameter: { value: p.gtaildiaB } }),
            ...(p.gtailh !== undefined && { length: { value: p.gtailh } }),
          }
        : undefined
    const coefficients = [
      ...(p.g1bc === undefined ? [] : [{ dragModel: 'G1' as const, value: p.g1bc }]),
      ...(p.g7bc === undefined ? [] : [{ dragModel: 'G7' as const, value: p.g7bc }]),
    ]
    const computed = [
      ...(estimated(lengthEstimated) ? ['length'] : []),
      ...(base && estimated(tailEstimated) ? ['base'] : []),
    ]
    const published = [
      'diameter',
      'mass',
      'length',
      ...(base ? ['base'] : []),
      ...(p.gmaterial ? ['construction'] : []),
      ...(coefficients.length > 0 ? ['ballisticCoefficients'] : []),
    ].filter((f) => !computed.includes(f))
    const hollow = p.gtailtype === 1
    const note = hollow ? (p.descr ? `${p.descr}; hollow base` : 'Hollow base') : p.descr
    return {
      id: ids('bullets', projectileKey(p), slugId(projectileKey(p), makers)),
      manufacturer,
      name: p.pname,
      caliber: p.caliber,
      diameter: { value: p.gdia },
      mass: { value: exact(p.gmass * grain) },
      length: { value: p.glen },
      ...(base && { base }),
      ...(p.gmaterial && { construction: { raw: p.gmaterial, core: { material: 'lead' } } }),
      ...(coefficients.length > 0 && { ballisticCoefficients: coefficients }),
      ...(note && { note }),
      nameOnly: true,
      provenance: {
        kind: 'published',
        sources: [
          cite(published, checkedNote(p)),
          ...(computed.length > 0 ? [cite(computed, { kind: 'computed', ...(p.descr && { note: p.descr }) })] : []),
        ],
      },
    }
  }

  const powder = (p: Propellant): FileRecord<Powder> => {
    const manufacturer = makerId(p.mname)
    const stated = (makers.published[p.mname] ?? []).filter((s) => p.descr.includes(s.phrase))
    const fromMaker = new Set(stated.flatMap((s) => s.fields))
    const fromGuide = fromMaker.has('bulkDensity')
    const bulkDensity = { value: exact(p.pcd / 1000) }
    const base = stated.find((s) => s.fields.includes('propellantBase'))?.phrase.match(propellantBaseWord)?.[1] as
      | Powder['propellantBase']
      | undefined
    const shotshell = p.lotid === 'shotshell'
    return {
      id: ids('powders', propellantKey(p), slugId(propellantKey(p), makers)),
      manufacturer,
      name: p.lotid ? `${p.pname} (${p.lotid})` : p.pname,
      ...(base && { propellantBase: base }),
      ...(fromGuide && { bulkDensity }),
      ...(fromMaker.has('heatOfExplosion') && { heatOfExplosion: { value: exact(p.Qex * 1000) } }),
      ...(shotshell && { scope: ['shotgun' as const] }),
      sourceModel: {
        model: 'chambersim-records',
        burnRate: p.Ba,
        form: { a0: p.a0, a1: p.a1, z1: p.z1, z2: p.z2 },
        heat: { value: exact(p.Qex * 1000) },
        gamma: p.k,
        density: { value: exact(p.pc / 1000) },
        ...(!fromGuide && { bulkDensity }),
        referenceTemperature: { value: exact(p.pt + 273.15) },
        quality: p.Qlty,
      },
      note: p.descr,
      // published, not fitted: a fitted source may only support `interior` (checkFittedSources)
      provenance: {
        kind: 'published',
        sources: [
          cite([...fromMaker, ...(shotshell ? ['scope'] : []), 'sourceModel'], {
            note: p.origin,
          }),
        ],
      },
    }
  }

  const bullets = byId(data.projectiles.map(bullet), 'bullets')
  const powders = byId(data.propellants.map(powder), 'powders')
  const manufacturers = byId([...ownMakers.values()], 'manufacturers')
  return {
    set: {
      id: setId,
      title,
      label: 'CSR',
      idPrefix,
      source: sourceId,
      license,
      attribution: attribution(dataUrl),
      url: dataUrl,
      removalContact,
      commit: at.commit,
      committed: at.committed,
      counts: {
        manufacturers: manufacturers.length,
        bullets: bullets.length,
        powders: powders.length,
      },
    },
    source: {
      id: sourceId,
      title,
      publisher: 'ChamberSim Reloaded project database contributors',
      url: dataUrl,
      license,
      origin: 'community',
    },
    manufacturers,
    bullets,
    powders,
  }
}

/** The records sorted by id; two with one id throw, as one file would overwrite the other. */
function byId<T extends { id: string }>(records: T[], kind: string): T[] {
  const sorted = records.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const twice = sorted.filter((r, i) => i > 0 && sorted[i - 1]?.id === r.id).map((r) => r.id)
  if (twice.length > 0) throw new Error(`${kind}: several source records give the id ${twice.join(', ')}`)
  return sorted
}
