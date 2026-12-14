/** Fails when a token of the color block of `src/styles/tokens-app.css` (its first `:root` block) has a light value but no dark one, or a dark value but no light one; node scripts/dark-tokens.mts */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const lightSelector = ':root {'
const darkSelector = ':root[data-mantine-color-scheme="dark"] {'

/** The custom properties declared in the first block that opens with `selector`, by name. */
function declarations(css: string, selector: string): Map<string, string> {
  const start = css.indexOf(selector)
  if (start < 0) throw new Error(`tokens-app.css has no block ${selector}`)
  const body = css.slice(start + selector.length, css.indexOf('}', start))
  const found = new Map<string, string>()
  for (const declaration of body.split(';')) {
    const colon = declaration.indexOf(':')
    const name = declaration.slice(0, colon).trim()
    if (colon > 0 && name.startsWith('--')) found.set(name, declaration.slice(colon + 1).trim())
  }
  return found
}

/** The tokens with a literal light value and no dark value, then the dark values without a light token. */
export function tokensWithoutDark(css: string): string[] {
  // a brace or a selector inside a comment opens or closes no block
  const plain = css.replaceAll(/\/\*[\s\S]*?\*\//g, '')
  const light = declarations(plain, lightSelector)
  const dark = declarations(plain, darkSelector)
  // a token that points at another follows that token's scheme
  const literal = [...light].filter(([, value]) => !value.startsWith('var(')).map(([name]) => name)
  return [...literal.filter((name) => !dark.has(name)), ...[...dark.keys()].filter((name) => !light.has(name))]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const missing = tokensWithoutDark(readFileSync(new URL('../src/styles/tokens-app.css', import.meta.url), 'utf8'))
  if (missing.length > 0) {
    console.error(`tokens-app.css: no value in both schemes for ${missing.join(', ')}`)
    process.exit(1)
  }
}
