import { z } from 'zod'

const text = z.string().min(1)
const positive = z.number().positive()

/** One record of a `data/projectiles/<maker>.json` file of ChamberSim Reloaded: lengths in mm, mass in grain. */
const projectile = z.strictObject({
  mname: text,
  pname: text,
  caliber: text,
  gdia: positive,
  glen: positive,
  gmass: positive,
  gValid: z.boolean().optional(),
  g1bc: positive.optional(),
  g7bc: positive.optional(),
  gtailtype: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  gtaildiaA: positive.optional(),
  gtaildiaB: positive.optional(),
  gtailh: positive.optional(),
  gmaterial: z.literal('lead').optional(),
  gpressure: z.number().optional(),
  gfriction: z.number().optional(),
  gdepthmax: z.number().optional(),
  descr: text.optional(),
})

/** One record of a `data/propellants/<maker>.json` file: densities in kg/m3, `Qex` in kJ/kg, `pt` in degrees Celsius. */
const propellant = z.strictObject({
  mname: text,
  pname: text,
  lotid: z.string(),
  Ba: positive,
  Qex: positive,
  k: z.number().gt(1),
  a0: z.number(),
  a1: z.number(),
  z1: z.number(),
  z2: z.number(),
  pc: positive,
  pcd: positive,
  pt: z.number(),
  tcc: z.number(),
  tch: z.number(),
  Qlty: z.number().min(0).max(1),
  cdate: z.iso.date(),
  origin: text,
  descr: text,
})

export type Projectile = z.infer<typeof projectile>
export type Propellant = z.infer<typeof propellant>

/** The source files as read: file name to text, per folder, and the text of `data/LICENSE.md`. */
export type SourceFiles = {
  projectiles: ReadonlyMap<string, string>
  propellants: ReadonlyMap<string, string>
  license: string
}

/** The parsed records of the source, in file name order and in file order within a file. */
export type SourceData = { projectiles: Projectile[]; propellants: Propellant[] }

/** The license the set is converted under; a source that no longer names it stops the run. */
const licenseUrl = 'https://creativecommons.org/licenses/by-sa/4.0/'

/** The records of one folder, each checked; a record that repeats the key of an earlier one is an error. */
function parseFolder<T>(
  folder: string,
  files: ReadonlyMap<string, string>,
  schema: z.ZodType<T>,
  key: (record: T) => string,
  errors: string[],
): T[] {
  const records: T[] = []
  const seen = new Map<string, string>()
  for (const name of [...files.keys()].toSorted()) {
    const file = `${folder}/${name}`
    let json: unknown
    try {
      json = JSON.parse(files.get(name) ?? '')
    } catch (error) {
      errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
      continue
    }
    const parsed = z.array(schema).safeParse(json)
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        errors.push(`${file}: ${issue.path.join('.')}: ${issue.message}`)
      continue
    }
    parsed.data.forEach((record, index) => {
      const at = `${file}: ${index}`
      const k = key(record)
      const earlier = seen.get(k)
      if (earlier) errors.push(`${at}: duplicate key ${k} of ${earlier}`)
      else seen.set(k, at)
      records.push(record)
    })
  }
  return records
}

/** Parses the source files; an unknown column, a wrong type, a repeated key (maker, name and, for propellants, lot) or a license other than CC BY-SA 4.0 throws with every error found. */
export function parseSource(files: SourceFiles): SourceData {
  const errors: string[] = []
  if (!files.license.includes(licenseUrl))
    errors.push(`data/LICENSE.md: does not name the license ${licenseUrl}`)
  const projectiles = parseFolder(
    'projectiles',
    files.projectiles,
    projectile,
    (r) => JSON.stringify([r.mname, r.pname]),
    errors,
  )
  const propellants = parseFolder(
    'propellants',
    files.propellants,
    propellant,
    (r) => JSON.stringify([r.mname, r.pname, r.lotid]),
    errors,
  )
  if (errors.length > 0)
    throw new Error(`the source data is not as expected:\n${errors.join('\n')}`)
  return { projectiles, propellants }
}
