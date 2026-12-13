# Changelog

## [0.3.1](https://github.com/RangeFoundry/workbench/compare/docs-v0.3.0...docs-v0.3.1) (2026-12-13)


### Bug fixes

* **catalog:** close the three holes of the maker gate ([#320](https://github.com/RangeFoundry/workbench/issues/320)) ([8432b7b](https://github.com/RangeFoundry/workbench/commit/8432b7b162063072b9a5f913ccfd7cbddb5e3e62))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.2.1
  * devDependencies
    * @rangefoundry/cli bumped to 0.1.4
    * @rangefoundry/catalog bumped to 0.1.4
    * @rangefoundry/svg-drawings bumped to 0.1.4
    * @rangefoundry/web bumped to 0.3.1

## [0.3.0](https://github.com/RangeFoundry/workbench/compare/docs-v0.2.1...docs-v0.3.0) (2026-12-13)


### ⚠ BREAKING CHANGES

* one pressure range per step; the sampled band and the API's sampling option go ([#303](https://github.com/RangeFoundry/workbench/issues/303))

### Features

* a confidence class on every value, derived from provenance ([#258](https://github.com/RangeFoundry/workbench/issues/258)) ([5ee4c39](https://github.com/RangeFoundry/workbench/commit/5ee4c39fa87f03b391e1f0251b07aa5829af022c))
* **cli:** a harness that scores interior model variants on held-out rows, and a noise floor ([#274](https://github.com/RangeFoundry/workbench/issues/274)) ([bf51a88](https://github.com/RangeFoundry/workbench/commit/bf51a883b0d5dc0bf271d93f97a322580a3dcfe8))
* **cli:** the variant harness probes each row at 1.02 times its charge and adds a pressure clause ([#319](https://github.com/RangeFoundry/workbench/issues/319)) ([4044c7c](https://github.com/RangeFoundry/workbench/commit/4044c7ccc3618fcc91121328c905191a54bb80c0))
* **cli:** verify and compare tables show the fit's exponent and factors ([#311](https://github.com/RangeFoundry/workbench/issues/311)) ([15ce11a](https://github.com/RangeFoundry/workbench/commit/15ce11a67df5dd251202b44572c79b83ec444360))
* one pressure range per step; the sampled band and the API's sampling option go ([#303](https://github.com/RangeFoundry/workbench/issues/303)) ([eecfe82](https://github.com/RangeFoundry/workbench/commit/eecfe82428878a5f791d456adabd3e2a8849ee1b))
* **pages:** leave next/ to the build of main, with no next/ folder in the root build ([#309](https://github.com/RangeFoundry/workbench/issues/309)) ([0823016](https://github.com/RangeFoundry/workbench/commit/0823016b91e7894d582ff12eda1414f88015258f))
* **target-recognition:** a photo without paper takes its scale from the holes found and the caliber ([#325](https://github.com/RangeFoundry/workbench/issues/325)) ([e3402a3](https://github.com/RangeFoundry/workbench/commit/e3402a359be34acf194111be58d147e8cffb71b3))
* **target-recognition:** the holdout gate prints whether each detector meets the hole bar ([#321](https://github.com/RangeFoundry/workbench/issues/321)) ([74bb2c1](https://github.com/RangeFoundry/workbench/commit/74bb2c12b9f0890d8a2be6d3af19817894bcb64a))
* **target-recognition:** the paper scale takes the face record's sheet size before A4 ([#323](https://github.com/RangeFoundry/workbench/issues/323)) ([7493853](https://github.com/RangeFoundry/workbench/commit/7493853ebe295a9d47a4ba08854b73aa3a2b7f41))


### Bug fixes

* **ballistics:** scale the chamber area with the bore area in a prediction ([#310](https://github.com/RangeFoundry/workbench/issues/310)) ([3a0cca5](https://github.com/RangeFoundry/workbench/commit/3a0cca5edb05093cb348130012a3daa1784a2562))


### Performance

* **cli:** fit powders on worker threads and cut the CLI test time ([#312](https://github.com/RangeFoundry/workbench/issues/312)) ([4d2de36](https://github.com/RangeFoundry/workbench/commit/4d2de3628c34585228f7b49f40201d30394fecde))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.2.0
  * devDependencies
    * @rangefoundry/ballistics bumped to 0.2.0
    * @rangefoundry/cli bumped to 0.1.3
    * @rangefoundry/catalog bumped to 0.1.3
    * @rangefoundry/svg-drawings bumped to 0.1.3
    * @rangefoundry/importers bumped to 0.1.3
    * @rangefoundry/schema bumped to 0.1.3
    * @rangefoundry/web bumped to 0.3.0

## [0.2.1](https://github.com/RangeFoundry/workbench/compare/docs-v0.2.0...docs-v0.2.1) (2026-12-12)


### Features

* **target-recognition:** leave out non-hole marks outside the rings ([#280](https://github.com/RangeFoundry/workbench/issues/280)) ([c088a5b](https://github.com/RangeFoundry/workbench/commit/c088a5be59cb0dc46300f37da1a6ba2aff8cdae3))
* **target-recognition:** print the ring score share and the false shots outside the rings in the gate ([#281](https://github.com/RangeFoundry/workbench/issues/281)) ([c736483](https://github.com/RangeFoundry/workbench/commit/c736483cf689b5e452229c9452ea5e73b934df6b))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.1.2
  * devDependencies
    * @rangefoundry/cli bumped to 0.1.2
    * @rangefoundry/catalog bumped to 0.1.2
    * @rangefoundry/svg-drawings bumped to 0.1.2
    * @rangefoundry/importers bumped to 0.1.2
    * @rangefoundry/schema bumped to 0.1.2
    * @rangefoundry/web bumped to 0.2.1

## [0.2.0](https://github.com/RangeFoundry/workbench/compare/docs-v0.1.0...docs-v0.2.0) (2026-12-10)


### ⚠ BREAKING CHANGES

* **web:** one range store for Range mode and the ladder steps ([#254](https://github.com/RangeFoundry/workbench/issues/254))

### Features

* **ballistics:** ballistic coefficients by velocity band ([#172](https://github.com/RangeFoundry/workbench/issues/172)) ([20da2b7](https://github.com/RangeFoundry/workbench/commit/20da2b718d5cc555e7b59c0b8be60c4ae194c26d))
* **catalog:** BDS Z19 sheet with five faces, two shots per face, and the full-sheet drawing ([#13](https://github.com/RangeFoundry/workbench/issues/13)) ([c734229](https://github.com/RangeFoundry/workbench/commit/c734229529c62d09e0915e646be6289dba022cc7))
* **catalog:** flag published loads that do not fit their own table ([#200](https://github.com/RangeFoundry/workbench/issues/200)) ([aedd2d2](https://github.com/RangeFoundry/workbench/commit/aedd2d2cf20400cbb84b127299f69be44becbce1))
* **catalog:** ship the ChamberSim Reloaded data set, off by default ([#96](https://github.com/RangeFoundry/workbench/issues/96)) ([8714fb2](https://github.com/RangeFoundry/workbench/commit/8714fb2190fe8f49b47d25124e8b82f27ca9a5a4))
* **cli:** measure family priors for powders without a fit ([#226](https://github.com/RangeFoundry/workbench/issues/226)) ([5b9a4b0](https://github.com/RangeFoundry/workbench/commit/5b9a4b02e2d4a242627bda4ae0827445d7999e95))
* **cli:** measure three free-run bore resistances on held-out rows ([#273](https://github.com/RangeFoundry/workbench/issues/273)) ([4534771](https://github.com/RangeFoundry/workbench/commit/4534771ffd87064592a441810d622db0e66ee58e))
* **cli:** refit the shared constants and powders on the training split ([#268](https://github.com/RangeFoundry/workbench/issues/268)) ([95e29fc](https://github.com/RangeFoundry/workbench/commit/95e29fc5655f91788ca0787a21ef657485ad46d8))
* **cli:** report the within-table charge elasticity in verify ([#69](https://github.com/RangeFoundry/workbench/issues/69)) ([2ae60c4](https://github.com/RangeFoundry/workbench/commit/2ae60c4f83012ce38d5b62468d36facb18d7e998))
* **cli:** report validation results per source class and record baseline ([#176](https://github.com/RangeFoundry/workbench/issues/176)) ([5b9aa5b](https://github.com/RangeFoundry/workbench/commit/5b9aa5bf39db597c71281b67b58c2d8ef00d32f1))
* **cli:** score a per-cartridge burn factor on a powder split ([#256](https://github.com/RangeFoundry/workbench/issues/256)) ([090a557](https://github.com/RangeFoundry/workbench/commit/090a557f014428e601338b1083ea9f5b78e90c69))
* **groups:** show the scored group right after the photo ([#62](https://github.com/RangeFoundry/workbench/issues/62)) ([d3b429c](https://github.com/RangeFoundry/workbench/commit/d3b429c5f3a4359fb54652147c5e52ead1ecf1cd))
* **schema:** count shotshell-only powders apart in the coverage figures ([#198](https://github.com/RangeFoundry/workbench/issues/198)) ([6ff3e1b](https://github.com/RangeFoundry/workbench/commit/6ff3e1b61acf202a0aa6542c42da66d331d6c8c0))
* **shot-groups:** score every face of a multi-face sheet from one photo ([#272](https://github.com/RangeFoundry/workbench/issues/272)) ([57298f0](https://github.com/RangeFoundry/workbench/commit/57298f05e93e99bbdab34c774fbc36f36cd1ea5e))
* **statistics:** add velocity analysis, energy and power factor functions ([#140](https://github.com/RangeFoundry/workbench/issues/140)) ([5906de4](https://github.com/RangeFoundry/workbench/commit/5906de4415552de5e8d15e93c36d4553cc0fdf6d))
* **target-recognition:** count holes outside the rings as misses ([#276](https://github.com/RangeFoundry/workbench/issues/276)) ([8fc2ece](https://github.com/RangeFoundry/workbench/commit/8fc2ece487800e49a3f816d5af8b65e59dc49d49))
* **target-recognition:** detect photo scale from coin, card, cartridge or ruler ([#173](https://github.com/RangeFoundry/workbench/issues/173)) ([97a0f15](https://github.com/RangeFoundry/workbench/commit/97a0f15b3cfe0da6d5ef27c596d24e87a8aca6f1))
* **target-recognition:** print precision, recall per spacing and the applied rate in the holdout gate ([#252](https://github.com/RangeFoundry/workbench/issues/252)) ([fe51e08](https://github.com/RangeFoundry/workbench/commit/fe51e082a97aa5f0b7208638775a5dcad8682703))
* **use-cases:** solve a charge for two targets and name the limiting one ([#204](https://github.com/RangeFoundry/workbench/issues/204)) ([9033f7d](https://github.com/RangeFoundry/workbench/commit/9033f7dadb9cbc83e984b198e078388fe75e7efc))
* **validation:** add leave-one-source-out, blocked extrapolation splits and PIT check ([#171](https://github.com/RangeFoundry/workbench/issues/171)) ([15dc166](https://github.com/RangeFoundry/workbench/commit/15dc166cd80cc006479c5b6faba70363833f2b20))
* **web:** Add, Move and Delete modes in the target editor's toolbar, with multi-select and Clear all ([#257](https://github.com/RangeFoundry/workbench/issues/257)) ([35dd44e](https://github.com/RangeFoundry/workbench/commit/35dd44ebc07a868e60220d88a80c74ec7973cbb7))
* **web:** keep load drafts per tab, range records per ladder step and saves in the browser ([#146](https://github.com/RangeFoundry/workbench/issues/146)) ([072161d](https://github.com/RangeFoundry/workbench/commit/072161d089059fe9e170ca9876e2b55c3072f51e))
* **web:** one range store for Range mode and the ladder steps ([#254](https://github.com/RangeFoundry/workbench/issues/254)) ([c465e45](https://github.com/RangeFoundry/workbench/commit/c465e453b2a6066d1e9548e288ab135ac597219b))
* **web:** one scale for spacing, type and controls ([#267](https://github.com/RangeFoundry/workbench/issues/267)) ([982f31e](https://github.com/RangeFoundry/workbench/commit/982f31e4976c504b6ddc7883b38f4d46b38a55b7))
* **web:** UI design passes 6 to 27 ([#134](https://github.com/RangeFoundry/workbench/issues/134)) ([1e9197d](https://github.com/RangeFoundry/workbench/commit/1e9197d62852903875afaf5daad128d6361007cb))
* **web:** work offline through the service worker ([#17](https://github.com/RangeFoundry/workbench/issues/17)) ([3d70085](https://github.com/RangeFoundry/workbench/commit/3d700852f33fa7f0a61f61c7d16df2a6a8df93e9))


### Bug fixes

* **ballistics:** apply the start-pressure rules in recordLoad ([#205](https://github.com/RangeFoundry/workbench/issues/205)) ([caa5e00](https://github.com/RangeFoundry/workbench/commit/caa5e00bafac29b6f90377f7f0bfe1b30a2847d5))
* **ballistics:** the pressure label never reads tighter than the held-out pressure error ([#220](https://github.com/RangeFoundry/workbench/issues/220)) ([612609b](https://github.com/RangeFoundry/workbench/commit/612609b7247ed65e0e0851e9dd16b5470b9d7881))
* **web:** a typed barrel length counts as known for the start pressure and is saved with the load ([#229](https://github.com/RangeFoundry/workbench/issues/229)) ([b2da88a](https://github.com/RangeFoundry/workbench/commit/b2da88adb52dd38d8d16fae297575a8fdcb01d42))
* **web:** breakpoint edge at 75em and dark print leftovers ([#10](https://github.com/RangeFoundry/workbench/issues/10)) ([6d3206f](https://github.com/RangeFoundry/workbench/commit/6d3206f24d6f586339b1cb29e24872bffc9298be))
* **web:** default start pressure assumes jacketed and a rifle barrel for a rifle cartridge ([#186](https://github.com/RangeFoundry/workbench/issues/186)) ([cfe2733](https://github.com/RangeFoundry/workbench/commit/cfe273355942e1b8400d262354dfeb9d1a194caf))
* **web:** keep the saved workbench after Copy link and land the docs fixes ([#120](https://github.com/RangeFoundry/workbench/issues/120)) ([b1bd947](https://github.com/RangeFoundry/workbench/commit/b1bd947f6a53945ed4141201832f1fdac8119639))
* **web:** start pressure of an assumed barrel follows the cartridge class, and bullet constructions from the makers ([#188](https://github.com/RangeFoundry/workbench/issues/188)) ([5c13a8d](https://github.com/RangeFoundry/workbench/commit/5c13a8d4ad0174e71cc19f7c08a14b320978e532))


### Documentation

* **browsers:** range-syntax check and Chromium-only print note ([#8](https://github.com/RangeFoundry/workbench/issues/8)) ([0e263ec](https://github.com/RangeFoundry/workbench/commit/0e263eca6f879463f4399695f3e27bb6d0eabd69))
* **research:** measure the overlap of the catalog and the ChamberSim Reloaded set ([#214](https://github.com/RangeFoundry/workbench/issues/214)) ([85b1aeb](https://github.com/RangeFoundry/workbench/commit/85b1aebd8dff8caf642bac1d437cb47a0409489c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.1.1
  * devDependencies
    * @rangefoundry/ballistics bumped to 0.1.1
    * @rangefoundry/cli bumped to 0.1.1
    * @rangefoundry/catalog bumped to 0.1.1
    * @rangefoundry/svg-drawings bumped to 0.1.1
    * @rangefoundry/importers bumped to 0.1.1
    * @rangefoundry/schema bumped to 0.1.1
    * @rangefoundry/web bumped to 0.2.0

## [0.1.0](https://github.com/RangeFoundry/workbench/compare/docs-v0.0.7...docs-v0.1.0) (2026-12-02)


### Documentation

* describe installing and releasing the published packages ([#44](https://github.com/RangeFoundry/workbench/issues/44)) ([eb570c4](https://github.com/RangeFoundry/workbench/commit/eb570c452e9dc8da11a253b656b58cc7500a6d61))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.1.0
  * devDependencies
    * @rangefoundry/ballistics bumped to 0.1.0
    * @rangefoundry/cli bumped to 0.1.0
    * @rangefoundry/catalog bumped to 0.1.0
    * @rangefoundry/svg-drawings bumped to 0.1.0
    * @rangefoundry/importers bumped to 0.1.0
    * @rangefoundry/schema bumped to 0.1.0
    * @rangefoundry/web bumped to 0.1.0

## Changelog
