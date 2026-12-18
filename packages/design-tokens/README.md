# @rangefoundry/design-tokens

The Mantine theme of the Workbench app, built on the tokens of [`@rangefoundry/brand`](https://github.com/RangeFoundry/brand) from npm. Private to this repository: it is not published.

- `@rangefoundry/design-tokens`: the Mantine `theme` and the `cssVariables` for Mantine's `cssVariablesResolver`, which read the variables of `@rangefoundry/brand/tokens.css`
- `@rangefoundry/design-tokens/mantine-print.css`: Mantine's dark scheme in the light colors in print; load it after Mantine's styles and `tokens.css`

```js
import { createTheme, MantineProvider } from '@mantine/core'
import { cssVariables, theme } from '@rangefoundry/design-tokens'
import '@rangefoundry/brand/tokens.css'
import '@rangefoundry/brand/fonts.css'
import '@rangefoundry/design-tokens/mantine-print.css'

<MantineProvider theme={createTheme(theme)} cssVariablesResolver={() => cssVariables} />
```

The palette, sizes, the Albert Sans font and the Docusaurus and BuildGuide mappings come from `@rangefoundry/brand`: `tokens.css`, `fonts.css`, `docusaurus.css`, `buildguide.css` and the constants `colors` and `tokens`. The theme takes Mantine's blue at the accent's shades and the font, type sizes, spacing and radius from `tokens`. Mantine's input edges and fills and its table borders read its gray and dark shades, which serve both control edges and separators; `ui` sets those per component.

`@rangefoundry/brand` is pinned to an exact version in the `catalog` of `pnpm-workspace.yaml`. After a brand release, move the catalog entry to the new version, run `pnpm run generate` and commit `src/index.ts`. The tests fail when the committed file differs from what the brand's tokens generate, or when Mantine, the CSS variables, Docusaurus and BuildGuide show a role differently.

License: MIT
