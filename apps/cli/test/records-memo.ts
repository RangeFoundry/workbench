import type * as reader from '@rangefoundry/catalog-files'

/** `readRecords` read once per set of roots and cloned on each call, as a test file runs the command line many times over the same record folders; use as `vi.mock('@rangefoundry/catalog-files', async (original) => memoRecords(await original()))`. */
export function memoRecords(original: typeof reader): typeof reader {
  const read = new Map<string, reader.ReadRecordsResult>()
  return {
    ...original,
    // the base is the installed catalog bundle, the same on every call that passes one
    readRecords: (root, base) => {
      const key = JSON.stringify([root ?? null, base !== undefined])
      const hit = read.get(key) ?? original.readRecords(root, base)
      read.set(key, hit)
      return structuredClone(hit)
    },
  }
}
