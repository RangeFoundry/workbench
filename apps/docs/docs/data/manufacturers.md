---

title: Manufacturers
description: The manufacturer records that powder, bullet, case capacity and load table records name by id.
---

# Manufacturers

Who names a manufacturer, and how:

- by the id of a manufacturer record: a powder, primer or bullet (`manufacturer`), a case capacity record (`caseManufacturer`) and a load table (`manufacturer`);
- by a `catalogue:<id>` reference: a chronograph session (`device.manufacturer`), and a load for a described bullet, powder or case (`manufacturer`);
- by a `catalogue:<id>` or `user:<id>` reference: a user bullet and a firearm.

A name a user types that no manufacturer has becomes a user manufacturer, a record kept in the browser with the name as its `name`. The same name typed again finds it; a name or alias of a catalogue manufacturer finds the catalogue record first. While the catalogue cannot be read, a name that matches none of the user's own manufacturers gets no reference and no record (the field keeps the text and says so), so a user manufacturer never duplicates a catalogue one; leaving the field asks the catalogue again. The file and copied JSON of a bullet or firearm, and the share link of a bullet, carry the user manufacturer record it names; opening them keeps that record in the browser (an existing record of that id stays). Settings, Manufacturers lists the user manufacturers of the browser and deletes one that no record names.

Schema: `packages/schema/src/manufacturer.ts`. Records: `packages/catalog/records/manufacturers/`.

## Record

`records/manufacturers/<id>.json`, schema `manufacturer`.

| Field          | Meaning                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | Record id, the file name                                                                                                              |
| `name`         | Name as the manufacturer prints it on its products                                                                                    |
| `owner`        | Company that owns the brand                                                                                                           |
| `formerOwners` | Companies that previously owned or made the brand (for example Western Powders for Accurate and Ramshot before Hodgdon acquired them) |
| `licensees`    | Companies licensed to make and publish data for specific product lines of the brand (`powders`, `bullets`, `primers`, `cases`)        |
| `country`      | ISO 3166-1 alpha-2 code of the company behind the name                                                                                |
| `website`      | The manufacturer's site, or the brand's page on its owner's site, https                                                               |
| `aliases`      | Former names and other names the products are sold under                                                                              |
| `provenance`   | Sources of the name, the owner, the licensees, the country, the website and the aliases; optional                                     |

`owner` maps a brand to the company that owns it (for example Accurate, IMR and Ramshot to Hodgdon Powder Company; Lovex to Explosia a.s.; Rottweil to RWS GmbH, which in turn maps to Beretta Holding S.A.), confirmed from the company's own page and cited in `provenance`. `formerOwners` lists a confirmed previous owner whose publications the catalogue still cites (Western Powders for Accurate and Ramshot). `licensees` maps specific product lines of a brand (`powders`, `bullets`, `primers`, `cases`) to a licensed company without attributing unrelated lines (for example Winchester reloading powders licensed to Hodgdon Powder Company). Confidence derivation (`recordConfidenceOptions`, `packages/schema/src/maker-confidence.ts`) accepts `origin: manufacturer` sources published by the brand itself, its `owner` chain, its `formerOwners`, or a product-line licensee matching the record kind as maker data (`high` when published, `medium` when fitted), while an unmapped cross-company source is treated as `third-party` (`medium` when published, `low` when fitted).

`country` is the country of the address the manufacturer's own contact page, imprint or safety data sheet names: for a brand, its owner's (IMR, Ramshot and Accurate: Hodgdon, United States; Winchester reloading powders: licensed to Hodgdon, United States; Rottweil, whose reloading powders RWS GmbH sells: Germany). Every manufacturer field is basic, so neither the schema nor `data:validate` asks for provenance or a source for any of them, the country included (`checkCoverage`, `packages/catalog/src/coverage.ts`); a manufacturer that has sources still cites them in `provenance`, and `checkConfidence` verifies that every non-identity field present on the record derives a confidence class. Western has no website, because its former domain now serves unrelated content.

## Id

The id is the slug of the name without the legal form: "Example Powder Co." becomes `example-powder`. An id never changes. When a manufacturer changes its name, `name` takes the new one and the old one goes to `aliases`, so records and saved files that name the id keep working. Examples in tests and docs use invented names; the catalogue records name the real makers, each citing the maker's own publication; only the records with the `demo-` prefix are invented.

## Validation

`pnpm run data:validate` (`packages/catalog/src/references.ts`, `checkManufacturerReferences`) reports a powder, primer or bullet `manufacturer`, a case capacity `caseManufacturer`, a load table `manufacturer`, a chronograph session's `device.manufacturer` or a load's `bullet.manufacturer`, `powder.manufacturer` or `case.manufacturer` that names no manufacturer record. Names and aliases of manufacturers are unique. Powder, primer and bullet names are unique per manufacturer.

## API

Served under `/v1` (`apps/api/src/routes/components.ts`):

- `GET /manufacturers`: `{ total, items: [{ id, name, owner?, formerOwners?, licensees?, aliases?, website? }] }`, ordered by name; `GET /manufacturers/:id`: the record.
- `GET /powders` and `GET /bullets` filter by `manufacturer=<id>` and order by manufacturer name, product name and id; `q` matches the manufacturer name or one of its aliases followed by the product name.

The web app reads the names once per page and shows a powder or bullet as its manufacturer name followed by its product name.
