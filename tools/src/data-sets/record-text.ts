/** Width at which the repository's Biome breaks a line. */
const lineWidth = 120

/** `value` laid out from `head`, the text before it on its line, at the indentation `indent`. */
function layout(value: unknown, indent: string, head: string): string {
  const inner = `${indent}  `
  if (Array.isArray(value)) {
    if (value.length === 0) return `${head}[]`
    if (value.every((x) => x === null || typeof x !== 'object')) {
      const line = `${head}[${value.map((x) => JSON.stringify(x)).join(', ')}]`
      // the comma that may follow counts toward the width
      if (line.length < lineWidth) return line
    }
    return `${head}[\n${value.map((x) => layout(x, inner, inner)).join(',\n')}\n${indent}]`
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, x]) => x !== undefined)
    if (entries.length === 0) return `${head}{}`
    const lines = entries.map(([k, x]) => layout(x, inner, `${inner}${JSON.stringify(k)}: `))
    return `${head}{\n${lines.join(',\n')}\n${indent}}`
  }
  return `${head}${JSON.stringify(value)}`
}

/** The text of a record file as the repository's Biome leaves it: every object on its own lines, an array of plain values on one line where it fits, and a final newline. */
export const recordText = (value: unknown): string => `${layout(value, '', '')}\n`
