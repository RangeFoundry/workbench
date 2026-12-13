# Changelog

## [0.1.4](https://github.com/RangeFoundry/workbench/compare/cli-v0.1.3...cli-v0.1.4) (2026-12-13)


### Bug fixes

* **catalog:** close the three holes of the maker gate ([#320](https://github.com/RangeFoundry/workbench/issues/320)) ([8432b7b](https://github.com/RangeFoundry/workbench/commit/8432b7b162063072b9a5f913ccfd7cbddb5e3e62))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/catalog bumped to 0.1.4
    * @rangefoundry/catalog-files bumped to 0.1.4
    * @rangefoundry/svg-drawings bumped to 0.1.4
    * @rangefoundry/use-cases bumped to 0.2.1
  * devDependencies
    * @rangefoundry/api bumped to 0.2.1

## [0.1.3](https://github.com/RangeFoundry/workbench/compare/cli-v0.1.2...cli-v0.1.3) (2026-12-13)


### Features

* a confidence class on every value, derived from provenance ([#258](https://github.com/RangeFoundry/workbench/issues/258)) ([5ee4c39](https://github.com/RangeFoundry/workbench/commit/5ee4c39fa87f03b391e1f0251b07aa5829af022c))
* **cli:** a harness that scores interior model variants on held-out rows, and a noise floor ([#274](https://github.com/RangeFoundry/workbench/issues/274)) ([bf51a88](https://github.com/RangeFoundry/workbench/commit/bf51a883b0d5dc0bf271d93f97a322580a3dcfe8))
* **cli:** the variant harness probes each row at 1.02 times its charge and adds a pressure clause ([#319](https://github.com/RangeFoundry/workbench/issues/319)) ([4044c7c](https://github.com/RangeFoundry/workbench/commit/4044c7ccc3618fcc91121328c905191a54bb80c0))
* **cli:** verify and compare tables show the fit's exponent and factors ([#311](https://github.com/RangeFoundry/workbench/issues/311)) ([15ce11a](https://github.com/RangeFoundry/workbench/commit/15ce11a67df5dd251202b44572c79b83ec444360))


### Performance

* **cli:** fit powders on worker threads and cut the CLI test time ([#312](https://github.com/RangeFoundry/workbench/issues/312)) ([4d2de36](https://github.com/RangeFoundry/workbench/commit/4d2de3628c34585228f7b49f40201d30394fecde))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/ballistics bumped to 0.2.0
    * @rangefoundry/catalog bumped to 0.1.3
    * @rangefoundry/catalog-files bumped to 0.1.3
    * @rangefoundry/svg-drawings bumped to 0.1.3
    * @rangefoundry/schema bumped to 0.1.3
    * @rangefoundry/use-cases bumped to 0.2.0
  * devDependencies
    * @rangefoundry/api bumped to 0.2.0

## [0.1.2](https://github.com/RangeFoundry/workbench/compare/cli-v0.1.1...cli-v0.1.2) (2026-12-12)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/catalog bumped to 0.1.2
    * @rangefoundry/catalog-files bumped to 0.1.2
    * @rangefoundry/svg-drawings bumped to 0.1.2
    * @rangefoundry/schema bumped to 0.1.2
    * @rangefoundry/use-cases bumped to 0.1.2
  * devDependencies
    * @rangefoundry/api bumped to 0.1.2

## [0.1.1](https://github.com/RangeFoundry/workbench/compare/cli-v0.1.0...cli-v0.1.1) (2026-12-10)


### Features

* **cli:** measure family priors for powders without a fit ([#226](https://github.com/RangeFoundry/workbench/issues/226)) ([5b9a4b0](https://github.com/RangeFoundry/workbench/commit/5b9a4b02e2d4a242627bda4ae0827445d7999e95))
* **cli:** measure three free-run bore resistances on held-out rows ([#273](https://github.com/RangeFoundry/workbench/issues/273)) ([4534771](https://github.com/RangeFoundry/workbench/commit/4534771ffd87064592a441810d622db0e66ee58e))
* **cli:** refit the shared constants and powders on the training split ([#268](https://github.com/RangeFoundry/workbench/issues/268)) ([95e29fc](https://github.com/RangeFoundry/workbench/commit/95e29fc5655f91788ca0787a21ef657485ad46d8))
* **cli:** report the within-table charge elasticity in verify ([#69](https://github.com/RangeFoundry/workbench/issues/69)) ([2ae60c4](https://github.com/RangeFoundry/workbench/commit/2ae60c4f83012ce38d5b62468d36facb18d7e998))
* **cli:** report validation results per source class and record baseline ([#176](https://github.com/RangeFoundry/workbench/issues/176)) ([5b9aa5b](https://github.com/RangeFoundry/workbench/commit/5b9aa5bf39db597c71281b67b58c2d8ef00d32f1))
* **cli:** score a per-cartridge burn factor on a powder split ([#256](https://github.com/RangeFoundry/workbench/issues/256)) ([090a557](https://github.com/RangeFoundry/workbench/commit/090a557f014428e601338b1083ea9f5b78e90c69))
* **use-cases:** solve a charge for two targets and name the limiting one ([#204](https://github.com/RangeFoundry/workbench/issues/204)) ([9033f7d](https://github.com/RangeFoundry/workbench/commit/9033f7dadb9cbc83e984b198e078388fe75e7efc))
* **validation:** add leave-one-source-out, blocked extrapolation splits and PIT check ([#171](https://github.com/RangeFoundry/workbench/issues/171)) ([15dc166](https://github.com/RangeFoundry/workbench/commit/15dc166cd80cc006479c5b6faba70363833f2b20))


### Bug fixes

* **ballistics:** apply the start-pressure rules in recordLoad ([#205](https://github.com/RangeFoundry/workbench/issues/205)) ([caa5e00](https://github.com/RangeFoundry/workbench/commit/caa5e00bafac29b6f90377f7f0bfe1b30a2847d5))
* **ballistics:** the pressure label never reads tighter than the held-out pressure error ([#220](https://github.com/RangeFoundry/workbench/issues/220)) ([612609b](https://github.com/RangeFoundry/workbench/commit/612609b7247ed65e0e0851e9dd16b5470b9d7881))
* list verify groups once, require p90 from 20 photos, count real photos exactly ([#73](https://github.com/RangeFoundry/workbench/issues/73)) ([61749f3](https://github.com/RangeFoundry/workbench/commit/61749f32859ff3b9ec877d2b53d3ef8c3a608cd2))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/ballistics bumped to 0.1.1
    * @rangefoundry/catalog bumped to 0.1.1
    * @rangefoundry/catalog-files bumped to 0.1.1
    * @rangefoundry/svg-drawings bumped to 0.1.1
    * @rangefoundry/schema bumped to 0.1.1
    * @rangefoundry/statistics bumped to 0.1.1
    * @rangefoundry/use-cases bumped to 0.1.1
  * devDependencies
    * @rangefoundry/api bumped to 0.1.1

## [0.1.0](https://github.com/RangeFoundry/workbench/compare/cli-v0.0.3...cli-v0.1.0) (2026-12-02)


### Documentation

* describe installing and releasing the published packages ([#44](https://github.com/RangeFoundry/workbench/issues/44)) ([eb570c4](https://github.com/RangeFoundry/workbench/commit/eb570c452e9dc8da11a253b656b58cc7500a6d61))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/ballistics bumped to 0.1.0
    * @rangefoundry/catalog bumped to 0.1.0
    * @rangefoundry/catalog-files bumped to 0.1.0
    * @rangefoundry/svg-drawings bumped to 0.1.0
    * @rangefoundry/schema bumped to 0.1.0
    * @rangefoundry/statistics bumped to 0.1.0
    * @rangefoundry/units bumped to 0.1.0
    * @rangefoundry/use-cases bumped to 0.1.0
  * devDependencies
    * @rangefoundry/api bumped to 0.1.0

## Changelog
