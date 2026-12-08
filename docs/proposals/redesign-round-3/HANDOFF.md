# Redesign round 3: handoff

Round 3 is built pass by pass on one branch, `feat/redesign-round-3`, in one draft pull request. Each pass adds its own section to the pull request body and its own shot folder next to this file.

## Built

### R3-1. Plain words on the Workbench

Shots: [`r3-1/`](r3-1/), `before-*` from `main`, `after-*` from the branch.

- Chart: pressure always on the left. Two named switches, "Right axis" (Velocity, Energy) and "Along" (Travel, Time), replace "Both" and the single letters.
- Events: numbered circles above the plot, with a key under the chart. The key lists the CIP line, each event at its place and a burn event outside the barrel. z1 is no line on the chart; the Data table keeps it with its name.
- Pmax lines: "85 % of CIP Pmax" at every width, on a page-colored box. The CIP line has no label on the plot; the key names it.
- Playback: one 44 x 44 play button (row height on desktop), 8 px from the scroll edge. The speed ("5000× slower", from the catalogs) moved into the key row.
- A refused run: the result strip and the phone footer name the reason or the first warning. The footer jumps to the field, and the field shows the message.
- Touch: segment and tab text centered; the desktop chart switches have the row height.
- Accessibility: the drawer close button has a name, "More for this page" holds only menu items, "Reset all" is 24 px or taller.
- Top bar: Alpha is a 12 px text tag, the Safety button always shows its word (hidden visually below 360 px), "..." aligns with the load picker, the result and file status share one style.
- Control audit items:
  - state-1: one draft status, "Draft, autosaved {time}"; German "Entwurf" everywhere.
  - fields-2: an out-of-range charge is named at the field.
  - fields-12: the burn-form symbols read as words ("Factor a", "First exponent m", "Second exponent q", "Second stage from z1"); the empty Lagrange value reads "not set".
  - misc-1: the status line is no Tab stop; it wraps instead of cutting.

### R3-2. Record handoffs, fit check and sources

Shots: [`r3-2/`](r3-2/), `before-*` from the branch before R3-2, `after-*` from the branch.

- Handoffs: every record, the bullet comparison and both designers lead with "Use in this load", the open load's name on a second line, then "Start a new load". Below 75em of page width the record's primary action sits under the title (`.record-phone-action`); the designers put it in the drawing's head, on a phone over the drawing.
- Designers hand off the browser's record (`bullet=user:<id>&into=open`) once it is kept, else the catalogue record they started from. The workbench link accepts `user:<id>` for a cartridge, bullet or powder (`lib/query.ts`).
- Fit check: the Bullet card names a bullet that does not fit the cartridge, read at render from the chosen cartridge and the bullet's diameter, so the order in which a handoff's records arrive does not matter.
- Sources: every list has a Source column (screen only on cartridges, where print keeps the name its two lines); a phone row shows the mark in its facts line; the Source filter lists each mark beside its plain name. The source mark stays beside a record's title at every width; target, discipline and federation records have one. The CIP badge names the commission on hover and for screen readers.
- Name is the first list column. The bullet list hides Manufacturer and Caliber below a 64rem list box and names the maker in the name cell there; Type is 9rem.
- Designers: the cartridge designer names each CIP symbol beside it; the "Started from" line scrolls with the fields instead of covering them.
- Shot groups: "Link to load" under the statistics at every width.
- fields-9: an empty firearm library reads "No firearm in your library yet", and the picker offers "Add a firearm (opens a new tab)".

### R3-10. Load tabs, names and drafts

Shots: [`r3-10/`](r3-10/), `before-*` from the branch before R3-10, `after-*` from the branch.

- Close: an unsaved tab asks "Save and close", "Close without saving" or Cancel (`choiceDialog` in `confirm.tsx`). Save goes through the File menu's Save, which now resolves true once saved; a tab behind the shown one is shown first, once its records are in (`recordsPending`), and the tab shown before comes back when Save fails. Every close offers Undo, which puts the tab back in its place with its draft; when its saved load is open in another tab again, Undo shows that tab instead, and a rename or delete in Saved loads withdraws the Undo.
- Tabs: a tablist from 48em. A tab shows the name and, after a run, the muzzle velocity; the tooltip holds the full name and the charge, pressure and velocity. Arrow keys, Home and End move the focus, Enter shows a load, Alt+Shift+Left/Right and a drag move a tab, Delete and a middle click close one, F2 and a double click rename the shown one. Tabs are at most 8.5 rem, the row scrolls sideways and fades at an end that hides tabs, the shown tab scrolls into view, and "All n" lists every load.
- "+": the cartridge search takes the focus and a status line says "New load is open".
- Rename: a 20 rem field over the start of the strip, its keys and character count under it; a phone adds Done.
- Names: a load nobody named is "cartridge · powder charge" (`generatedName`); the long name (`fullName`) is the tooltip and the printed name. Save names the record by the short name.
- File status: the persistent storage warning shows once per browser (`storageNoted`) and clears with the next action; Saved loads keeps saying it.
- Import: a failed import reads "Nothing was imported." and says what to open or paste; a table with no kind says what to do and where a chronograph file goes.
- Saved loads: labelled buttons, a check on a load open in a tab, names that wrap.
- Result tabs: no More menu. The row wraps, with short labels (Ladder, Chrono, Barrel; German Leiter, Chrono, Lauf, Pulver), and shows before the first run with Chart, Ladder, Barrel and Powders disabled and titled why.

## Open

- Stopgap on low desktop windows (lower than 56em): the chart key folds behind "Key (n)" on the chart's control row, and the chart's minimum height is 126 px instead of 160 px. Both rules carry a `shortcut:` comment (`interior-chart.tsx`, `globals.css`). The owner picked the desktop ladder layout in which the chart takes the free height, a step strip runs under it, and the full step grid moves to the Ladder tab. R3-6 builds it.
- R3-2: the cartridge record's fact strip and dimension tables keep their symbols, the names in the notes. Plain names there push the 1280 x 800 record past one screen (`cartridges.spec.ts`); they need the token pass (R3-4) or the record layout (R3-7).
- R3-2: the proposed "New firearm from this load" (fields-9) is not built; the picker links to the library instead.
- The owner has not yet confirmed: the speed in the key row, the Data button in the key row, the CIP line named only in the key, and the 10 % burnt line left unnumbered.
- R3-10: a chronograph CSV under Import is not read as shots; the import says to add it in the Chrono tab. The offer "Add n shots to this load" needs a detector and a path from the File menu into the Measurements sessions.
- R3-10: after a reload, loads that were never saved come after the saved ones; a reorder among saved loads is kept.
- R3-10: a tab shows only the muzzle velocity, because the text spacing check (`text-spacing.spec.ts`) cuts no text and an 8.5 rem tab cannot hold charge, pressure and velocity. Exempting `.load-tab` like the other names would show all three with an ellipsis; that loosens a check, so it waits for the owner.
- R3-10: the Undo of a closed tab lasts while its notice shows (10 s, held under the pointer); a reload drops it. "Recently closed" (7 days) is not built.

## For the next pass

- R3-3 (one range store): the result tab "Chrono" is still the tab value `measurements` (`?tab=measurements`), and its panel prints as "Measurements". The phone "Range" tab and the Chrono tab both take velocities; one store must keep both views. A closed tab's draft lives only in memory while its Undo shows (`close` in `use-load-tabs.ts`); a store change that writes sessions on Save goes through `storeLoad`, which "Save and close" reaches through the File menu's Save.
- `load-tabs.spec.ts` covers Save and close, Undo with a reload, a moved tab by key and by drag, and every result tab at 390 and 1280 before and after the first run.
- The chart key is a grid of 8rem columns; the Data button holds the first row's end. A new key item costs a row on a phone, and the phone spec checks that the playback stays in view.
- `workbench-no-scroll.spec.ts` leaves no spare height in the desktop results column at 1280 x 650 and 1280 x 800.
- The axe review list (`apps/e2e/tests/web/a11y-lists.json`) holds entries for `chart-switch`, `chart-key`, `event-number` and `alpha-badge`.
- R3-6: when the step grid leaves the results column, remove both stopgaps (the `fold` media query and "Key (n)" button in `interior-chart.tsx`, the 126 px rule in `globals.css`) and run `workbench-no-scroll.spec.ts` at 1280 x 650 and 1280 x 800.
- Pressure ranges belong to R3-6; phone tab names, hiding Run and the 400 % zoom strip belong to R3-5.
- R3-10 (load tabs, names and drafts): a handoff with `into=open` puts the records into the draft the workbench restores (`putInto` in `use-load-tabs.ts`); a closed tab or a new tab model must keep that path. `record-handoff.spec.ts` covers a record, the comparison and the bullet designer at 390 and 1280 px, and fails when a handoff opens a second load or drops the open one's charge.
- The open load's name for "Use in this load" comes from `localStorage` `shownLoad` (`lib/open-loads.ts`); a rename in R3-10 must keep it current.
