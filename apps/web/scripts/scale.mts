/** Fails on a spacing, font size or control height off the scale of the design tokens in the app's style sheets; a declaration with the comment `off-scale: <why>` on its line passes; node scripts/scale.mts */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The scale in px: spacing, type and control heights (24 compact, 32 default, 44 under touch; 20 is one line of text). */
const scale = {
  spacing: [0, 4, 8, 12, 16, 24, 32],
  type: [12, 14, 16, 20, 28],
  control: [20, 24, 32, 44],
}

// custom properties by their name, as `--row-gap`, `--input-height-xs` or `--ai-size-xl`
const type = /^font-size$|^--.*(font-size|-fz)(-|$)/
const spacing = /^(margin|padding|gap|row-gap|column-gap)(-|$)|^--.*-(gap|pad|padding|margin)(-|$)/
const height = /^(min-|max-)?(height|block-size)$|^--.*-(height|row|size)(-|$)/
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
  return plain.match(/(?<![\w.-])-?[\d.]+(?:[a-z]+\b|%)/g) ?? []
}

/** Whether a declaration's value is off the scale for its property. */
function off(property: string, value: string) {
  const values = lengths(value).map(px)
  if (type.test(property)) return values.some((n) => n === undefined || !scale.type.includes(n))
  // a 1 px nudge aligns a border, no spacing
  if (spacing.test(property))
    return values.some((n) => n === undefined || !(scale.spacing.includes(Math.abs(n)) || Math.abs(n) === 1))
  return (
    height.test(property) &&
    values.some((n) => n !== undefined && n >= controlRange[0] && n <= controlRange[1] && !scale.control.includes(n))
  )
}

/** The off-scale declarations of `css` as `line: declaration`; print rules and `@page` keep their own sizes. */
export function offScale(css: string): string[] {
  const found: string[] = []
  const blocks: boolean[] = []
  let comment = false
  // a declaration that wraps onto the next lines, as Biome wraps a long one
  let pending: { at: number; text: string; exempt: boolean } | undefined
  css.split('\n').forEach((raw, index) => {
    let line = raw
    if (comment) {
      const end = line.indexOf('*/')
      if (end < 0) return
      line = line.slice(end + 2)
      comment = false
    }
    const exempt = /\/\*\s*off-scale:/.test(line)
    // left to right, so a comment delimiter in a string opens no comment
    line = line.replaceAll(/(\/\*.*?\*\/)|"[^"]*"|'[^']*'|\/\*.*/g, (match, closed?: string) => {
      if (closed) return ''
      if (!match.startsWith('/*')) return match
      comment = true
      return ''
    })
    const print = blocks.includes(true)
    let at = index
    let text = line
    let skip = exempt
    if (pending) {
      pending.text += ` ${line.trim()}`
      pending.exempt ||= exempt
      if (!/[;{}]/.test(line)) return
      ;({ at, text, exempt: skip } = pending)
      pending = undefined
    } else if (/^\s*-?-?[a-z][a-z0-9-]*\s*:(\s[^;{}]*)?$/.test(line)) {
      pending = { at: index, text: line, exempt }
      return
    }
    const declaration = /^\s*(-?-?[a-z][a-z0-9-]*)\s*:\s*([^\s;{][^;{]*);/.exec(text)
    if (declaration && !print && !skip) {
      const [, property, value] = declaration as unknown as [string, string, string]
      if (off(property, value)) found.push(`${at + 1}: ${property}: ${value.trim()}`)
    }
    // a brace in a string opens or closes no block
    for (const char of line.replaceAll(/"[^"]*"|'[^']*'/g, ''))
      if (char === '{') blocks.push(/@media\s+(only\s+)?print\b[^,{]*\{|@page/.test(line))
      else if (char === '}') blocks.pop()
  })
  return found
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../../../', import.meta.url)
  let failed = false
  for (const folder of ['apps/web/src/', 'packages/ui/css/']) {
    const source = new URL(folder, root)
    for (const sheet of readdirSync(source, { recursive: true, encoding: 'utf8' }).filter((name) =>
      name.endsWith('.css'),
    ))
      for (const line of offScale(readFileSync(new URL(sheet, source), 'utf8'))) {
        console.error(`${folder}${sheet}:${line}`)
        failed = true
      }
  }
  if (failed) {
    console.error('Off the scale of the design tokens; use a token, or add `/* off-scale: <why> */` on the line.')
    process.exit(1)
  }
}
