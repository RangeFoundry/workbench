# e2e: clicks, hovers and timing

Read before changing a spec or a helper in `apps/e2e/tests/web/`.

- A click with a `timeout` can land after it: the page handles it late, the call throws anyway. Inside `toPass` or before a fallback, check what the earlier click did before clicking again. `chooseSavedLoad` in `apps/e2e/tests/web/workbench.ts` clicks Open and Saved loads only while the Saved loads drawer is closed; `openTab` in `workbench-output.spec.ts` opens More only while the tab's panel is hidden. Opening a load over unsaved changes asks "Discard the unsaved changes and start a new record?", and that dialog's overlay blocks the next click.
- Open a page with `gotoHydrated` (`apps/e2e/tests/web/nav.ts`), not a plain `page.goto`, before a hover or a click that React must handle: an event before hydration is lost.
- Prove a timing fix with a reproduction that fails every time: a capture-phase listener that busy-waits past the timeout. CPU throttling (`Emulation.setCPUThrottlingRate`) reproduces such races only some of the time, and with several workers it also runs out the 15-second waits of slow steps such as `runSavedLoad`; throttle after the slow setup.
- Pick an option of a Mantine Select with a click on it, found on `page` because the dropdown sits in a portal (`page.getByRole('option', { name })`), and read the field with a retrying assertion (`toHaveValue`), not with click, ArrowDown, Enter and one `inputValue()`. Two ways those keys can leave the field empty:
  - Shown only with the timer held back by hand: opening the Select starts a 0 ms timer that sets the highlighted option to the chosen one, none in a Select without a value (`updateSelectedOptionIndex` in Mantine's `use-combobox`). When it runs after ArrowDown in such a Select, Enter has no option to pick.
  - Read in the code, not run: a controlled Select writes its text in an effect after the key event, so a single read can come before it.
