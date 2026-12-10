/** Fails on a spacing, font size or control height off the scale of the design tokens in the app's style sheets; a declaration with the comment `off-scale: <why>` on its line passes; node scripts/scale.mts */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The scale in px: spacing, type and control heights (24 compact, 32 default, 44 under touch; 20 is one line of text). */
const scale = {
  spacing: [0, 4, 8, 12, 16, 24, 32],
  type: [12, 14, 16, 20, 28],
  control: [20, 24, 32, 44],
}

// custom properties by their name's ending, as `--row-gap` or `--field-height`
const spacing = /^(margin|padding|gap|row-gap|column-gap)(-|$)|^--.*-gap$/
const height = /^(min-|max-)?(height|block-size)$|^--.*-(height|row)$/
// a height in this range is a control's; smaller ones are marks and hairlines, larger ones regions
const controlRange = [17, 47] as const

/** Px of a literal length, or undefined for a unit the scale does not cover (em, %, vh). */
function px(literal: string): number | undefined {
  const match = /^(-?[\d.]+)(px|rem)?$/.exec(literal)
  if (!match) return undefined
  return Number(match[1]) * (match[2] === 'rem' ? 16 : 1)
}

/** The value's lengths outside `calc()`, `var()`, `min()`, `max()` and `clamp()`, which compute from tokens. */
function lengths(value: string): string[] {
  let plain = value
  // innermost first, until no function is left
  for (let last = ''; last !== plain; ) {
    last = plain
    plain = plain.replace(/(?<![a-z-])[a-z-]+\([^()]*\)/g, ' ')
  }
  return plain.match(/(?<![\d.-])-?[\d.]+(?:px|rem|em|pt)\b/g) ?? []
}

/** The off-scale declarations of `css` as `line: declaration`; print rules and `@page` keep their own sizes. */
export function offScale(css: string): string[] {
  const found: string[] = []
  const blocks: boolean[] = []
  let comment = false
  css.split('\n').forEach((raw, index) => {
    let line = raw
    if (comment) {
      const end = line.indexOf('*/')
      if (end < 0) return
      line = line.slice(end + 2)
      comment = false
    }
    const exempt = /\/\*\s*off-scale:/.test(line)
    line = line.replaceAll(/\/\*.*?\*\//g, '')
    const open = line.indexOf('/*')
    if (open >= 0) {
      line = line.slice(0, open)
      comment = true
    }
    const print = blocks.includes(true)
    const declaration = /^\s*(-?-?[a-z][a-z0-9-]*)\s*:\s*([^\s;{][^;{]*);/.exec(line)
    if (declaration && !print && !exempt) {
      const [, property, value] = declaration as unknown as [string, string, string]
      const values = lengths(value).map((l) => ({ l, n: px(l) }))
      const off =
        property === 'font-size'
          ? values.some(({ n }) => n === undefined || !scale.type.includes(n))
          : spacing.test(property)
            ? // a 1 px nudge aligns a border, no spacing
              values.some(({ n }) => n === undefined || !(scale.spacing.includes(Math.abs(n)) || Math.abs(n) === 1))
            : height.test(property) &&
              values.some(
                ({ n }) =>
                  n !== undefined && n >= controlRange[0] && n <= controlRange[1] && !scale.control.includes(n),
              )
      if (off) found.push(`${index + 1}: ${property}: ${value.trim()}`)
    }
    for (const char of line)
      if (char === '{') blocks.push(/@media\s+print|@page/.test(line))
      else if (char === '}') blocks.pop()
  })
  return found
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = new URL('../src/', import.meta.url)
  const sheets = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.css'))
  let failed = false
  for (const sheet of sheets)
    for (const line of offScale(readFileSync(new URL(sheet, source), 'utf8'))) {
      console.error(`src/${sheet}:${line}`)
      failed = true
    }
  if (failed) {
    console.error('Off the scale of the design tokens; use a token, or add `/* off-scale: <why> */` on the line.')
    process.exit(1)
  }
}
