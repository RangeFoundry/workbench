import { accessSync, constants, statSync } from 'node:fs'
import { delimiter, dirname, isAbsolute, join } from 'node:path'

// without a shell, Node launches no .cmd or .bat file on Windows
const extension = process.platform === 'win32' ? '.exe' : ''

/** The directory of the running Node, then the pnpm that runs the script, then the system directories, then `PATH`, which `pnpm run` starts with the `node_modules/.bin` folders. */
function searchDirectories(): string[] {
  const path = (process.env.PATH ?? '').split(delimiter)
  const pnpm = process.env.npm_execpath === undefined ? [] : [dirname(process.env.npm_execpath)]
  return [dirname(process.execPath), ...pnpm, '/usr/local/bin', '/usr/bin', '/bin', ...path].filter(
    (dir) => isAbsolute(dir),
  )
}

function runnable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK)
    return statSync(file).isFile()
  } catch {
    return false
  }
}

/** Looked up next to the running Node, next to the pnpm that runs the script, in the system directories and through `PATH`. */
export function executable(name: string): string {
  const found = searchDirectories()
    .map((dir) => join(dir, name + extension))
    .find(runnable)
  if (found === undefined)
    throw new Error(`${name} not found next to Node, in the system directories or in PATH`)
  return found
}
