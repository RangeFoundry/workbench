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

## Open

- Stopgap on low desktop windows (lower than 56em): the chart key folds behind "Key (n)" on the chart's control row, and the chart's minimum height is 126 px instead of 160 px. Both rules carry a `shortcut:` comment (`interior-chart.tsx`, `globals.css`). The owner picked the desktop ladder layout in which the chart takes the free height, a step strip runs under it, and the full step grid moves to the Ladder tab. R3-6 builds it.
- R3-2: the cartridge record's fact strip and dimension tables keep their symbols, the names in the notes. Plain names there push the 1280 x 800 record past one screen (`cartridges.spec.ts`); they need the token pass (R3-4) or the record layout (R3-7).
- R3-2: the proposed "New firearm from this load" (fields-9) is not built; the picker links to the library instead.
- The owner has not yet confirmed: the speed in the key row, the Data button in the key row, the CIP line named only in the key, and the 10 % burnt line left unnumbered.

## For the next pass

- The chart key is a grid of 8rem columns; the Data button holds the first row's end. A new key item costs a row on a phone, and the phone spec checks that the playback stays in view.
- `workbench-no-scroll.spec.ts` leaves no spare height in the desktop results column at 1280 x 650 and 1280 x 800.
- The axe review list (`apps/e2e/tests/web/a11y-lists.json`) holds entries for `chart-switch`, `chart-key`, `event-number` and `alpha-badge`.
- R3-6: when the step grid leaves the results column, remove both stopgaps (the `fold` media query and "Key (n)" button in `interior-chart.tsx`, the 126 px rule in `globals.css`) and run `workbench-no-scroll.spec.ts` at 1280 x 650 and 1280 x 800.
- Pressure ranges belong to R3-6; phone tab names, hiding Run and the 400 % zoom strip belong to R3-5.
- R3-10 (load tabs, names and drafts): a handoff with `into=open` puts the records into the draft the workbench restores (`putInto` in `use-load-tabs.ts`); a closed tab or a new tab model must keep that path. `record-handoff.spec.ts` covers a record, the comparison and the bullet designer at 390 and 1280 px, and fails when a handoff opens a second load or drops the open one's charge.
- The open load's name for "Use in this load" comes from `localStorage` `shownLoad` (`lib/open-loads.ts`); a rename in R3-10 must keep it current.
