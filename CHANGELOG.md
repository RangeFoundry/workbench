# Changelog

## [0.5.2](https://github.com/RangeFoundry/workbench/compare/v0.5.1...v0.5.2) (2026-12-19)


### Features

* a confidence class on every record, opt-in low-confidence and CSR records ([#462](https://github.com/RangeFoundry/workbench/issues/462)) ([b187981](https://github.com/RangeFoundry/workbench/commit/b1879810715afca0a07df9af97868c257ae6381e))


### Bug fixes

* **training:** close a training photo only when the check says so, validate diameter_px, one run per issue ([#460](https://github.com/RangeFoundry/workbench/issues/460)) ([427295c](https://github.com/RangeFoundry/workbench/commit/427295c60b177c849a61ef2a1426891dfb2574b8))

## [0.5.1](https://github.com/RangeFoundry/workbench/compare/v0.5.0...v0.5.1) (2026-12-18)


### Bug fixes

* **web,cli:** preserve unit overrides, reuse compute worker and format CLI 422 refusals ([#418](https://github.com/RangeFoundry/workbench/issues/418)) ([50c4434](https://github.com/RangeFoundry/workbench/commit/50c4434207725d73d2145689ef018956479b6146))

## [0.5.0](https://github.com/RangeFoundry/workbench/compare/v0.4.3...v0.5.0) (2026-12-18)


### ⚠ BREAKING CHANGES

* **design-tokens:** build the Mantine theme on @rangefoundry/brand 3.0.0 from npm, and attach no design-tokens tarball to releases ([#428](https://github.com/RangeFoundry/workbench/issues/428))

### Features

* **design-tokens:** build the Mantine theme on @rangefoundry/brand 3.0.0 from npm, and attach no design-tokens tarball to releases ([#428](https://github.com/RangeFoundry/workbench/issues/428)) ([fbed94b](https://github.com/RangeFoundry/workbench/commit/fbed94b4f1dc32edbe3a25d158dcedc44d0dd7e5))

## [0.4.3](https://github.com/RangeFoundry/workbench/compare/v0.4.2...v0.4.3) (2026-12-18)


### Features

* **design-tokens:** attach the built package to each release ([#422](https://github.com/RangeFoundry/workbench/issues/422)) ([96f66e5](https://github.com/RangeFoundry/workbench/commit/96f66e50723e2eabfcbb7317bc8aa812f3d723c2))

## [0.4.2](https://github.com/RangeFoundry/workbench/compare/v0.4.1...v0.4.2) (2026-12-17)


### Bug fixes

* **deps:** bump semver in pnpm-lock.yaml ([#417](https://github.com/RangeFoundry/workbench/issues/417)) ([d9aad7a](https://github.com/RangeFoundry/workbench/commit/d9aad7a9c91d32ed2322d5081da6d5401ab5c8cc))

## [0.4.1](https://github.com/RangeFoundry/workbench/compare/v0.4.0...v0.4.1) (2026-12-15)


### Features

* **web:** load ONNX Runtime Web through the bundler and drop mantine-form skill ([#411](https://github.com/RangeFoundry/workbench/issues/411)) ([d0bef45](https://github.com/RangeFoundry/workbench/commit/d0bef4583832ec3cf59233e2be7e65abaf15d8c1))


### Bug fixes

* **web:** plan and write an import in one transaction, so another tab's records are not lost ([#415](https://github.com/RangeFoundry/workbench/issues/415)) ([b031a2b](https://github.com/RangeFoundry/workbench/commit/b031a2b865b4442f761785fa55e2dca8cbb420f2))

## [0.4.0](https://github.com/RangeFoundry/workbench/compare/v0.3.1...v0.4.0) (2026-12-15)


### ⚠ BREAKING CHANGES

* **design-tokens:** adopt RangeFoundry palette version 2 and Albert Sans ([#358](https://github.com/RangeFoundry/workbench/issues/358))
* **web:** split Database, My Locker and Range & Competition, edit brass groups in /cases ([#360](https://github.com/RangeFoundry/workbench/issues/360))

### Features

* **catalog:** one base rule for every powder, with the maker sheet compositions ([#386](https://github.com/RangeFoundry/workbench/issues/386)) ([64ba77b](https://github.com/RangeFoundry/workbench/commit/64ba77bb07a7e5167670a19e0e7e4f64814599cf))
* **catalog:** retire 11,5 FK and write the C.I.P. Table X rule ([#409](https://github.com/RangeFoundry/workbench/issues/409)) ([16141d2](https://github.com/RangeFoundry/workbench/commit/16141d2e065dd6d39e58ab9be12aef3f34c511dc))
* **catalog:** update the ChamberSim Reloaded set to 721b2d55 and carry maker-published powder values ([#371](https://github.com/RangeFoundry/workbench/issues/371)) ([edcf858](https://github.com/RangeFoundry/workbench/commit/edcf85871a92347e8ab138c4d961878e43fc49fd))
* **cli:** add Vihtavuori published energy content and fit --energy published ([#389](https://github.com/RangeFoundry/workbench/issues/389)) ([7e18b4b](https://github.com/RangeFoundry/workbench/commit/7e18b4be658dad2ca84a32611b1a69edb3890e57))
* **cli:** fit --energy published, with Vihtavuori's published heats of explosion ([#391](https://github.com/RangeFoundry/workbench/issues/391)) ([62bdd7e](https://github.com/RangeFoundry/workbench/commit/62bdd7e12d8f58ead3e0d112e2fe613d722ab3bb))
* **cli:** fit printed pressures in the refit, except tables flagged in load-tables.json ([#406](https://github.com/RangeFoundry/workbench/issues/406)) ([7c20bf5](https://github.com/RangeFoundry/workbench/commit/7c20bf57ae39eaa098a4d52b2ade842e44f2c4d1))
* **cli:** score M3 on ChamberSim Reloaded's measured loads ([#384](https://github.com/RangeFoundry/workbench/issues/384)) ([db5784d](https://github.com/RangeFoundry/workbench/commit/db5784d2438ac26f19d0530e78e814381366743c))
* **design-tokens:** adopt RangeFoundry palette version 2 and Albert Sans ([#358](https://github.com/RangeFoundry/workbench/issues/358)) ([5038745](https://github.com/RangeFoundry/workbench/commit/50387451b8259fdf56e00cbd4c3817053594cad0))
* **importers:** read ChamberSim Reloaded bullet files and record exports ([#374](https://github.com/RangeFoundry/workbench/issues/374)) ([ce0e791](https://github.com/RangeFoundry/workbench/commit/ce0e79116f245414da9add751b16461012806c3b))
* **importers:** read MagnetoSpeed, ProChrono, Rangecraft, ShotMarker and Kestrel exports ([#361](https://github.com/RangeFoundry/workbench/issues/361)) ([3a47880](https://github.com/RangeFoundry/workbench/commit/3a478801638502a7cb42ee54c6578dc0c5f40ea5))
* **web:** import the bullets and powders of a ChamberSim Reloaded database ([#396](https://github.com/RangeFoundry/workbench/issues/396)) ([a62262e](https://github.com/RangeFoundry/workbench/commit/a62262e6b22ecc83306b98c995dd18c2ffb6477b))
* **web:** leave a shot string out of powder fits ([#387](https://github.com/RangeFoundry/workbench/issues/387)) ([fc05178](https://github.com/RangeFoundry/workbench/commit/fc051782edbb62c0547904e86cc64014cd7d9eb8))
* **web:** preview a data file import, then merge or replace all ([#394](https://github.com/RangeFoundry/workbench/issues/394)) ([0903b5a](https://github.com/RangeFoundry/workbench/commit/0903b5abff496d146f836c2a07a06dfc93b909d1))


### Bug fixes

* **importers:** read ChamberSim Reloaded load files of format 2 ([#370](https://github.com/RangeFoundry/workbench/issues/370)) ([00a48b6](https://github.com/RangeFoundry/workbench/commit/00a48b6611f5ff74067ea97b78130461166cc23b))


### Performance

* **web:** check byte-header formats first and share one UTF-8 decode ([#412](https://github.com/RangeFoundry/workbench/issues/412)) ([54c7183](https://github.com/RangeFoundry/workbench/commit/54c7183a2dedb864050a05290786d4c64a794eef))


### Documentation

* add a Guides navbar section and take the search RFC off the site ([#363](https://github.com/RangeFoundry/workbench/issues/363)) ([83355eb](https://github.com/RangeFoundry/workbench/commit/83355eb5ad8fba427b9335a9671fce116dc4e73b))
* **research:** compare M3 with ChamberSim Reloaded on measured and maker loads ([#373](https://github.com/RangeFoundry/workbench/issues/373)) ([af30568](https://github.com/RangeFoundry/workbench/commit/af30568ba7b4224a8f88b502cc72cc3aa7cb5489))
* **research:** measure M3's error at low fill for RS14 and Trail Boss ([#388](https://github.com/RangeFoundry/workbench/issues/388)) ([3188262](https://github.com/RangeFoundry/workbench/commit/318826288f3c5e90dc5c839a613f548f89d71c38))


### Refactoring

* **web:** split Database, My Locker and Range & Competition, edit brass groups in /cases ([#360](https://github.com/RangeFoundry/workbench/issues/360)) ([5308df5](https://github.com/RangeFoundry/workbench/commit/5308df5b0052dcf8c62a21fde802e829f23a9465))

## [0.3.1](https://github.com/RangeFoundry/workbench/compare/v0.3.0...v0.3.1) (2026-12-13)


### Features

* **web:** redesign desktop rail, in-flow headers, document scroll, and surface hierarchy ([#327](https://github.com/RangeFoundry/workbench/issues/327)) ([39cd167](https://github.com/RangeFoundry/workbench/commit/39cd16797c4516d923d5253125984dee75b95baa))


### Bug fixes

* **catalog:** close the three holes of the maker gate ([#320](https://github.com/RangeFoundry/workbench/issues/320)) ([8432b7b](https://github.com/RangeFoundry/workbench/commit/8432b7b162063072b9a5f913ccfd7cbddb5e3e62))
