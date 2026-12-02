import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { type ESTree, type Plugin, parseSync, Visitor } from 'vite'

type Property = ESTree.ObjectExpression['properties'][number]

/** The text of a string literal or of a template literal without expressions; undefined for anything else. */
const literal = (node: ESTree.Node | undefined): string | undefined => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0)
    return node.quasis[0]?.value.cooked ?? undefined
}

const named = (p: Property, name: string) =>
  p.type === 'Property' && !p.computed && p.key.type === 'Identifier' && p.key.name === name

const value = (properties: Property[], name: string) => {
  const p = properties.find((q) => named(q, name))
  return p?.type === 'Property' ? literal(p.value) : undefined
}

/** A package's modules (under `dir`) whose English catalog the app loads before it renders, as `src/i18n/lingui.ts` loads ui's. */
export type Preloaded = { dir: string; catalog: string }

/** The modules of `src` by the modules that run them (static and dynamic imports, re-exports and `new URL` worker entries; `import type` left out), and the English catalogs each passes to `loadEnglish` at its top level, read from the parsed module so comments do not count. */
function moduleGraph(src: string) {
  const importers = new Map<string, Set<string>>()
  const loads = new Map<string, Set<string>>()
  for (const f of readdirSync(src, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || !/\.tsx?$/.test(f.name) || /\.test\.tsx?$/.test(f.name)) continue
    const file = path.join(f.parentPath, f.name)
    const { program } = parseSync(file, readFileSync(file, 'utf8'))
    const run = (spec: string | undefined) => {
      if (!spec || !/^(\.|@\/)/.test(spec)) return
      const bare = spec.split('?')[0] as string
      const base = bare.startsWith('@/')
        ? path.join(src, bare.slice(2))
        : path.resolve(f.parentPath, bare)
      const target = [base, `${base}.ts`, `${base}.tsx`].find(
        (c) => /\.tsx?$/.test(c) && existsSync(c),
      )
      if (target) importers.set(target, (importers.get(target) ?? new Set()).add(file))
    }
    const catalogs = new Map<string, string>()
    new Visitor({
      ImportDeclaration: (node) => {
        if (node.importKind === 'type') return
        run(node.source.value)
        const [first] = node.specifiers
        if (
          first?.type === 'ImportDefaultSpecifier' &&
          /^\..*\/locales\/en\/.+\.json$/.test(node.source.value)
        )
          catalogs.set(first.local.name, path.resolve(f.parentPath, node.source.value))
      },
      ExportNamedDeclaration: (node) => run(node.source?.value),
      ExportAllDeclaration: (node) => run(node.source.value),
      ImportExpression: (node) => run(literal(node.source)),
      NewExpression: (node) => {
        if (node.callee.type === 'Identifier' && node.callee.name === 'URL')
          run(literal(node.arguments[0]))
      },
    }).visit(program)
    // top level only: a call inside a function may run after the module's texts render, or never
    for (const statement of program.body) {
      const call = statement.type === 'ExpressionStatement' ? statement.expression : undefined
      if (call?.type !== 'CallExpression') continue
      if (call.callee.type !== 'Identifier' || call.callee.name !== 'loadEnglish') continue
      for (const a of call.arguments) {
        const catalog = a.type === 'Identifier' ? catalogs.get(a.name) : undefined
        if (catalog) loads.set(file, (loads.get(file) ?? new Set()).add(catalog))
      }
    }
  }
  /** Whether `catalog` is loaded wherever `file` runs, before its texts render: `file` loads it, or every module that runs `file` is covered (a value of `file` reaches a page through one of them, which has run, and so loaded the catalog, by then). */
  const covered = (file: string, catalog: string, seen: Set<string> = new Set()): boolean => {
    if (loads.get(file)?.has(catalog)) return true
    const by = importers.get(file)
    // an entry or a cycle: nothing proves the catalog loaded
    if (!by?.size || seen.has(file)) return false
    return [...by].every((i) => covered(i, catalog, new Set(seen).add(file)))
  }
  return covered
}

const idsOf = (catalog: string) =>
  new Set(Object.keys(JSON.parse(readFileSync(catalog, 'utf8')).messages))

/** The ids `file` may drop the English of: a module of a `preloaded` package, that package's catalog; a module of `src`, its own catalog (`scripts/english-catalogs.mts`) when that is loaded wherever the module runs. */
const graphs = new Map<string, ReturnType<typeof moduleGraph>>()
const idsFor = (src: string, preloaded: Preloaded[], file: string) => {
  const pkg = preloaded.find((p) => file.startsWith(`${p.dir}${path.sep}`))
  if (pkg) return idsOf(pkg.catalog)
  if (!/\.tsx?$/.test(file) || !file.startsWith(src)) return null
  const catalog = path.join(
    src,
    'locales/en',
    `${path.relative(src, file).replace(/\.tsx?$/, '')}.json`,
  )
  const covered = graphs.get(src) ?? moduleGraph(src)
  graphs.set(src, covered)
  return existsSync(catalog) && covered(file, catalog) ? idsOf(catalog) : null
}

/** Drops the English `message` of a Lingui descriptor (`{ id, message }`, or the options of `i18n._(id, values, { message })`) whose id an English catalog loaded wherever the module runs holds, so a page carries that English once: for a module of `src`, its own catalog (`scripts/english-catalogs.mts`), loaded by itself or by every module that runs it; for a module of a `preloaded` package, that package's catalog. Lingui's `descriptorFields` (https://lingui.dev/ref/vite-plugin#native-macro-transform) does this for macros only, which the app does not use. */
export const englishOnce = (src: string, preloaded: Preloaded[] = []): Plugin => ({
  name: 'english-once',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0] ?? id
    if (!/\.[jt]sx?$/.test(file)) return null
    const ids = idsFor(src, preloaded, file)
    if (!ids) return null
    const cuts: [number, number][] = []
    const drop = (properties: Property[], descriptorId: string | undefined) => {
      const i = properties.findIndex((p) => named(p, 'message'))
      const p = properties[i]
      if (
        !p ||
        descriptorId === undefined ||
        !ids.has(descriptorId) ||
        value(properties, 'message') === undefined
      )
        return
      const before = properties[i - 1]
      const after = properties[i + 1]
      // the only property takes its trailing comma along
      const alone = p.end + (/^\s*,/.exec(code.slice(p.end))?.[0].length ?? 0)
      cuts.push(before ? [before.end, p.end] : after ? [p.start, after.start] : [p.start, alone])
    }
    new Visitor({
      ObjectExpression: (node) => drop(node.properties, value(node.properties, 'id')),
      CallExpression: (node) => {
        const [first, , options] = node.arguments
        if (
          node.callee.type === 'MemberExpression' &&
          node.callee.property.type === 'Identifier' &&
          node.callee.property.name === '_' &&
          options?.type === 'ObjectExpression' &&
          first?.type !== 'SpreadElement'
        )
          drop(options.properties, literal(first))
      },
    }).visit(parseSync(file, code).program)
    if (cuts.length === 0) return null
    let out = code
    for (const [start, end] of cuts.sort((a, b) => b[0] - a[0])) {
      // a cut must hold the property it drops: offsets that are not the code's would corrupt the module
      if (!/^[\s,]*message\s*:/.test(out.slice(start, end)))
        this.error(`${file}: no message at ${start}`)
      out = out.slice(0, start) + out.slice(end)
    }
    return { code: out, map: null }
  },
})
