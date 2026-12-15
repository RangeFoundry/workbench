/** The load-file format entry of GRT load files; its reader `grt-load-file.ts` loads with the first read. */
import type { LoadFileFormat } from './load-file-formats.ts'

/** Past the declaration, processing instructions and comments the XML reader skips. */
export function rootIs(text: string, name: string) {
  const root = `<${name}`
  let i = 0
  for (;;) {
    while (/\s/.test(text.charAt(i))) i++
    const [open, close] = text.startsWith('<?', i) ? ['<?', '?>'] : text.startsWith('<!--', i) ? ['<!--', '-->'] : []
    if (!open || !close) return text.startsWith(root, i) && /[\s/>]/.test(text.charAt(i + root.length))
    const end = text.indexOf(close, i + open.length)
    if (end < 0) return false
    i = end + close.length
  }
}

export const grtLoadFormat: LoadFileFormat = {
  name: 'GRT load file',
  accept: { 'application/xml': ['.grtload'] },
  reads: 'text',
  detect: (text) => rootIs(text, 'GordonsReloadingTool'),
  // a plain import(): the reader is part of the chunk of a read, not of every route
  parse: async (text) => (await import('./grt-load-file.ts')).parseGrtLoad(text),
}
