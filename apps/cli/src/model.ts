import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { interior } from '@rangefoundry/ballistics'
import { InputError } from '@rangefoundry/statistics'
import { DataError, NoInputError } from './errors.ts'
import type { InteriorModel } from './evaluate.ts'

/** A model version: the function that runs a load and the built source files it stands on. */
export interface Model {
  /** The name or module path it was selected by. */
  name: string
  interior: InteriorModel
  /** Absolute files of the model, labeled for the version hash. */
  files: { label: string; path: string }[]
}

/** The name of the installed core model. */
export const builtInName = 'm3'

const importPattern = /\b(?:from|import)[\s(]*['"](\.{1,2}\/[^'"]+)['"]/g

/** `file` and the files it imports by a relative specifier, directly or not, with `label` made from `root`. */
function closure(file: string, root: string, prefix: string) {
  const seen = new Map<string, string>()
  const queue = [file]
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    if (seen.has(next)) continue
    seen.set(next, `${prefix}/${relative(root, next).split('\\').join('/')}`)
    for (const [, specifier = ''] of readFileSync(next, 'utf8').matchAll(importPattern)) {
      const target = resolve(dirname(next), specifier)
      if (existsSync(target)) queue.push(target)
    }
  }
  return [...seen].map(([path, label]) => ({ label, path }))
}

/** The built files the record to load step, the water density, the unit conversion, the input checks and the seating read, which every model version shares. */
function sharedFiles() {
  const drawing = dirname(dirname(fileURLToPath(import.meta.resolve('@rangefoundry/svg-drawings/seating'))))
  const schema = dirname(fileURLToPath(import.meta.resolve('@rangefoundry/schema')))
  const units = dirname(fileURLToPath(import.meta.resolve('@rangefoundry/units')))
  const statistics = dirname(fileURLToPath(import.meta.resolve('@rangefoundry/statistics')))
  const ballistics = dirname(fileURLToPath(import.meta.resolve('@rangefoundry/ballistics')))
  return {
    statistics,
    ballistics,
    files: [
      // the input checks (`need`, `InputError`) every model module raises its refusals with
      ...closure(join(statistics, 'errors.js'), statistics, 'statistics'),
      ...closure(join(ballistics, 'interior/record-load.js'), ballistics, 'ballistics'),
      // the unit table, whose water density turns every capacity into a chamber volume
      ...closure(join(units, 'units.js'), units, 'units'),
      ...closure(join(schema, 'units.js'), schema, 'schema'),
      ...closure(join(schema, 'case-capacity.js'), schema, 'schema'),
      ...closure(join(drawing, 'seating/index.js'), drawing, 'drawing'),
      ...closure(join(drawing, 'bullet/index.js'), drawing, 'drawing'),
    ],
  }
}

/** The built files a `fit-on-training` run adds to its model: the pooled fit of ballistics, its solver and the CLI's fit module, each with its relative imports. */
export function fitFiles() {
  const { statistics, ballistics } = sharedFiles()
  const here = fileURLToPath(import.meta.url)
  const cli = dirname(here)
  return [
    ...closure(join(ballistics, 'interior/fit-pooled.js'), ballistics, 'ballistics'),
    // the Levenberg-Marquardt solver, which the pooled fit imports from another package
    ...closure(join(statistics, 'least-squares.js'), statistics, 'statistics'),
    ...closure(join(cli, `fit${extname(here)}`), cli, 'cli'),
  ]
}

/** The built files a `refit` run adds to its model: those of {@link fitFiles}, the seeded random numbers and percentile of statistics, and the CLI's refit module, each with its relative imports. */
export function refitFiles() {
  const { statistics } = sharedFiles()
  const here = fileURLToPath(import.meta.url)
  const cli = dirname(here)
  const files = [
    ...fitFiles(),
    ...closure(join(statistics, 'random.js'), statistics, 'statistics'),
    ...closure(join(statistics, 'percentile.js'), statistics, 'statistics'),
    ...closure(join(cli, `refit${extname(here)}`), cli, 'cli'),
  ]
  return [...new Map(files.map((f) => [f.label, f])).values()]
}

/** The module at `path` and the files it imports by a relative specifier, directly or not, labeled `candidate/...`. */
export const moduleFiles = (path: string) => closure(resolve(path), dirname(resolve(path)), 'candidate')

/** `m3` (the installed core model) or the path of a module that exports `interior(load, options?)` with the signature of the core function; throws a `NoInputError` for a path that is no file and a `DataError` for a module that cannot be loaded or has no such export. */
export async function loadModel(spec: string): Promise<Model> {
  const { statistics, ballistics, files } = sharedFiles()
  // this file is built as .js and tested as .ts: the estimator has the same extension
  const here = fileURLToPath(import.meta.url)
  const cli = dirname(here)
  // A candidate may call the core model, so its version includes the core model's files too.
  const coreModel = [
    ...files,
    // with the integrator, the standard atmosphere and the options bag it imports by relative paths
    ...closure(join(ballistics, 'interior/model.js'), ballistics, 'ballistics'),
    // the bisection of the model's start and its grain forms
    ...closure(join(statistics, 'bisect.js'), statistics, 'statistics'),
    // the estimator of a powder not in the fitted set, unused by the runs, kept so the published versions stay valid
    ...closure(join(cli, `unseen${extname(here)}`), cli, 'cli'),
  ]
  if (spec === builtInName) return { name: spec, interior, files: coreModel }
  const path = resolve(spec)
  if (!existsSync(path)) throw new NoInputError(`the model ${spec} is neither "${builtInName}" nor a file`)
  let loaded: { interior?: unknown }
  try {
    loaded = await import(pathToFileURL(path).href)
  } catch (error) {
    const cause = String(error instanceof Error ? error.message : error).split('\n')[0]
    throw new DataError(`the model module ${spec} cannot be loaded: ${cause}`)
  }
  if (typeof loaded.interior !== 'function')
    throw new DataError(`the model module ${spec} exports no function "interior"`)
  const candidate = loaded.interior
  return {
    name: spec,
    // a throw of the candidate is bad input, not an internal error; its refusal stays a refused row
    interior: (...args) => {
      try {
        return candidate(...args)
      } catch (error) {
        if (error instanceof InputError) throw error
        const cause = String(error instanceof Error ? error.message : error).split('\n')[0]
        throw new DataError(`the model module ${spec} threw: ${cause}`)
      }
    },
    files: [...coreModel, ...moduleFiles(path)],
  }
}
