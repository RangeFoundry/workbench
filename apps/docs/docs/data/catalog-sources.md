---

title: Where catalog records come from
description: Whose facts a catalog record holds, how each citation names its publisher and terms, which values the project works out itself, what a data set from another project carries, and how records are removed on request.
---

# Where catalog records come from

Every catalog record names the sources of its values in `provenance.sources` ([record model](record-model.md)), and its page lists them in the Sources panel. What a source stands for depends on who publishes it and on the kind of its values.

## Own records

Records whose sources are the project's own (the [construction wording map](bullet-construction.md), the thermochemistry solver), values a citation marks as `fitted`, `derived` or `computed`, data contributors measured and submitted themselves, and the project's selection, structure and drawings fall under CC BY-SA 4.0 (`packages/catalog/LICENSE`). A source that states its own SPDX `license` keeps that license for the data taken from it.

## Maker and published records

A record citing a maker, standards body, shooting federation or other third-party publisher (a handbook, a magazine, a measured density table, a shop's list) holds facts as the publisher prints them. Each citation names:

- the publisher;
- the URL, or for a document without one, its title and edition;
- the retrieval date, where known;
- the publisher's terms, as a link or note in `terms` where stated.

When a source names a publisher under no open SPDX `license` and either states `terms` or is a `published` third-party source (`manufacturer`, `standard`, `third-party` or `public`), the record page says the record holds facts as that publisher publishes them, that the publisher has not reviewed the record, and that its terms apply; the Terms column links or shows `terms` where present. Data from any third-party source (a manufacturer, standards body, shooting federation, handbook, magazine, website or other third-party publisher) that states no `license` is not CC BY-SA 4.0 and carries no project license (`LicenseRef-Published-Facts`): the project claims no rights in third-party facts and grants none, and the source's terms apply, whether or not a citation links or states them in `terms`. Values a citation marks `derived`, `computed` or `fitted`, data contributors measured and submitted themselves, and the project's selection, structure and drawings fall under CC BY-SA 4.0 (`packages/catalog/LICENSE`). The records of a [data set](#data-sets) carry the license and attribution of the set's source instead.

The catalog check (`makerRows` of `@rangefoundry/catalog`) refuses a maker source without a field list, and one without a terms link unless it is a community list of the bullet `length` only. A maker source may supply only the fields of `makerSourceFields` (`@rangefoundry/schema`); a fitted powder source whose field list names only `interior` or fields below it may supply those.

## Values the project works out

A citation's `kind`, or the record's provenance kind where the citation states none, says how its values came about: `published`, `measured`, `derived`, `computed` or `fitted`. Values of kind `derived`, `computed` or `fitted` are the project's own work from the cited source, not figures the publisher printed. The record page then shows a Kind column and says so above the sources.

- A `fitted` citation covers the whole interior model (`interior`), but only the values `interior.fitted` lists are fitted; the other interior values are fixed inputs.
- A fitted powder model is a simulation input, not load data.
- The citation of a fitted model names the table it was fitted to by title, edition and retrieval date. The table's rows, the notes behind a citation and the text of a source are not published with the record.

## Open-license publications

A record whose source is under CC BY 4.0 holds values extracted from the cited publication, not the publication itself. The citation names the publication, and this page is the notice of that change that [CC BY 4.0 section 3(a)(1)(B)](https://creativecommons.org/licenses/by/4.0/legalcode.en) asks for.

## Data sets

A data set holds records from another project, converted to this catalog's record kinds and kept apart from its own records in `packages/catalog/sets/<id>/`. The switch `packages/catalog/sets/sets.json` lists the sets that ship (`shipped`) and the sets removed on request (`removed`); a set's folder and its entry change together.

The records of a data set are that project's data under its license. The catalog license does not cover them, and no record, page or file presents them as the project's own. The manifest `set.json` and the set's source record carry:

- the attribution: credit to the source project, its license, the changes made in the conversion and a contact line for removal requests;
- the SPDX `license` of the source data, the same in the manifest and the source record;
- the URL of the source data at the converted commit, the same in both;
- `removalContact`, the URL the contact line names.

`pnpm run data:validate` checks every shipped set with the data set rule (`dataSetRule` of `@rangefoundry/catalog`) in place of the maker check: it refuses a set without one of these, a set source that the maker check lists as a non-maker source, and a set record that cites any source other than the set's. A record under `records/` that cites the same source still goes through the maker check. No two shipped sets share an id prefix or a record id, and no set takes the id prefix of a removed set.

A set record may have the same name as a built-in record: it stays a separate entry, and its source mark tells the two apart. The name check compares a set's names within the set only. The plausibility findings of a set's bullets and powders are warnings, not errors, as the set keeps its source's published values.

In the web app the ChamberSim Reloaded set is on until the user switches it off in Settings, Data sources; the choice is kept per browser. Each bullet and powder shows its source mark (RF, Mine or the set's short name) wherever it is listed or picked. A set record's page credits the set with its license and lists the set's plausibility warnings for it. A ChamberSim Reloaded bullet that a user of that project checked against a real bullet notes so on its published source, and its mark reads "checked".

## Removal on request

A maker or publisher can ask for its records to be removed through the [repository's issues](https://github.com/RangeFoundry/workbench/issues). The removal leaves the repository when its pull request merges, and the site, the API and the published packages at their next release.

A request can also name records of a data set, or the whole set. A whole set leaves in one pull request that deletes its folder and moves its entry in `sets.json` from `shipped` to `removed`; no other set takes its id prefix again.
