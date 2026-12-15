---

title: Load file import
description: How the web app reads load files of other programs (GRT .grtload, ChamberSim Reloaded .csrload) into a load, the cartridge, bullet and powder it names and its measurement series, ChamberSim Reloaded bullet files and record exports into bullets, powders and cartridges, and its database into bullets and powders, with the field mapping.
---

# Load file import

The web app reads a load file of another program into user records: the load, and the cartridge, bullet and powder it names. The file is read in the browser and never uploaded. Imported values are your inputs as the other program held them; results of this app stay simulations.

Code: `packages/importers/src/grtload.ts` (reader and mapping), `packages/importers/src/csrload.ts` (the ChamberSim Reloaded format and its measurements), `packages/importers/src/csr-records.ts` (ChamberSim Reloaded bullet files, record exports and database tables), `apps/web/src/lib/csr-database.ts` (the database read), `apps/web/src/lib/load-file-formats.ts` (the format entries), `apps/web/src/lib/grt-load-file.ts` (schema check).

## How to import

1. File menu, Import. Choose one file, several files or all files of a folder. A file is told by its content, so a file with another name is read too: pick it with the picker's all-files choice.
2. Each file gets a card: "Load file, read by GRT load file", what it holds (for example "1 load, 1 cartridge, 1 bullet, 1 powder"), the fields it did not read and the plan against the records of the browser (new, already here, changed). A file that cannot be read is refused on its card with the reason; the other files are not affected.
3. Import writes the new records of every card. Each record carries `imported { source, file, day }`: the source is the format name, the file name and the day of the import. Records with the same content as a browser record are not written again, so importing a file a second time adds nothing.

File menu, Open on the workbench opens the load of one file and keeps the cartridge, bullet, powder and bullet maker it names, and the sessions of the file whose strings name the load, in the browser, unless a record with their id is there already.

## GRT load files (`.grtload`)

An XML file whose root element is `GordonsReloadingTool`, after an optional XML declaration, comments and processing instructions. The load is in the element `InnerBallistikInput`: a title, the sections `caliber`, `gun`, `projectile` and `propellant` of `input` fields (each with a name, a value and a unit), and an appendix. Text values are percent-encoded.

Reading rules:

- A field is read from the unit it declares, converted to the stored unit. A unit not in the table below, a value that is no number, or one too large for a number in the stored unit gives a warning and the field is not read.
- A field with an empty value holds nothing and is skipped.
- Every other field with a value, every section not listed and every appendix part other than a note is listed on the card as not read.
- A text that is not valid percent encoding is read as written, with a warning.
- A file that marks a shotshell load gives a warning: the reader is not checked on shotshell files, so check every value.
- Ids are built from the content of each record. The same file read again gives the same records, and files that share a cartridge, bullet or powder give one record of it.

Units read: length mm, cm, m; area mm2, cm2; mass g, kg, mg; pressure bar, Pa, kPa, MPa; density kg/m3, g/cm3; temperature Cel; no unit for a ratio.

### Mapping

| Field of the file                      | Record and field                                    | Conversion               |
| -------------------------------------- | --------------------------------------------------- | ------------------------ |
| `title`                                | load name                                           | percent escapes resolved |
| `caliber.CaliberName`                  | cartridge name                                      | percent escapes resolved |
| `caliber.oal`                          | load `seating` by overall length                    | length to mm             |
| `caliber.caselen`                      | cartridge value `L3`, cartridge side                | length to mm             |
| `caliber.Dz`                           | cartridge value `Z` (groove diameter), chamber side | length to mm             |
| `caliber.Aeff`                         | cartridge value `Q` (bore area), chamber side       | area to mm2              |
| `caliber.pMaxZul`                      | cartridge value `Pmax`                              | pressure to bar          |
| `caliber.ps`                           | load `analysis.overrides.startPressure`             | pressure to bar          |
| `caliber.sebert`                       | load `analysis.overrides.sebert`                    | none                     |
| `caliber.shotshell`                    | a warning when `true`                               |                          |
| `gun.twistlen`                         | load `analysis.overrides.twist`                     | length to mm             |
| `gun.mgun`                             | load `analysis.overrides.firearmMass`               | mass to g                |
| `projectile.ProjectileName`            | bullet name                                         | percent escapes resolved |
| `projectile.mname`                     | user manufacturer of the bullet                     | percent escapes resolved |
| `projectile.pname`                     | bullet `name`                                       | percent escapes resolved |
| `projectile.Dbul`                      | bullet `diameter`                                   | length to mm             |
| `projectile.mp`                        | bullet `mass`                                       | mass to g                |
| `projectile.glen`                      | bullet `length`                                     | length to mm             |
| `projectile.g1bc`, `projectile.g7bc`   | bullet `ballisticCoefficients` G1, G7 (0: none)     | none                     |
| `propellant.mname`, `propellant.pname` | powder name, maker and product joined               | percent escapes resolved |
| `propellant.lotid`                     | load `powderLot`                                    | percent escapes resolved |
| `propellant.mc`                        | load `charge`                                       | mass to g                |
| `propellant.pcd`                       | powder `bulkDensity`                                | density to g/cm3         |
| `propellant.pc`                        | load `analysis.overrides.density` (solid density)   | density to g/cm3         |
| `propellant.k`                         | load `analysis.overrides.gamma`                     | none                     |
| `propellant.pt`                        | load `analysis.overrides.propellantTemperature`     | Cel to degC              |
| appendix `note`                        | load `note`                                         | percent escapes resolved |

Not read, listed on the card when they hold a value:

- The case volume, barrel length and bullet seating depth: the workbench takes the volume behind the seated bullet and the bullet travel, which would have to be derived from them, and import changes no value.
- The burn-law coefficients, the explosive heat and the covolume of the propellant: they belong to another program's model, and this app's powder parameters are fitted for its own model ([M3 interior model](../models/interior-m3.md)). The covolume is declared in different units by different program versions.
- Bullet lot, base shape, friction and start pressure of the projectile section, the ladder settings, the gun name, the embedded cartridge drawing (`caliberfile`), the program's view settings (`config`), and the appendix measurements and pictures.

## ChamberSim Reloaded load files (`.csrload`)

An XML file whose root element is `ChamberSimReloaded`, with the attributes `format` and `version`. The reader is written for formats `1` and `2` (format 2, the current one, adds the reference start pressure `psref` to the `caliber` section, listed as not read); a file of another format, or without one, is read with the same mapping and a warning to check every value. The load is in the element `load`, laid out as the load input of a GRT load file: the title, the sections `caliber`, `gun`, `projectile` and `propellant` and the appendix are read by the GRT rules and mapping above.

Read in addition: each measurement series (appendix `Measurement`) becomes a session record of the load.

| Part of the file            | Record and field                                                         | Conversion                  |
| --------------------------- | ------------------------------------------------------------------------ | --------------------------- |
| `Measurement`               | one session, named like the load, device kind other, provenance measured |                             |
| `charge`                    | one string of the session, naming the load                               |                             |
| `charge` `name`             | string `label`                                                           | percent escapes resolved    |
| `charge` `note`             | string `note`                                                            | percent escapes resolved    |
| `charge` `value`            | string `variation` of kind charge                                        | kg to g                     |
| `shot` `velocity`           | a shot of the string                                                     | m/s, as written             |
| `shot` `ignored`            | shot `excluded` when `true`                                              |                             |
| `Measurement` `ignored`     | every shot of the session `excluded` when `true`                         |                             |
| `Measurement` `temperature` | session `conditions.airTemperature`                                      | degrees Celsius, as written |
| `Measurement` `humidity`    | session `conditions.relativeHumidity`, from 0 to 100                     | percent, as written         |

Rules of the measurements:

- The charge value and the shot velocities carry no unit attribute. The files read hold the charge in kg next to the load's charge in g, and velocities in m/s.
- A shot without a velocity above 0 is not read, with a warning. A charge without such a shot is not read, with a warning, and a series without a charge left gives no session.
- A charge without a mass above 0 gives a string without a variation, with a warning.
- A string keeps its first 5000 shots and a session its first 500 strings, the bounds of the session record. A warning names the shots or charges left out.
- A shot or series marked `ignored` stays in the session with its shots excluded, so the statistics leave them out as the other program does.
- The air pressure of a series (`airpressure`, bar) is listed as not read: the file does not say whether it is the station pressure or one reduced to sea level, and a session takes the station pressure. A temperature below absolute zero or a humidity outside 0 to 100 is listed as not read.
- A shot pressure of 0 means not measured. A pressure above 0 has no field in the session record and is listed as not read, as are a shot name, the source of a charge and the display settings of the series and its charges (`index`, `showinreport`, `title`, `expanded`, `expandedstats`, `menu`, `menuvalue`, `menuunit`).
- The session ids come from the content, like the other records, so importing the file again adds no session. A version of this reader that reads more of a file, as the ignored marks and the weather, gives the sessions of such a file new ids: delete the earlier import before importing it again. A series that repeats an earlier series of the file with the same content also takes its count among those repeats into the id, so each repeat stays a session of its own.

Not read, listed on the card when they hold a value, in addition to the GRT list: the primer, the additional start pressure and its reference (`primer`, `psadd`, `psref`) of the `caliber` section, and the section `physical`, the values of the program's own powder model. They are not this app's powder parameters and are never converted.

Shotshell parts: the reader is not checked on them; a section it does not know is listed as not read.

## ChamberSim Reloaded bullet files and record exports (`.csrbullets`, `.json`)

A JSON file, told by its content: a bullet file has `format` `ChamberSimReloaded bullets`; a record export of the program's database is one record, or an array of records, of its projectiles, propellants or calibers table. A record's table is told by its columns: `cipname` a caliber, `Ba` or `Qex` a propellant, `gdia` or `gmass` a projectile. The reader is written for bullet file version `1`; another version is read with a warning. Numbers are in the units of the database columns, an empty text or a 0 holds nothing.

| Column                               | Record and field                                                          | Conversion     |
| ------------------------------------ | ------------------------------------------------------------------------- | -------------- |
| bullet file `manufacturer`           | user manufacturer of each bullet without its own `mname`                  |                |
| projectile `pname`, `lotid`          | bullet name, the lot in brackets                                          |                |
| projectile `mname`                   | user manufacturer of the bullet                                           |                |
| projectile `caliber`                 | bullet `caliber`                                                          | as written     |
| projectile `gdia`, `glen`            | bullet `diameter`, `length`                                               | mm             |
| projectile `gmass`                   | bullet `mass`                                                             | grain to g     |
| projectile `gtailtype` 2             | bullet `base` boat tail, `gtaildiaB` and `gtailh` its diameter and length | mm             |
| projectile `gtailtype` 1             | "hollow base" in the bullet `note`                                        |                |
| projectile `gmaterial` `lead`        | bullet `construction` with a lead core                                    |                |
| projectile `g1bc`, `g7bc`            | bullet `ballisticCoefficients` G1, G7                                     | none           |
| projectile, propellant `descr`       | bullet or powder `note`                                                   |                |
| propellant `mname`, `pname`, `lotid` | powder name, maker and product joined, the lot in brackets                |                |
| propellant `pcd`                     | powder `bulkDensity`                                                      | kg/m3 to g/cm3 |
| caliber `cipname`                    | cartridge name                                                            |                |
| caliber `L3`                         | cartridge value `L3`, cartridge side                                      | mm             |
| caliber `c_Z`, `c_Q`                 | cartridge values `Z` and `Q`, chamber side                                | mm, mm2        |
| caliber `Pmax`                       | cartridge value `Pmax`                                                    | bar            |

Rules:

- A projectile without a name or without a diameter, length and mass above 0, a propellant without a name, a caliber without `cipname` and a record of no known table are not read, each with a warning that names its place in the file. The other records are read.
- `gtaildiaB` and `gtailh` are read for a boat tail only. For another base, a `gtailtype` other than 0, 1 and 2, a `gmaterial` other than `lead`, and a bullet file `manufacturer` that is no text, the value is listed as not read.
- Every other column with a value is listed as not read, among them the propellant's burn values (`Ba`, `Qex`, `k`, `a0`, `a1`, `z1`, `z2`, `pc`, `pt`, `tcc`, `tch`) for the reason given for load files above, the bullet's start pressure and friction, the other C.I.P. dimensions of a caliber and its case capacity, and the bullet file's `source` and `date`.
- Ids come from the content, so importing a file again adds nothing.

## ChamberSim Reloaded database (`ChamberSimReloaded.db`)

The program keeps your own cartridges, bullets and powders in one SQLite file, `ChamberSimReloaded.db`, in its application data folder. File, Import of that file shows the preview of a data file import (see [Export all and the whole-data import](record-model.md#export-all-and-the-whole-data-import)): merge or replace all. File, Open shows it too when the file holds more than one record of the page and what it carries; a file of one bullet opens that bullet on the bullet page.

- The file is told by the SQLite header. [sql.js](https://github.com/sql-js/sql-js) reads it in the browser; it and its WebAssembly load only when such a file is read, and the offline layer keeps them after the first read.
- The rows of the `projectile` and `propellant` tables that the program has not deleted (`geloescht` 0) are read as the record export above: the same mapping, rules and ids. Only tables are read, never a view.
- Cartridges are not imported: the `caliber` table is left out, as are the powder photos of the `image` table (a powder record has no photo) and the unused `gun` table. The report names each with its row count.
- Loads and their measurements are not in the database: the program saves each load as a `.csrload` file. Import a folder of them with the database to fill the workbench.
