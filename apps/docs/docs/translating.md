---

title: Translating the interface
sidebar_position: 4
---

# Translating the interface

The web app's language is a setting (Settings, General, Language). There is one set of pages and URLs. English is the text in the source; each other language is one catalogue file that the browser loads when the language is chosen. A text a catalogue lacks is shown in English.

## Write a text

- Use `useTranslation()` from `src/i18n/language.ts` in a component: `const { t, tn } = useTranslation()`.
- `t('Close settings')` translates one text. Placeholders are `{name}`: `t('Value {n}', { n: 12.5 })`. A number value is written with the decimal mark of the language and no digit grouping.
- `tn(count, '{count} record', '{count} records')` picks the plural form of the language shown. `{count}` is filled in.
- Data that is shown later (page labels, table headings) is marked where it is defined with `msg('Cartridges')`, which returns the text itself, and translated where it is shown with `t(label)`.
- Pass literals only. A text built at run time does not compile, because the extraction reads the source. Build a sentence from placeholders, not by joining pieces: word order differs between languages.
- Text in JSX goes through an expression: `{t('Close')}`.
- Record names as published, exported file field names and the text inside the packages are not translated.
- Text that a data builder or a server page hands to a client component is a `LinguiWording` (`src/lib/wording.ts`): a Lingui message descriptor (`/*i18n*/ { id, message }`), or `verbatim(name)` for a name or printed value that stays as it is. A `Worded` is a function from `i18n` to text, worded where it is shown, so a stored one follows a language switch. The client shows a `LinguiWording` with `sayLingui(i18n, wording)`. The page bar and a panel take a message title with `translated`.
- A loading line, an error line and an empty list line are whole sentences in the tables of `components/states.tsx`, chosen by a key, so a new place that loads or lists adds its sentence there.
- A function that writes text takes the translator as its last parameter (`t`, and `tn` for counts). Text that a file or a link writes passes `english.t` from `src/i18n/translate.ts`. The printed pages (workbench report, load sheets, range card, target sheet, ladder target) follow the language shown, like the screen.
- A field spec's label and help are Lingui message descriptors (`/*i18n*/ { id, message }`); `specText(text, i18n)` translates them and `fieldError(spec, value, shown, i18n)` writes the error.
- A refusal, reason code or warning that came from the packages or the API stays English where it is held. Translate it where it is shown with `translateMessage(text, i18n)` (`src/lib/core-messages.ts`) and add it to `src/lib/core-message-table.ts` with an id under `coreMessage.`: its code, or for a refusal without a code its sentence with placeholders, as the message, and its German text in `src/locales/table/de.po`. `apps/web/test/core-messages.test.ts` fails for a text message of `packages/statistics/src`, `packages/ballistics/src`, `packages/use-cases/src` or `apps/api/src` the table lacks.
- A typed refusal (an `InputError` with an issue `{ code, params }`) gets its English sentence in `src/lib/refusal-words.ts`, `{name}` where a param stands, with an id `refusal.<code>` (the code in camel case) and its German text in `src/locales/table/de.po`; `tsc` fails while a code of the package's issue type has no words. Where such an error is shown, `translateMessage(refusalText(error), i18n)` (`src/lib/core-messages.ts`) shows its sentence: the language module loads the words once a page has started, so no page carries them in its own JavaScript. A worker installs the words at once with `setRefusalWords`. A form that shows a refusal at a field holds its code as the field error and the refusal beside it, and the field words it with `heldRefusalText` at render, so a refusal set before the words loaded shows its sentence once they have.
- Rows that must stay on one line (the workbench's input rows and readouts) take the German words as they are: a long term is shortened in the catalogue or the label takes a smaller size under `:lang(de)`. `tests/web/workbench-no-scroll.spec.ts` runs the workbench in German at 1280 x 650.

## The interface base (`packages/ui`)

The shared base keeps its own texts in Lingui catalogs: `packages/ui/src/locales/en.po` and `de.po`, each text with an explicit id under `ui.` (`ui.frame.menu`). A text in `ui` is `i18n._({ id: 'ui.frame.menu', message: 'Navigation' })`; `pnpm --filter @rangefoundry/ui run messages` adds new texts to both catalogs, and a German one is written into `de.po` by hand. The build fails while a German text is missing, and `tsc` fails on an id the English catalog lacks. The app loads `uiMessages` of `@rangefoundry/ui` beside its own texts.

## The app's Lingui catalogs (`apps/web/src/locales`)

The app's texts with explicit ids live in `apps/web/src/locales/en.po` and `de.po`, extracted from the Start routes (`src/routes`) and the views (`src/components`) by the app's `typecheck` (`lingui check sync`). Both app roots provide them through `I18nProvider` in the language that `src/i18n/language.ts` shows, so one language switch changes these texts and the text keys above together; the German catalog loads beside `de.json` when German is chosen. The messages of `src/lib/core-message-table.ts` and `src/lib/refusal-words.ts` have their own catalogs, `src/locales/table/en.po` and `de.po` (`lingui.config.ts`): English pages never read them, so only the German one loads, with the views' German catalog.

- `pnpm --filter @rangefoundry/web run lingui:de` writes the German of `src/i18n/de.json` into both German catalogs for each id whose English text is a key there (a `{count, plural, one {…} other {…}}` text matches its `one|other` key, a `{x, decimal}` argument its `{x}`, a `msgctxt` its context). It prints how many it wrote, the ids `de.json` has no German for, and the ids whose German in `de.po` differs, which it keeps.
- English loads with the module that writes it, so a page carries only the English it shows: `pnpm --filter @rangefoundry/web run lingui:compile` (run by `dev`, `build`, `test` and `typecheck`) splits the compiled English catalog into `src/locales/en/<module>.json`, and a module with messages adds its own with `loadEnglish(englishMessages)` (`src/i18n/lingui.ts`). A module that also runs in a worker leaves this to the module that shows its messages (`use-bullet-photo.ts`). The compile fails while a module's English is loaded nowhere, while a module imports a catalog without passing it to `loadEnglish`, or imports one that no module's messages write any more (a leftover file of an earlier compile would still resolve locally, not on a fresh checkout).
- The production build drops a descriptor's inline `message` where the module's English catalog holds its id and is loaded wherever the module runs: by the module itself, or by every module that imports it or starts it as a worker (`apps/web/scripts/english-once.ts`). It drops the ui package's too, whose catalog `src/i18n/lingui.ts` loads at start. So a page carries each English text once. Code that needs a message's English at run time reads `linguiOf('en')._(message)`, never `message.message`; development and the tests keep the inline text.
- Each German entry carries a `# en: "<English>"` note with the English text it translates. The `typecheck` fails while a note is missing or names other English than `en.po` holds: check the German, then update it and the note.

## Numbers, dates and country names

These follow the language shown and need no catalogue text. Under German a decimal is written with a comma (`2,5`), a date and a country name come from `Intl`. English is unchanged.

What the app stores and exports never changes: field values, URLs, share links, saved loads, your data files, CSV, JSON, downloads and the table copied as CSV keep the point (`2.5`).

- Write a number on screen with `formatNumber`, `fixedNumber`, `plainNumber` or `localizeNumber` (a canonical text) from `src/i18n/number.ts`. Never `toFixed`, `String(n)` or a number in a template string. A number inside a `t` placeholder is already written with the language's mark; inside a Lingui message write it `{x, decimal}` (a plain `{x}` keeps the point, `{x, number}` groups and rounds to 3 decimals).
- A number inside text that a server build wrote takes `<Decimal text>` or a `numeric` field row; a date `dayText` and a country `countryName`.
- A file or the clipboard writes the canonical form: pass `'en'` to `formatNumber`, or `canonicalNumberText` for text that came from the screen.
- Read typed or pasted text only with `parseNumber(input, { min, max, integer }, language)`. Do not run text the app generated through it.

### What a typed number means

Surrounding spaces and the minus sign U+2212 are tolerated. An empty text is empty. The rest must be an optional sign, digits with `.` or `,`, and an optional exponent (`e5`, `E-3`). A unit, a letter, a space inside the number, an apostrophe, `0x10` and `Infinity` are invalid. A leading (`,5`) or trailing (`1,`) mark is read.

- Both marks present: the last one is the decimal mark and the other must group digits in threes (`1.234,5` in German, `1,234.5` in English). Anything else is invalid.
- One mark, the language's own (the comma in German, the point in English): a decimal mark, always. `2.800` in English and `2,800` in German are 2.8.
- One mark, the other one: a decimal mark (`1,5` in English is 1.5, `2.5` in German is 2,5), with one exception. When exactly three digits follow and the whole part has one to three digits and does not start with 0 (`1,234` in English, `1.234` in German) it may be a thousands group. The reading that lies inside the field's range and whole-number rule is taken when only one does. When both fit, the text is ambiguous: it is refused with a message that asks for `1,234` as a decimal or `1234` as a whole number. When neither fits, the decimal reading stands and the range error follows.
- A mark that repeats groups in threes only when it is not the language's own (`1.234.567` is 1234567 in German and invalid in English; `1,234,567` the other way round).

## Find what is untranslated

```sh
pnpm --filter @rangefoundry/web run i18n missing de   # English messages without a German text
pnpm --filter @rangefoundry/web run i18n messages     # every message in the sources
```

`missing` also lists catalogue keys that no message matches (a text that was reworded in the source) and then exits with 1. `pnpm run lint` runs `i18n check de`, which fails on:

- such a key, an empty text, placeholders other than the key's, or a plural form the language lacks;
- a message without German that `untranslated.de` of `apps/web/scripts/i18n-lint.json` does not list. A new text needs its German text in the same change;
- a listed message that has German now or is gone, and in CI and `pnpm run check:changed` one that the base (the pull request's, locally the merge base with `origin/main`) does not list, so the list only shrinks. It is empty: every message has German;
- a German text equal to its English key that `sameAsEnglish.de` of `i18n-lint.json` does not list, unless it has no letter or quote mark outside its placeholders (`{name}: {reason}`); a listed text that needs no entry or is listed twice fails. A text whose German really is the English (a unit, a brand, a term such as "Ogive") is added to the list in the same change; a listed text that has other German now or is gone fails too;
- a line of the Safety notice (`src/lib/safety.ts`) without a translation or left in English. These are never listed.

## Add a language

1. Add the language to `languages` and `loaders` in `apps/web/src/i18n/language.ts`: its code (a BCP 47 language tag such as `fr`) and its own name (`Français`). `loaders` is typed over `languages`, so the build fails until both are there.
2. Create `apps/web/src/i18n/<code>.json`: the English text as key and its translation as value, or for a plural the key `one|other` (the two English forms, as in the `tn` call) and an object of the plural forms of the language by CLDR category (`one` and `other` in English and German; `Intl.PluralRules('<code>').resolvedOptions().pluralCategories` lists a language's categories). A translation keeps the placeholders of its key.
3. Run `missing <code>` until it lists nothing you want to translate.
4. `pnpm --filter @rangefoundry/web run i18n check <code>` checks the catalogue as for German: every message translated except those `untranslated.<code>` of `apps/web/scripts/i18n-lint.json` lists (never a message-table or Safety notice text), no text equal to English that `sameAsEnglish.<code>` does not list, no key without a message, equal placeholders, only categories of the language. List what `missing <code>` still shows, then add the check to the root `lint` script next to `check de`.

The German catalogue follows the term table `apps/web/src/i18n/german-terms.json`. Only the texts in `safeTexts` of `apps/web/scripts/i18n-lint.json` (the Safety notice and the notes that a result is no safety statement) may use a word that starts with "safe" (safe, safety, safely), and their German says "sicher" as often. A verified or decided term is used as the table gives it. Another language has no table yet: add one with the same shape if the language needs one.

A row has one of three statuses:

- `verified`: one German term and its sources. `forms` lists the forms a string may write instead, for example `["Serie", "Serien"]` for a text about one series.
- `decided`: the sources disagree. `german` holds the chosen candidate, `candidates` keeps all of them with their sources, and `decision` names the rule that chose. Changing the choice means changing `german` and `decision` and the catalogue strings that write the term; `i18n check de` (part of `pnpm run lint`) fails for a string that writes a rejected candidate where the English word occurs, and for one that lacks a verified term. A key where the English word has another sense goes into `otherSense` of `apps/web/scripts/i18n-lint.json`, with the sense.
- `unverified`: no source found. The row keeps its candidate or none and the note starts "Accepted as candidate for 1.0".

The rules for a decided row, applied in this order:

1. Target-shooting group: a candidate that a statute or federation rule book uses wins over one that only a maker text uses.
2. Components and procedures groups: a candidate that a maker manual or a cartridge dimension table uses wins over one that only a rule book uses.
3. The candidate with the most distinct sources (a document and a place count once).
4. On a tie, the shorter term (a button label has to fit).
5. On a tie in length, the candidate listed first.

A rule that leaves one candidate ends the search. Rules 1 and 2 only narrow the field when some, not all, of the candidates qualify. The measurements group starts at rule 3.
