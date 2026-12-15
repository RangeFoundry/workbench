---

title: Catalogue storage
description: Why the read-only catalogue needs no server database, the single search matcher and sort order the API and the browser share, and the fallback if the decision's triggers fire.
---

# Catalogue storage

The catalogue (the records of `packages/catalog`) is read only, rebuilt from git on every build and small: about 3.6 thousand records in the public data. Code: the search matcher and sort order in `packages/schema` (`src/search.ts`, `src/order.ts`) and the in-process catalogue module in `packages/use-cases` (`src/catalog/`), which the API's routes and compute lookups read, with its file reader and build step in `apps/api` (`src/catalogue/`). Paths are relative to the repository root.

## Decision

No server database for the catalogue. A typed index and a record file are built at build time and opened in process through one `Catalogue` interface (`@rangefoundry/catalog`), used by the API server, the Pages build, the browser, the CLI and the tests. User data stays in the browser ([Record model](record-model.md)).

Speed does not decide it (every option answers in under 3 ms at this size). These do:

1. **Parity.** One implementation of list, filter, search, ranking and order runs in Node and in the browser: the API through the catalogue, the browser through `openCatalogue` over `catalogue/index.json`, the web lists through `matchesQuery` (`apps/web/src/lib/lists.ts`). A `q` of spaces only is no query. The bullet list's own word-start rule (`bulletMatches`) stays until the record pickers use the ranker.
2. **What a database did not fix.** PostgreSQL's JIT cost at default settings. The two sort orders between the API and the data files and the word-order dependent search it had are fixed by the shared `sortKey` and matcher below.
3. **Less to run.** No SQL layer, database service, `DATABASE_URL` or database packages in code, containers or CI.

Measured on the public bundle, one machine, medians:

|                        | PostgreSQL 18                            | PGlite              | In-process index                  |
| ---------------------- | ---------------------------------------- | ------------------- | --------------------------------- |
| Ready from nothing     | 1.35 s container start, then 0.7 s seed  | 0.7 to 3.1 s        | 2 to 3 ms from the prebuilt files |
| Memory beyond Node     | 89 MB idle container                     | 560 MB or more      | +6 MB                             |
| 200-row cartridge page | 520 ms with JIT on, 32 ms with `jit=off` | 58 ms               | 0.003 ms                          |
| In the browser         | no                                       | yes, +3.7 MB brotli | yes, plain JavaScript             |

Ranked search over a generated 20,000 bullet index in plain JavaScript takes 1 to 2.5 ms per query. A scan with a trigram or full text index is needed only above a few thousand rows in a SQL engine; the in-process index needs none.

## Published loads

The load tables of the makers are `records/loads/<cartridge id>/<maker>.json`, one file per cartridge and table ([Published loads](published-loads.md)). `readRecords` returns them as `publishedLoads` next to the bundle. They are not part of `bundle.json` or `catalogue/index.json`, which a table of about 70,000 rows would grow by an order of magnitude.

## The module

`packages/use-cases/src/catalog/`, read by the routes, the compute record lookups, the server and the static build:

- `derive.ts`: one index row per record, `{ item, sortKey, search }`. `item` is the list item the route answers (the cartridge's sheet minima and case head, a bullet's first G1 and G7 coefficient, a target's caliber classes), `sortKey` and `search` come from the schema package's `sortKey` and `searchKey`. Also the revision: a synchronous 53-bit hash of the record's JSON text, the same in Node and the browser, for change detection only.
- `build.ts`: `buildCatalogue(records)` returns the typed index (`CatalogueIndex`, every list in its default order) and the record file (every record by id, one map per kind). Both start with the header `format` and `derive`, see below. Pure, so the build, the tests and a browser can all run it. The files hold the records as they are: `kind`, `origin` and `revision` are added when a record is read.
- `open.ts`: `openCatalogue({ index, records })` returns the `Catalogue` interface, which `@rangefoundry/catalog` defines (`src/catalogue.ts`) and this entry passes on: `cartridges`, `powders`, `primers`, `bullets` and `cases` (with `q`, `table`, `manufacturer`, `cartridge`, `limit`, `offset`), `manufacturers`, `targetFaces`, `federations`, `disciplines`, `targetMappings`, `caliberClasses`, `capacities` and `get(kind, id)`. The record file may be a function, read on the first `get`. A file whose header does not match is refused.
- `list.ts`: the one filter, rank and page step. A query ranks by `score` and keeps the default order between equal ranks.
- `browser.ts`: the entry `@rangefoundry/use-cases/catalog`. It imports ballistics and schema only, no Node API (`packages/use-cases/test/catalog-imports.test.ts`).

In `apps/api/src/catalogue/`, `node.ts` reads and writes the two files (`index.json`, `records.json`) and `write.ts` is the build step (`pnpm run build` writes them into `dist/catalogue/`). The server opens them at start (`loadCatalogue`, no database, no wait) and answers a record as stored, without the added `kind`, `origin` and `revision`; the API image gets the files from the same build.

Checks in `apps/api/test/`: `catalogue.test.ts` (derive, build, open, files) and `catalogue-budget.test.ts`; `app.test.ts` and `competition-order.test.ts` hold the answers of the routes. The contract of the interface is `packages/catalog/test/contract.ts`: the same lists and records over one fixture bundle, run on every way the catalogue is opened (`catalogue-contract.test.ts` of the API in memory and from the written files, of the CLI, and of the web app's static site, lists only).

The budgets, tested as the best of fifteen runs after a warm-up (other test files share the CPU): the index of the public bundle from its records in under 50 ms, from the prebuilt index text in under 9 ms, a ranked page of 50 cartridges in under 5 ms. Measured on the public bundle (577 cartridges, 1,686 bullets, 248 powders, one machine): about 19 ms from the records, 3 ms from the prebuilt index (1.40 MB, the record file is 8.2 MB and read on the first `get`).

`data:validate` prints the powders by coverage (`powderCoverage` in `tools/src/catalog/powder-coverage.ts`). The built-in records hold 246 powders:

- 221 with an interior model.
- 22 without one.
- 3 shotshell-only (`scope` shotgun only), 2 of them with an interior model. The workbench's pickers list them as unavailable, and the powder comparison (Compare powders on the Powder card) marks them "Not a metallic-cartridge powder".

The ChamberSim Reloaded set adds 279 powders:

- 239 without an interior model.
- 40 shotshell-only.

The budget measurement above ran on an earlier bundle of 248 powders.

## Ids and the format guard

A record's id is its file name, and a reference names a current id: `data:validate` (`src/references.ts`, `src/federations.ts`) fails on a reference to an id that no record has. Nothing maps an old id to a new one. The id routes answer an unknown or removed id with a 404, and the static site with its not-found page. A retired cartridge is not removed: it leaves the index, so lists and search, while its id route and its data file still answer it ([Where catalog records come from](catalog-sources.md#retired-cartridges)).

The index and the record file begin with two numbers. `format` is the layout of the files (`catalogueFormat`), `derive` the version of what `derive.ts` computes (`deriveVersion`: list items, sort and search keys, revisions). `openCatalogue` checks the index when it opens and the record file when it first reads it, and refuses a file with another number or none: `catalogue index derive version 0 is not 1: rebuild it`. Raise `derive` with any change to what `derive.ts` writes, so files built by older code are never read as current. A build writes both files together, so only a stale file in `dist/catalogue/` can trigger it.

## The static site's data files

`writeStaticApi` (`apps/api/src/static.ts`) writes `api/catalogue/index.json`, the index as `buildCatalogue` returns it (the record file stays out: 8.2 MB, read only on `get`), and one file per record, `api/<kind>/<id>.json`, the body of `GET /<kind>/<id>`; the data file and the API route build the cartridge body with `cartridgeAnswer`. The browser fetches the index once, opens it with `openCatalogue` and answers every list, with its filters, `q`, paging and order, through the catalogue (`apps/web/src/lib/static-api.ts`). A record is one file fetch. The discipline and target lists, whose rows read record fields the index lacks, are the only per-kind list files: the web build (`apps/web/scripts/prerender-list.mts`) writes `api/catalogue/lists/disciplines.json` and `api/catalogue/lists/targets.json`, each with those fields and the index lists the rows join, one fetch per list page. There is no `search.json` and no per-cartridge bullet lists: the `cartridge` filter of the bullets runs `bulletWindow` over the index.

In the public data the index is 1.40 MB (152 kB gzipped), 0.86 MB of it the bullet and powder rows (about 450 bytes per bullet, 390 per powder). `catalogue-budget.test.ts` caps it at 1.5 MB and 160 KB gzipped. The service worker precaches it with the app shell and answers it from its precache (`apps/web/src/sw.ts`), so a list opens offline after the first visit and the index always belongs to its build.

The Pages site of the public data is 137 MB (the docs site 56 MB, cartridge pages 27 MB, disciplines 18 MB, the data files 10 MB) against the 1 GB limit of the site (`apps/docs/docs/ci-tools.md`).

`apps/web/test/static-api.test.ts` compares the browser's answers with the API's for every list, paging, filters, ranked queries in both word orders, the default order and the refusals of the query schemas.

## Triggers for the fallback

The interface stays, only the module that opens the catalogue changes: user entities on the server (accounts, shared records), more than about 200,000 rows or an index over about 200 MB, or ad-hoc relational queries over specification values. SQLite (read-only file, `node:sqlite`) comes first, PostgreSQL second. Both read the same `search` and `sort_key` columns, computed in JavaScript by the functions below, so SQL and the matcher cannot disagree.

## One sort order

Each row has one `sortKey` string, compared by UTF-16 code unit (`compareKeys` in `packages/schema/src/order.ts`). It is the folded names joined by U+001F, every run of digits padded to 8 digits, so "9 mm" sorts before "10 mm" without locale data. The key is identical in Node, the browser and SQL (`collate "C"`).

The API default order, the browser lists and the web tables (`sortRows` in `apps/web/src/lib/lists.ts`) all sort text by `sortKey`. Locale collation (`Intl.Collator`, a database locale) is not used: it differs between machines and browsers.

## One matcher and ranker

`packages/schema/src/search.ts`:

- `fold(s)`: Unicode NFD, combining marks removed, lower case, a decimal comma between digits written as a point.
- `searchKey(texts, name?)`: the folded texts, the same text with spaces and hyphens removed, and the folded name (default: the first text), joined by U+0001. Built once per row.
- `score(key, query)`: the query is split into words. Each word must occur in the key, as written, without spaces and hyphens, or (for a word that starts with a point and a digit) without the point. A word scores 2 where the best occurrence starts a word of the key and 1 inside one. A word that is a number (digits, an optional decimal part, an optional leading point) must match a whole number of the key: no digit before or after it and not a part of a longer decimal. `7.8` finds neither `17.82` nor `7.82`, `168` neither `1682` nor `168.5`, `82` not `17.82`. A number is therefore found only once typed in full (`16` does not list `168`), the same in the list routes, the field, the dialog and the palette. The whole query equal to the name (ignoring a point that ends a word) adds 4. `undefined` means no match, an empty query ranks 0. The order of a ranked list is score descending, then `sortKey`, then id.

So `win 308` and `308 win` give the same rows with the same scores, and `.308`, `308`, `7,62x51`, `7.62 x 51`, `30 06` and `30-06` find the records that print them in another form. `packages/schema/test/search.test.ts` lists the cases and checks that every permutation of a query's words has the same rank.

## Fallback schema (PostgreSQL 18, also PGlite)

Run on PGlite with the public bundle (load, indexes and `analyze` in one transaction, 299 ms). One table per kind with typed index columns plus the record as `jsonb`, not relational specification values (by id 0.12 ms against 0.13 ms, 4.1 MB against 1.9 MB). Derived columns are written by the seed, never generated columns.

```sql
create extension if not exists pg_trgm;

create domain record_id as text collate "C"
  check (value ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(value) <= 100);

create table manufacturer (
  id        record_id primary key,
  name      text not null,
  sort_key  text collate "C" not null,
  search    text not null,
  record    jsonb not null,
  check (jsonb_typeof(record) = 'object' and record ->> 'id' = id and record ->> 'kind' = 'manufacturer')
);

create table bullet (
  id               record_id primary key,
  manufacturer_id  record_id not null references manufacturer (id),
  name             text not null,
  sort_key         text collate "C" not null,
  diameter         double precision not null check (diameter > 0),
  mass             double precision not null check (mass > 0),
  search           text not null,
  record           jsonb not null,
  check (jsonb_typeof(record) = 'object' and record ->> 'id' = id and record ->> 'kind' = 'bullet'
         and record ->> 'manufacturer' = 'catalogue:' || manufacturer_id)
);

create index bullet_order on bullet (sort_key, id);
create index bullet_manufacturer on bullet (manufacturer_id, sort_key, id);
create index bullet_size on bullet (diameter, mass);
create index bullet_search on bullet using gin (search gin_trgm_ops);
```

The other kinds follow the same pattern. Seeding is one transaction: one `insert ... select from jsonb_populate_recordset` per table, then the indexes, then `analyze`; the build takes a transaction-level advisory lock first so two seeds cannot race. Sorted or compared text columns are `collate "C"`; case and accent folding lives in `search` and `sort_key`.

Sources: [PostgreSQL JIT decision](https://www.postgresql.org/docs/18/jit-decision.html), [pg_trgm](https://www.postgresql.org/docs/18/pgtrgm.html), [collation](https://www.postgresql.org/docs/18/collation.html), [`node:sqlite`](https://nodejs.org/api/sqlite.html).
