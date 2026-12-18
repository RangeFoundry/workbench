# @rangefoundry/design-tokens

The RangeFoundry palette (version 2: warm-stone OKLCH neutrals with an sRGB hex fallback, Mantine's blue as the one accent) and the interface sizes as one DTCG 2025.10 source in `tokens/`, built with Terrazzo into files every surface uses: CSS variables for any page, Docusaurus and BuildGuide, typed constants and the Mantine theme. The generated files are committed, so a site needs no Node to use them. Private to this repository: it is not published.

- `@rangefoundry/design-tokens`: `colors` per scheme, the Mantine `theme` and the `cssVariables` for Mantine's `cssVariablesResolver`, which read the variables of `tokens.css`
- `@rangefoundry/design-tokens/tokens.css`: the variables (`--surface`, `--ink`, `--space-md`, `--size-field`): light on `:root` (and in print); dark on screen on `data-mantine-color-scheme="dark"` or `data-theme="dark"`, else on the system setting; the coarse-pointer sizes under `pointer: coarse`
- `@rangefoundry/design-tokens/docusaurus.css`: Infima and Pagefind on the variables; load it after `tokens.css`
- `@rangefoundry/design-tokens/buildguide.css`: BuildGuide's `--ag-*` colors on the variables; load it after `tokens.css`
- `@rangefoundry/design-tokens/mantine-print.css`: Mantine's dark scheme in the light colors in print; load it after Mantine's styles and `tokens.css`
- `@rangefoundry/design-tokens/fonts.css`: the `@font-face` rules of Albert Sans, the face of `--font-family-ui`, on the variable Latin files of `fonts/` (`@rangefoundry/design-tokens/fonts/*`)

```js
import { createTheme, MantineProvider } from '@mantine/core'
import { cssVariables, theme } from '@rangefoundry/design-tokens'
import '@rangefoundry/design-tokens/tokens.css'
import '@rangefoundry/design-tokens/mantine-print.css'

<MantineProvider theme={createTheme(theme)} cssVariablesResolver={() => cssVariables} />
```

The page background is `--surface` and cards and panels take `--surface-alt`, the one panel step. Links take `--ink` and stay underlined; `--focus` is the 2 px focus ring and `--danger` the error text. The UI font is Albert Sans (`"Albert Sans"`, every weight): a surface that uses `--font-family-ui` loads `fonts.css`, or the stack falls back to the system font. `fonts/` is a copy of brand's `fonts/` at `BRAND_COMMIT`. Mantine's input edges and fills and its table borders read its gray and dark shades, which serve both control edges and separators; `ui` sets those per component.

`tokens/` is a copy of `tokens/` in [RangeFoundry/brand](https://github.com/RangeFoundry/brand), at the commit that `tokens/BRAND_COMMIT` names, which must be on brand's `main`. Change a token there; then copy brand's `tokens/` (and `fonts/` when it changed) at the merged commit into `tokens/`, write that commit's full SHA to `tokens/BRAND_COMMIT`, run `pnpm run generate` and commit the copy with the generated `css/tokens.css` and `src/index.ts`. The tests fail when `tokens/` differs from brand's at `BRAND_COMMIT` (they fetch it, so they need the network), when the committed files differ from the source, when a pair of `scripts/generate.ts` falls below its WCAG 2.2 contrast in either scheme, or when Mantine, the CSS variables, Docusaurus and BuildGuide show a role differently.

Other repositories install the package from a release tag. Each release attaches the built package to its GitHub Release as `rangefoundry-design-tokens-<version>.tgz`, which npm and pnpm install alike:

```sh
npm install --save-exact https://github.com/RangeFoundry/workbench/releases/download/v<version>/rangefoundry-design-tokens-<version>.tgz
```

License: MIT
