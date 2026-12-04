---

title: Supported browsers
description: The browsers and phone widths the web app supports, why each version is the floor, the JavaScript weight budget, and the checks that keep the code within them.
---

# Supported browsers

The web app supports these browsers and widths. An older browser may open it, but a page can fail without a message.

| Browser                | Oldest version |
| ---------------------- | -------------- |
| Chrome, Edge           | 111            |
| Firefox                | 121            |
| Safari (macOS and iOS) | 16.4           |
- Phone widths: 320 and 390 CSS px.
- Performance: no budget is checked yet; `pnpm run pages:build` prints the size of the client's scripts and styles.

## Offline

After the first visit the app opens without a network, once that visit has installed its service worker. The worker registers after the page has loaded, so leaving at once can skip it, and a browser that refuses workers (some private windows) keeps the app online only. The worker keeps the app and the catalogue index on the device, its tools while they fit the build's precache budget, and the records and tools you opened. A record page never opened says it is not available offline. A new version of the app takes over once every tab of the site is closed. The worker never reads your own records, which stay in the browser's store.

## Why these versions

- Firefox 121: the styles use the CSS `:has()` selector ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/:has#browser_compatibility), Firefox 121). A browser without it drops each such rule, among them the phone layout of the workbench, whose readout bar could then cover the inputs. Share links also compress the load with `CompressionStream('deflate-raw')` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/CompressionStream#browser_compatibility), Firefox 113), and the code uses `Array.prototype.toSorted` ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/toSorted#browser_compatibility), Firefox 115).
- Safari 16.4: `CompressionStream` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/CompressionStream#browser_compatibility)), and the width queries of the styles and components are written in range syntax, such as `(width < 48em)` ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/@media#browser_compatibility), Safari 16.4). A browser without it drops the phone rules, and the components' queries never match.
- Chrome and Edge 111: the styles mix colors with CSS `color-mix()` ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/color-mix#browser_compatibility), Chrome 111).

## Checks

- `tools/test/browser-builtins.test.ts` (part of `pnpm test`) searches the browser code (`apps/web/src` and the sources of units, locale-format, design-tokens, ui, statistics, ballistics, shot-groups, drawing, schema, api, importers, catalog, use-cases and target-recognition) for built-ins one of these browsers lacks, from the MDN compatibility data, such as `URL.canParse`, `AbortSignal.any`, `Object.groupBy` or `Promise.withResolvers`. The test lists every name it checks. A use fails the test: replace it, as `anySignal` of `apps/web/src/lib/any-signal.ts` replaces `AbortSignal.any`.
- The Set methods `union`, `intersection` and `difference` are not checked, as zod's `z.union` has the same name.
- `apps/docs/scripts/media-range.test.mts` (part of `pnpm test`) fails a width or height query in the `min-`/`max-` form, such as `(max-width: 996px)`, in the tracked CSS and TypeScript files: write `(width <= 996px)`.
- The e2e smoke spec runs in Chromium, and in Firefox and WebKit with `ALL_ENGINES` set.
- The print checks (the e2e specs that emulate print media) run in Chromium only, so the print layout in Firefox and Safari is not tested.
