# @rangefoundry/ui

The shared interface base of the web apps: Mantine on the design tokens, with its controls sized for a fine and a coarse pointer, and Storybook with every story tested in browsers. Private to this repository: it is not published.

```js
import { setupI18n } from '@lingui/core'
import { UiProvider, uiMessages } from '@rangefoundry/ui'
import '@rangefoundry/ui/base.css'
import '@rangefoundry/ui/ui.css'

const i18n = setupI18n({ locale: 'de', messages: { de: { ...uiMessages.de, ...appMessages.de } } })

<UiProvider i18n={i18n} defaultColorScheme="auto">{app}</UiProvider>
```

The frame of an app: `AppFrame` holds the top bar (menu button below 75em, brand, end actions, an `account` slot that only a surface with accounts fills), the main navigation (an icon rail from 75em; below it a drawer the menu button opens, which keeps the focus inside, closes on Escape, a followed link or a control that opens a dialog (`aria-haspopup="dialog"`) and gives the focus back to the menu button; `onDrawerClosed` then runs, so that dialog opens after the drawer) and the page, with a gutter; `PageBar` starts the page with its only `h1`, a status line (a `BarCount` in it is a live region) and the actions, folded behind a "Page actions" panel when narrow, with no styles of its own: the app styles its class names; `NavItem` is a navigation link with a Lucide icon (`lucide-react` is a peer dependency: the app imports the icons) that takes anchor props, so a router wraps it (TanStack Router's `createLink(NavItem)`). Their labels are `ui`'s own messages.

The rows behind a table come from a `DataSource`: a query of TanStack Table's column filters and sorting with a range of rows returns those rows and how many match in all. `arraySource` answers from rows in memory; the device's index and the catalog read in chunks implement the same interface, and `test/data-source-contract.ts` holds the behavior each one must pass. Text sorts by one collation (`Intl.Collator('en', { numeric: true })`), numbers before text, so every source pages the same rows.

Messages: `ui` takes the app's Lingui `i18n` (`UiProvider i18n={i18n}`), into which the app loads `uiMessages[locale]` beside its own catalog; the app activates a locale before it renders, since Lingui's provider renders nothing until one is active. `ui`'s messages use the runtime API with explicit ids (`i18n._({ id: 'ui.frame.menu', message })`), since `tsc` builds it and transforms no macros; the ids sit under `ui.`, so an app's catalog spread over them cannot replace one by a clashing id; `pnpm run messages` extracts them into `src/locales/*.po` (English from the code, German by hand), and the build compiles them with `lingui compile --strict`, which fails on a missing German message. An id the English catalog lacks fails `tsc -p test`: `test/lingui.d.ts` registers ui's ids for ui's own code (`test/message-ids.ts` holds the check); an app registers only its own ids, since ui's declarations hold no message call. `pnpm test` runs `lingui check sync`, which fails when the catalogs differ from what `pnpm run messages` would write (a changed English text, a removed id). The catalogs compile in `build` (and before `storybook`); run the build after editing a PO file. Storybook's toolbar switches the stories between English and German.

`base.css` brings Mantine's styles, the tokens of `@rangefoundry/brand` with the print fix of `@rangefoundry/design-tokens` and the Albert Sans font of `@rangefoundry/brand` in that order; an app that loads Mantine's styles, the tokens and its font itself (the web app's Start root, whose own cascade layers hold them) leaves it out. `ui.css`, loaded after them, sets Mantine's controls on the tokens: rows (`size="xs"`), bars (`size="sm"`) and the dense field of property grids (`size="field"`, 24 px) take the size tokens, which are 44 px with 16 px field text under a coarse pointer; input edges take the control-edge color; a field and every Mantine control show a 2 px focus ring in the focus color; links take the text color and stay underlined; the marks of a checked box or radio take the accent's text color, and an unchecked one shows a control edge on the page color. A Vite build resolves the package imports of `base.css`. `UiProvider` gives filled controls of the accent the accent's text color in each scheme (Mantine's own is white, 2.5:1 on the dark accent). Its theme sets the control sizes as component defaults (buttons, icon buttons and fields at the bar size, boxes, radios and switches at xs, close buttons at 24 px), and `decimalMark` (`.` or `,`, `.` when absent) is the mark number inputs write; besides it takes only the color-scheme props: Mantine's theme, class-name and variable props would undo `ui.css` or the tokens.

Commands, in this folder:

- `pnpm run storybook`: the workshop on port 6006
- `pnpm test`: every story rendered on the server in Node, without a browser global; publint and Are The Types Wrong
- `pnpm run test:browser`: every story as a test with axe (WCAG 2.2 AA) in Chromium at 320, 390 and 1280 px in the light scheme and at 390 px in the dark and forced-colors schemes, and in WebKit with touch; then `storybook build`; needs the Playwright browsers (CI runs it in the Playwright image)

A story goes in `stories/`; its `play` function holds the checks a story needs beyond axe.

License: AGPL-3.0-or-later
