import { existsSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'

const extensions = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : ['']

/** The directory of the running Node, then `PATH`, then the pnpm that runs the script, then the system directories. */
function searchDirectories(): string[] {
  const path = (process.env.PATH ?? '').split(delimiter).filter((dir) => dir !== '')
  const pnpm = process.env.npm_execpath === undefined ? [] : [dirname(process.env.npm_execpath)]
  return [dirname(process.execPath), ...path, ...pnpm, '/usr/local/bin', '/usr/bin', '/bin']
}

/** Looked up next to the running Node, through `PATH`, next to the pnpm that runs the script and in the system directories. */
export function executable(name: string): string {
  const found = searchDirectories()
    .flatMap((dir) => extensions.map((extension) => join(dir, name + extension)))
    .find((file) => existsSync(file))
  if (found === undefined)
    throw new Error(`${name} not found next to Node, in PATH or in the system directories`)
  return found
}
