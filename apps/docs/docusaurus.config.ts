import { execFileSync } from 'node:child_process'
import type { Options as SitemapOptions } from '@docusaurus/plugin-sitemap'
import type { Options as ThemeOptions } from '@docusaurus/theme-classic'
import type { UserThemeConfig } from '@docusaurus/theme-common'
import type { Config } from '@docusaurus/types'
import rehypeKatex from 'rehype-katex'
import remarkMath from 'remark-math'
import { failOnMathErrors, katexOptions } from './scripts/math.mts'
import { repoFacts } from './scripts/repo-facts.mts'

const baseUrl = process.env.DOCS_BASE_URL ?? '/'
// the web app the navbar links to: a full URL (a path would resolve under baseUrl); no link when unset
const appUrl = process.env.APP_URL

// the navbar's repository widget: read once per build, the browser makes no request to GitHub
const repo = 'RangeFoundry/workbench'

const config = async (): Promise<Config> => ({
  title: 'RangeFoundry Workbench',
  tagline: 'Documentation',
  // GitHub Pages: DOCS_URL is the site origin, DOCS_BASE_URL the path of the docs ("/repository/docs/")
  url: process.env.DOCS_URL ?? 'https://rangefoundry.github.io',
  baseUrl,
  // the CLI's result schema at the address of its $id
  staticDirectories: ['static', '../../apps/cli/schema'],
  // broken links never fail the build; explicit, as onBrokenLinks defaults to throw (anchors in v4)
  onBrokenLinks: 'warn',
  onBrokenAnchors: 'warn',
  // .md files are plain Markdown, .mdx files are MDX
  markdown: { format: 'detect', hooks: { onBrokenMarkdownLinks: 'warn' } },
  stylesheets: [`${baseUrl}pagefind/pagefind-component-ui.css`],
  // the search box of src/theme/SearchBar.tsx: it reads the index next to this script
  scripts: [{ src: `${baseUrl}pagefind/pagefind-component-ui.js`, defer: true }],
  // the pieces of the classic preset the site uses, without its SVG-as-component and search plugins
  themes: [['@docusaurus/theme-classic', { customCss: './src/css/custom.css' } satisfies ThemeOptions]],
  plugins: [
    [
      '@docusaurus/plugin-content-docs',
      {
        routeBasePath: '/',
        sidebarPath: './sidebars.ts',
        remarkPlugins: [remarkMath],
        rehypePlugins: [[rehypeKatex, katexOptions], failOnMathErrors],
        breadcrumbs: true,
      },
    ],
    ['@docusaurus/plugin-sitemap', {} satisfies SitemapOptions],
    // `?raw` imports a file's text (the doc examples) with webpack's built-in asset type in place of raw-loader; `!` before the path skips the TypeScript loader (`!!` would also drop the asset type)
    () => ({
      name: 'raw-source',
      configureWebpack: () => ({
        module: { rules: [{ resourceQuery: /raw/, type: 'asset/source' }] },
      }),
    }),
    // the search index of the built site, docs and both reference sites (scripts/search.mts), in its own process, as the config loader cannot require the ESM-only pagefind package
    ({ siteDir }) => ({
      name: 'search-index',
      postBuild: ({ outDir }) => {
        execFileSync(process.execPath, ['scripts/search.mts', outDir], {
          cwd: siteDir,
          stdio: 'inherit',
        })
      },
    }),
  ],
  themeConfig: {
    navbar: {
      title: 'RangeFoundry Workbench',
      items: [
        { type: 'docSidebar', sidebarId: 'guides', label: 'Guides', position: 'left' },
        { type: 'docSidebar', sidebarId: 'models', label: 'Models', position: 'left' },
        { type: 'docSidebar', sidebarId: 'data', label: 'Data', position: 'left' },
        { type: 'docSidebar', sidebarId: 'contributing', label: 'Contributing', position: 'left' },
        // static sites outside the docs routes: TypeDoc (static/library/, typedoc.config.mjs) and the REST page (static/rest/, scripts/openapi.mts)
        { to: 'pathname:///library/', label: 'Library', position: 'left', target: '_self' },
        { to: 'pathname:///rest/', label: 'REST API', position: 'left', target: '_self' },
        ...(appUrl ? [{ href: appUrl, label: 'Web app', position: 'right' as const, target: '_self' }] : []),
        { type: 'custom-repo', repo, facts: await repoFacts(repo), position: 'right' },
        { type: 'search', position: 'right' },
      ],
    },
    docs: { sidebar: { hideable: true, autoCollapseCategories: true } },
    colorMode: { respectPrefersColorScheme: true },
  } satisfies UserThemeConfig,
})

export default config
