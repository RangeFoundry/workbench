import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { DEFAULT_THEME } from '@mantine/core'
import {
  build,
  type ConfigInit,
  defineConfig,
  Logger,
  lintRunner,
  type Plugin,
  parse,
  type Resolver,
  type TokenNormalized,
  type TokenNormalizedSet,
} from '@terrazzo/parser'
import css from '@terrazzo/plugin-css'

const root = new URL('../', import.meta.url)
const source = new URL(import.meta.resolve('@rangefoundry/brand/tokens/resolver.json'))

/** Mantine and Docusaurus mark the dark scheme on the root element; a page with neither follows the system. */
const darkScheme = ':root[data-mantine-color-scheme="dark"], :root[data-theme="dark"]'
const systemScheme = ':root:not([data-mantine-color-scheme], [data-theme])'

/** WCAG 2.2 pairs, checked in each scheme: text at 4.5:1 (links take the ink), and at 3:1 (`largeText`) the control edges, the focus ring and the accent as a checked fill, which axe does not see. */
const contrastPairs = [
  ...[
    ['ink', 'surface'],
    ['ink', 'surface-alt'],
    ['ink', 'accent-tint'],
    ['muted', 'surface'],
    ['muted', 'surface-alt'],
    ['accent-hover', 'surface'],
    ['accent-hover', 'surface-alt'],
    ['on-accent', 'accent'],
    ['on-accent', 'accent-hover'],
    ['warn-text', 'warn-fill'],
    ['danger', 'surface'],
    ['danger', 'surface-alt'],
  ].map(([fg, bg]) => ({ foreground: `color.${fg}`, background: `color.${bg}` })),
  ...[
    ['control-line', 'surface'],
    ['control-line', 'surface-alt'],
    ['focus', 'surface'],
    ['focus', 'surface-alt'],
    ['accent', 'surface'],
    ['accent', 'surface-alt'],
  ].map(([fg, bg]) => ({ foreground: `color.${fg}`, background: `color.${bg}`, largeText: true })),
]

/** Terrazzo lints the default context only, so this runs the configured rules on every context. */
function lintEveryContext(): Plugin {
  let config: ConfigInit
  return {
    name: 'lint-every-context',
    config(init) {
      config = init
    },
    async build({ resolver, sources, context }) {
      const inputs = resolver.listPermutations?.()
      if (inputs === undefined) throw new Error('the resolver lists no contexts to lint')
      for (const input of inputs) {
        try {
          await lintRunner({
            tokens: resolver.apply(input),
            config,
            sources,
            logger: context.logger,
          })
        } catch (error) {
          throw new Error(`${JSON.stringify(input)}: ${String(error)}`, { cause: error })
        }
      }
    },
  }
}

/** The sRGB channels, 0 to 1, of an OKLCH color, by the matrices of https://bottosson.github.io/posts/oklab/. */
function oklchToSrgb(lightness: number, chroma: number, hue: number): number[] {
  const a = chroma * Math.cos((hue * Math.PI) / 180)
  const b = chroma * Math.sin((hue * Math.PI) / 180)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((linear) => {
    const c = Math.min(1, Math.max(0, linear))
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  })
}

/** The hex of an sRGB or OKLCH color token, which must equal its `hex`: the contrast lint reads the components, the outputs the hex. */
function colorHex(token: TokenNormalized & { $type: 'color' }): string {
  const { colorSpace, components, hex } = token.$value
  const channels = components.map(Number)
  if (colorSpace !== 'srgb' && colorSpace !== 'oklch')
    throw new Error(`${token.id}: color space ${colorSpace} is neither srgb nor oklch`)
  const [lightness = 0, chroma = 0, hue = 0] = channels
  const srgb = colorSpace === 'oklch' ? oklchToSrgb(lightness, chroma, hue) : channels
  const fromComponents = `#${srgb
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
  if (hex !== fromComponents)
    throw new Error(`${token.id}: hex ${hex} is not its ${colorSpace} components (${fromComponents})`)
  return hex
}

/** The CSS value of a resolved token: a color as its hex, a dimension with its unit, a font stack as one list. */
function cssValue(token: TokenNormalized): string {
  switch (token.$type) {
    case 'color':
      return colorHex(token)
    case 'dimension':
      return `${token.$value.value}${token.$value.unit}`
    case 'fontFamily':
      return token.$value.map((name) => (name.includes(' ') ? `"${name}"` : name)).join(', ')
    case 'fontWeight':
    case 'number':
      return String(token.$value)
    default:
      throw new Error(`${token.id}: no CSS value for type ${token.$type}`)
  }
}

/** The values of the tokens below `group`, by the rest of their id. */
function values(tokens: TokenNormalizedSet, group: string): Record<string, string> {
  return Object.fromEntries(
    Object.values(tokens)
      .filter((token) => token.id.startsWith(`${group}.`))
      .map((token) => [token.id.slice(group.length + 1), cssValue(token)]),
  )
}

const steps = ['xs', 'sm', 'md', 'lg', 'xl'] as const

type Colors = Record<'light' | 'dark', Record<string, string>>

/** The shade of Mantine's blue that the accent `hex` is. */
function blueShade(hex: string | undefined): number {
  const index = DEFAULT_THEME.colors.blue.indexOf(hex ?? '')
  if (index < 0) throw new Error(`accent ${hex} is no shade of Mantine's blue; the theme needs own colors`)
  return index
}

/** The Mantine theme: Mantine's own blue at the accent's shades, sizes and fonts from the tokens. */
function mantineTheme(tokens: TokenNormalizedSet, colors: Colors) {
  const value = (id: string) => {
    const token = tokens[id]
    if (token === undefined) throw new Error(`no token ${id}`)
    return cssValue(token)
  }
  const heading = (h: string) => ({
    fontSize: value(`font.heading.${h}.size`),
    fontWeight: value(`font.heading.${h}.weight`),
    lineHeight: value(`font.heading.${h}.line-height`),
  })
  return {
    fontFamily: value('font.family.ui'),
    fontSizes: Object.fromEntries(steps.map((step) => [step, value(`font.size.${step}`)])),
    spacing: Object.fromEntries(steps.map((step) => [step, value(`space.${step}`)])),
    radius: Object.fromEntries(steps.map((step) => [step, value('radius.default')])),
    headings: {
      fontFamily: value('font.family.ui'),
      sizes: { h1: heading('h1'), h2: heading('h2'), h3: heading('h3') },
    },
    primaryColor: 'blue',
    primaryShade: {
      light: blueShade(colors.light['accent']),
      dark: blueShade(colors.dark['accent']),
    },
    // no autoContrast: Mantine picks its text from the light shade in both schemes; the scheme's accent text is --mantine-primary-color-contrast (below), which `ui` gives the filled controls
    white: colors.light['on-accent'],
    black: colors.dark['on-accent'],
    // Mantine's default is false: transitions would run under prefers-reduced-motion
    respectReducedMotion: true,
  }
}

/** By the token role each takes; the input edges and fills and the table borders read Mantine's gray and dark shades, which mix control edges and separators, so `ui` sets those. */
const mantineRoles = {
  '--mantine-color-body': 'surface',
  '--mantine-color-text': 'ink',
  '--mantine-color-bright': 'ink',
  '--mantine-color-dimmed': 'muted',
  '--mantine-color-placeholder': 'muted',
  '--mantine-color-anchor': 'ink',
  '--mantine-color-default': 'surface',
  '--mantine-color-default-hover': 'surface-alt',
  '--mantine-color-default-color': 'ink',
  '--mantine-color-default-border': 'control-line',
  '--mantine-color-error': 'danger',
  '--mantine-primary-color-contrast': 'on-accent',
  // the theme's primary shade already gives the accent per scheme, but that of the dark scheme also in print
  '--mantine-color-blue-filled': 'accent',
  // Mantine's hover and tint of the primary color are other shades of its blue than the accent's
  '--mantine-color-blue-filled-hover': 'accent-hover',
  '--mantine-color-blue-light': 'accent-tint',
}

/** As the variables of `tokens.css`, which hold the scheme's color on screen and the light one in print. */
const mantineVariables = Object.fromEntries(
  Object.entries(mantineRoles).map(([name, role]) => [name, `var(--${role})`]),
)

function moduleSource(resolver: Resolver): string {
  const light = resolver.apply({ theme: 'light' })
  const colors = {
    light: values(light, 'color'),
    dark: values(resolver.apply({ theme: 'dark' }), 'color'),
  }
  return [
    '// Generated by scripts/generate.ts from @rangefoundry/brand/tokens/ (pnpm run generate): do not edit.',
    '',
    ...constant('colors', 'Colors', 'The colors of the light and the dark scheme, by role.', colors),
    ...constant(
      'theme',
      'Theme',
      "The Mantine theme of the tokens, for Mantine's `createTheme`.",
      mantineTheme(light, colors),
    ),
    ...constant(
      'cssVariables',
      'CssVariables',
      'The scheme colors Mantine derives from its own palette, set to the variables of `tokens.css` (load it too): for `cssVariablesResolver`.',
      { variables: {}, light: mantineVariables, dark: mantineVariables },
    ),
  ].join('\n')
}

/** The readonly literal type of a JSON value, as `as const` infers it; an empty object has no keys. */
function literalType(value: unknown): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value)
  const members = Object.entries(value).map(([key, entry]) => `readonly ${JSON.stringify(key)}: ${literalType(entry)}`)
  return members.length === 0 ? 'Record<string, never>' : `{ ${members.join('; ')} }`
}

/** A constant typed by a named interface, which the library reference shows by name instead of the whole literal. */
const constant = (name: string, type: string, doc: string, value: unknown) => [
  `/** The type of \`${name}\`. */`,
  `export interface ${type} ${literalType(value)}`,
  '',
  `/** ${doc} */`,
  `export const ${name}: ${type} = ${JSON.stringify(value, null, 2)}`,
  '',
]

/** Writes `src/index.ts`, the values as typed constants with the Mantine theme. */
function moduleOutput(): Plugin {
  return {
    name: 'design-tokens-module',
    build({ resolver, outputFile }) {
      outputFile('src/index.ts', moduleSource(resolver))
    },
  }
}

const cssOutput = css({
  filename: 'css/tokens.css',
  legacyHex: true,
  // the colors keep Brand's names (--surface, --ink); every other token is named by its id (--space-md)
  variableName: (token) => `--${token.id.replace(/^color\./, '').replaceAll('.', '-')}`,
  permutations: [
    {
      input: { theme: 'light', density: 'fine' },
      prepare: (body) => `:root {\n  color-scheme: light;\n  ${body}\n}`,
    },
    {
      input: { theme: 'dark', density: 'fine' },
      include: ['color.**'],
      exclude: ['color.select'],
      // screen only, so a page printed with the dark scheme on comes out light
      prepare: (body) => `@media screen {\n  ${darkScheme} {\n    color-scheme: dark;\n    ${body}\n  }\n}`,
    },
    {
      input: { theme: 'dark', density: 'fine' },
      include: ['color.**'],
      exclude: ['color.select'],
      prepare: (body) =>
        `@media screen and (prefers-color-scheme: dark) {\n  ${systemScheme} {\n    color-scheme: dark;\n    ${body}\n  }\n}`,
    },
    {
      input: { theme: 'light', density: 'coarse' },
      include: ['size.**', 'font.size.field'],
      prepare: (body) => `@media (pointer: coarse) {\n  :root {\n    ${body}\n  }\n}`,
    },
  ],
})

/** The generated files, `css/tokens.css` and `src/index.ts`, from the DTCG source in `tokens/` of `@rangefoundry/brand`. */
export async function outputs(): Promise<{ filename: string; contents: string }[]> {
  const logger = new Logger({ level: 'warn' })
  const config = defineConfig(
    {
      tokens: [source.pathname],
      outDir: './',
      lint: { rules: { 'a11y/min-contrast': ['error', { level: 'AA', pairs: contrastPairs }] } },
      plugins: [lintEveryContext(), cssOutput, moduleOutput()],
    },
    { cwd: root, logger },
  )
  const { tokens, resolver, sources } = await parse([{ src: readFileSync(source, 'utf8'), filename: source }], {
    config,
    logger,
    skipLint: true,
  })
  const { outputFiles } = await build(tokens, { resolver, sources, config, logger })
  return outputFiles.map(({ filename, contents }) => ({ filename, contents: String(contents) }))
}

if (import.meta.main) {
  for (const { filename, contents } of await outputs()) {
    const file = new URL(filename, root)
    mkdirSync(new URL('.', file), { recursive: true })
    writeFileSync(file, contents)
  }
}
