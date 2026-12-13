# Changelog

## [0.3.1](https://github.com/RangeFoundry/workbench/compare/web-v0.3.0...web-v0.3.1) (2026-12-13)


### Features

* **web:** redesign desktop rail, in-flow headers, document scroll, and surface hierarchy ([#327](https://github.com/RangeFoundry/workbench/issues/327)) ([39cd167](https://github.com/RangeFoundry/workbench/commit/39cd16797c4516d923d5253125984dee75b95baa))


### Bug fixes

* **catalog:** close the three holes of the maker gate ([#320](https://github.com/RangeFoundry/workbench/issues/320)) ([8432b7b](https://github.com/RangeFoundry/workbench/commit/8432b7b162063072b9a5f913ccfd7cbddb5e3e62))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.2.1
    * @rangefoundry/catalog bumped to 0.1.4
    * @rangefoundry/svg-drawings bumped to 0.1.4
    * @rangefoundry/use-cases bumped to 0.2.1
  * devDependencies
    * @rangefoundry/catalog-files bumped to 0.1.4

## [0.3.0](https://github.com/RangeFoundry/workbench/compare/web-v0.2.1...web-v0.3.0) (2026-12-13)


### ⚠ BREAKING CHANGES

* one pressure range per step; the sampled band and the API's sampling option go ([#303](https://github.com/RangeFoundry/workbench/issues/303))

### Features

* a confidence class on every value, derived from provenance ([#258](https://github.com/RangeFoundry/workbench/issues/258)) ([5ee4c39](https://github.com/RangeFoundry/workbench/commit/5ee4c39fa87f03b391e1f0251b07aa5829af022c))
* one pressure range per step; the sampled band and the API's sampling option go ([#303](https://github.com/RangeFoundry/workbench/issues/303)) ([eecfe82](https://github.com/RangeFoundry/workbench/commit/eecfe82428878a5f791d456adabd3e2a8849ee1b))
* **pages:** leave next/ to the build of main, with no next/ folder in the root build ([#309](https://github.com/RangeFoundry/workbench/issues/309)) ([0823016](https://github.com/RangeFoundry/workbench/commit/0823016b91e7894d582ff12eda1414f88015258f))
* **target-recognition:** a photo without paper takes its scale from the holes found and the caliber ([#325](https://github.com/RangeFoundry/workbench/issues/325)) ([e3402a3](https://github.com/RangeFoundry/workbench/commit/e3402a359be34acf194111be58d147e8cffb71b3))
* **target-recognition:** the paper scale takes the face record's sheet size before A4 ([#323](https://github.com/RangeFoundry/workbench/issues/323)) ([7493853](https://github.com/RangeFoundry/workbench/commit/7493853ebe295a9d47a4ba08854b73aa3a2b7f41))
* **web:** hide Run while Run automatically is on ([#308](https://github.com/RangeFoundry/workbench/issues/308)) ([9730876](https://github.com/RangeFoundry/workbench/commit/97308766fe161d0f4ecfdf17a5e49fbc99ee1611))
* **web:** the reset between label and value, and inputs that fit the wide screens ([#306](https://github.com/RangeFoundry/workbench/issues/306)) ([1fb15b1](https://github.com/RangeFoundry/workbench/commit/1fb15b1701e55278ab180cea021cc34bc6f9b5b1))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.2.0
    * @rangefoundry/ballistics bumped to 0.2.0
    * @rangefoundry/catalog bumped to 0.1.3
    * @rangefoundry/importers bumped to 0.1.3
    * @rangefoundry/schema bumped to 0.1.3
    * @rangefoundry/svg-drawings bumped to 0.1.3
    * @rangefoundry/use-cases bumped to 0.2.0
  * devDependencies
    * @rangefoundry/catalog-files bumped to 0.1.3

## [0.2.1](https://github.com/RangeFoundry/workbench/compare/web-v0.2.0...web-v0.2.1) (2026-12-12)


### Features

* **web:** improve workbench UX, playback modal, designer layout, and R3 redesign ([#284](https://github.com/RangeFoundry/workbench/issues/284)) ([87470ea](https://github.com/RangeFoundry/workbench/commit/87470eaa896ed64ec415438d4a6e121928daeeb9))
* **web:** multi-file session viewer, training photo submission, and designer axe fix ([#287](https://github.com/RangeFoundry/workbench/issues/287)) ([865dbc8](https://github.com/RangeFoundry/workbench/commit/865dbc87bfd3047aa24e0c07f4fbcc6b54d69125))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.1.2
    * @rangefoundry/catalog bumped to 0.1.2
    * @rangefoundry/importers bumped to 0.1.2
    * @rangefoundry/schema bumped to 0.1.2
    * @rangefoundry/svg-drawings bumped to 0.1.2
    * @rangefoundry/use-cases bumped to 0.1.2
  * devDependencies
    * @rangefoundry/catalog-files bumped to 0.1.2

## [0.2.0](https://github.com/RangeFoundry/workbench/compare/web-v0.1.0...web-v0.2.0) (2026-12-10)


### ⚠ BREAKING CHANGES

* **web:** one range store for Range mode and the ladder steps ([#254](https://github.com/RangeFoundry/workbench/issues/254))

### Features

* **catalog:** BDS Z19 sheet with five faces, two shots per face, and the full-sheet drawing ([#13](https://github.com/RangeFoundry/workbench/issues/13)) ([c734229](https://github.com/RangeFoundry/workbench/commit/c734229529c62d09e0915e646be6289dba022cc7))
* **groups:** show the scored group right after the photo ([#62](https://github.com/RangeFoundry/workbench/issues/62)) ([d3b429c](https://github.com/RangeFoundry/workbench/commit/d3b429c5f3a4359fb54652147c5e52ead1ecf1cd))
* **importers:** read LabRadar classic and LX exports ([#137](https://github.com/RangeFoundry/workbench/issues/137)) ([41aa903](https://github.com/RangeFoundry/workbench/commit/41aa903215c7addef943a8b40563a4708b1a6df6))
* **schema:** count shotshell-only powders apart in the coverage figures ([#198](https://github.com/RangeFoundry/workbench/issues/198)) ([6ff3e1b](https://github.com/RangeFoundry/workbench/commit/6ff3e1b61acf202a0aa6542c42da66d331d6c8c0))
* **shot-groups:** score every face of a multi-face sheet from one photo ([#272](https://github.com/RangeFoundry/workbench/issues/272)) ([57298f0](https://github.com/RangeFoundry/workbench/commit/57298f05e93e99bbdab34c774fbc36f36cd1ea5e))
* **statistics:** add velocity analysis, energy and power factor functions ([#140](https://github.com/RangeFoundry/workbench/issues/140)) ([5906de4](https://github.com/RangeFoundry/workbench/commit/5906de4415552de5e8d15e93c36d4553cc0fdf6d))
* **target-recognition:** count holes outside the rings as misses ([#276](https://github.com/RangeFoundry/workbench/issues/276)) ([8fc2ece](https://github.com/RangeFoundry/workbench/commit/8fc2ece487800e49a3f816d5af8b65e59dc49d49))
* **target-recognition:** detect photo scale from coin, card, cartridge or ruler ([#173](https://github.com/RangeFoundry/workbench/issues/173)) ([97a0f15](https://github.com/RangeFoundry/workbench/commit/97a0f15b3cfe0da6d5ef27c596d24e87a8aca6f1))
* **target-recognition:** print precision, recall per spacing and the applied rate in the holdout gate ([#252](https://github.com/RangeFoundry/workbench/issues/252)) ([fe51e08](https://github.com/RangeFoundry/workbench/commit/fe51e082a97aa5f0b7208638775a5dcad8682703))
* **web:** a user-entered maximum pressure on the cartridge design as the workbench limit ([#255](https://github.com/RangeFoundry/workbench/issues/255)) ([783e96a](https://github.com/RangeFoundry/workbench/commit/783e96a83524469964b09c8cf1ddc631460fcf4f))
* **web:** Add, Move and Delete modes in the target editor's toolbar, with multi-select and Clear all ([#257](https://github.com/RangeFoundry/workbench/issues/257)) ([35dd44e](https://github.com/RangeFoundry/workbench/commit/35dd44ebc07a868e60220d88a80c74ec7973cbb7))
* **web:** data source switch, list marks and filter ([#16](https://github.com/RangeFoundry/workbench/issues/16)) ([cf7e5ed](https://github.com/RangeFoundry/workbench/commit/cf7e5ed9a8ae6ffdf5a498cb5d20064cd83433d1))
* **web:** draw a measured pressure trace over the simulated curve ([#199](https://github.com/RangeFoundry/workbench/issues/199)) ([aaae3f6](https://github.com/RangeFoundry/workbench/commit/aaae3f60aa8366203cb1fc5fa74191208cebcb4b))
* **web:** frame and navigation on the rail, load tabs (redesign pass 2) ([#175](https://github.com/RangeFoundry/workbench/issues/175)) ([f6d0446](https://github.com/RangeFoundry/workbench/commit/f6d04464ef688259f5c6753072fed19437f8d1f6))
* **web:** inspector column with ladder grid, baseline deltas and lot curves (redesign pass 3) ([#187](https://github.com/RangeFoundry/workbench/issues/187)) ([5a1d6eb](https://github.com/RangeFoundry/workbench/commit/5a1d6ebfb66c42a55d36023004f4dda12da0c79e))
* **web:** keep load drafts per tab, range records per ladder step and saves in the browser ([#146](https://github.com/RangeFoundry/workbench/issues/146)) ([072161d](https://github.com/RangeFoundry/workbench/commit/072161d089059fe9e170ca9876e2b55c3072f51e))
* **web:** list the powders within a vivacity window of a powder ([#203](https://github.com/RangeFoundry/workbench/issues/203)) ([fd465ec](https://github.com/RangeFoundry/workbench/commit/fd465eca9d8c185c8727b12cd84a2aa2782c460e))
* **web:** one range store for Range mode and the ladder steps ([#254](https://github.com/RangeFoundry/workbench/issues/254)) ([c465e45](https://github.com/RangeFoundry/workbench/commit/c465e453b2a6066d1e9548e288ab135ac597219b))
* **web:** one scale for spacing, type and controls ([#267](https://github.com/RangeFoundry/workbench/issues/267)) ([982f31e](https://github.com/RangeFoundry/workbench/commit/982f31e4976c504b6ddc7883b38f4d46b38a55b7))
* **web:** phone range mode with one-hand step entry, result footer and three tabs (redesign pass 5) ([#194](https://github.com/RangeFoundry/workbench/issues/194)) ([e12f519](https://github.com/RangeFoundry/workbench/commit/e12f519114c219ce31fb6d7dfe055ee81bc738d4))
* **web:** picks first, a defaults line and one drag model choice (UI pass 4) ([#79](https://github.com/RangeFoundry/workbench/issues/79)) ([f854e46](https://github.com/RangeFoundry/workbench/commit/f854e46204b7fe9aa8330b0e9de37fd79737278c))
* **web:** render the record pages in a host without the address ([#181](https://github.com/RangeFoundry/workbench/issues/181)) ([b8bab0a](https://github.com/RangeFoundry/workbench/commit/b8bab0abab4b7a75ed0eb77e813e88b21f6d9f9b))
* **web:** say why there is no ring score and offer the target chip ([#277](https://github.com/RangeFoundry/workbench/issues/277)) ([1828901](https://github.com/RangeFoundry/workbench/commit/18289018958f3d0cf7c3fd42378688c1dd782022))
* **web:** start the powder and target designers from a catalogue record ([#80](https://github.com/RangeFoundry/workbench/issues/80)) ([2b8fb2d](https://github.com/RangeFoundry/workbench/commit/2b8fb2d1933e1be42e5f0801d572d529b4de668a))
* **web:** step range record, measured ladder columns and A/B compare (redesign pass 4) ([#189](https://github.com/RangeFoundry/workbench/issues/189)) ([c461cf0](https://github.com/RangeFoundry/workbench/commit/c461cf0ebe721da6b1991a58f3290a368d766cf8))
* **web:** tell Safari users to add the app to the Home Screen before saving ([#12](https://github.com/RangeFoundry/workbench/issues/12)) ([6367950](https://github.com/RangeFoundry/workbench/commit/636795042e7d7d6653e6c230ba66746f394505ab))
* **web:** the safety notice says that catalogue data can be wrong ([#219](https://github.com/RangeFoundry/workbench/issues/219)) ([60d76ae](https://github.com/RangeFoundry/workbench/commit/60d76ae56391cf095726b433186ca06f151eb352))
* **web:** UI design passes 6 to 27 ([#134](https://github.com/RangeFoundry/workbench/issues/134)) ([1e9197d](https://github.com/RangeFoundry/workbench/commit/1e9197d62852903875afaf5daad128d6361007cb))
* **web:** work offline through the service worker ([#17](https://github.com/RangeFoundry/workbench/issues/17)) ([3d70085](https://github.com/RangeFoundry/workbench/commit/3d700852f33fa7f0a61f61c7d16df2a6a8df93e9))
* **web:** workbench redesign round 3 ([#202](https://github.com/RangeFoundry/workbench/issues/202)) ([7cc7b7b](https://github.com/RangeFoundry/workbench/commit/7cc7b7b34e89a7d280ad8735f0f66e56a8cfc003))


### Bug fixes

* **ballistics:** the pressure label never reads tighter than the held-out pressure error ([#220](https://github.com/RangeFoundry/workbench/issues/220)) ([612609b](https://github.com/RangeFoundry/workbench/commit/612609b7247ed65e0e0851e9dd16b5470b9d7881))
* **tools:** find pnpm through PATH, not only next to Node ([#15](https://github.com/RangeFoundry/workbench/issues/15)) ([8ca648f](https://github.com/RangeFoundry/workbench/commit/8ca648f9c08ef3902573eb6c6cc13ba334fa6530))
* **web:** a typed barrel length counts as known for the start pressure and is saved with the load ([#229](https://github.com/RangeFoundry/workbench/issues/229)) ([b2da88a](https://github.com/RangeFoundry/workbench/commit/b2da88adb52dd38d8d16fae297575a8fdcb01d42))
* **web:** breakpoint edge at 75em and dark print leftovers ([#10](https://github.com/RangeFoundry/workbench/issues/10)) ([6d3206f](https://github.com/RangeFoundry/workbench/commit/6d3206f24d6f586339b1cb29e24872bffc9298be))
* **web:** bullet designer fits 320 px with text spacing, and the spacing test waits for the designer ([#193](https://github.com/RangeFoundry/workbench/issues/193)) ([fdf1746](https://github.com/RangeFoundry/workbench/commit/fdf17465dfbc3549b28f012dc72e2c50400157fc))
* **web:** default start pressure assumes jacketed and a rifle barrel for a rifle cartridge ([#186](https://github.com/RangeFoundry/workbench/issues/186)) ([cfe2733](https://github.com/RangeFoundry/workbench/commit/cfe273355942e1b8400d262354dfeb9d1a194caf))
* **web:** fit the shot table in the shot groups' right panel ([#154](https://github.com/RangeFoundry/workbench/issues/154)) ([cb11a85](https://github.com/RangeFoundry/workbench/commit/cb11a85f4011ffa2776ca1fc4d0503db2c7b1474))
* **web:** keep a record's title readable beside a long load name ([#225](https://github.com/RangeFoundry/workbench/issues/225)) ([4e3a8e4](https://github.com/RangeFoundry/workbench/commit/4e3a8e42dc1aad60745497f3b77d26c6b04c8591))
* **web:** keep the saved workbench after Copy link and land the docs fixes ([#120](https://github.com/RangeFoundry/workbench/issues/120)) ([b1bd947](https://github.com/RangeFoundry/workbench/commit/b1bd947f6a53945ed4141201832f1fdac8119639))
* **web:** keep the Settings tabs one row on a phone ([#224](https://github.com/RangeFoundry/workbench/issues/224)) ([933884c](https://github.com/RangeFoundry/workbench/commit/933884c2e4cc47a8034159d79114ad5a8fb0bc6d))
* **web:** keep the side pane open on an Escape a control in it takes ([#228](https://github.com/RangeFoundry/workbench/issues/228)) ([c98aa42](https://github.com/RangeFoundry/workbench/commit/c98aa420f4e70ac59d42cb1073eac9d058eabbc8))
* **web:** place powder pressure range below hand tuning ([#177](https://github.com/RangeFoundry/workbench/issues/177)) ([fa65b63](https://github.com/RangeFoundry/workbench/commit/fa65b63e826b1b275602647d018c5f0b9db5900f))
* **web:** replace the model runtime copy instead of copying onto it ([#242](https://github.com/RangeFoundry/workbench/issues/242)) ([f374e93](https://github.com/RangeFoundry/workbench/commit/f374e938aa5adaee5dec768e56b6fbbf6d8b3508))
* **web:** show a failed read of browser records on the powder and case lists ([#70](https://github.com/RangeFoundry/workbench/issues/70)) ([d0a8934](https://github.com/RangeFoundry/workbench/commit/d0a893412ecd9be418fc2623b196a06a53ad0cb8))
* **web:** show the chosen saved load and a new load over the kept draft ([#215](https://github.com/RangeFoundry/workbench/issues/215)) ([3283dc5](https://github.com/RangeFoundry/workbench/commit/3283dc5a57db0902730f51cbffa0952a7c6b8f8e))
* **web:** skip waiting at install over a legacy cache ([#213](https://github.com/RangeFoundry/workbench/issues/213)) ([912cc7f](https://github.com/RangeFoundry/workbench/commit/912cc7ff97135b1cd443047bbfbff45b1b189592))
* **web:** start pressure of an assumed barrel follows the cartridge class, and bullet constructions from the makers ([#188](https://github.com/RangeFoundry/workbench/issues/188)) ([5c13a8d](https://github.com/RangeFoundry/workbench/commit/5c13a8d4ad0174e71cc19f7c08a14b320978e532))
* **web:** write out the keeping slot's column, as Chrome before 117 has no subgrid ([#250](https://github.com/RangeFoundry/workbench/issues/250)) ([515d4fa](https://github.com/RangeFoundry/workbench/commit/515d4faff72e4ce954c8aa5fb1b1e7c960005c80))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.1.1
    * @rangefoundry/ballistics bumped to 0.1.1
    * @rangefoundry/catalog bumped to 0.1.1
    * @rangefoundry/importers bumped to 0.1.1
    * @rangefoundry/schema bumped to 0.1.1
    * @rangefoundry/statistics bumped to 0.1.1
    * @rangefoundry/svg-drawings bumped to 0.1.1
    * @rangefoundry/use-cases bumped to 0.1.1
  * devDependencies
    * @rangefoundry/catalog-files bumped to 0.1.1

## [0.1.0](https://github.com/RangeFoundry/workbench/compare/web-v0.0.7...web-v0.1.0) (2026-12-02)


### Bug fixes

* **web:** keep the base path on pages and links named like it ([#23](https://github.com/RangeFoundry/workbench/issues/23)) ([8435649](https://github.com/RangeFoundry/workbench/commit/84356492b9e0668ca52298b8783034b9e5d87c8b))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/api bumped to 0.1.0
    * @rangefoundry/ballistics bumped to 0.1.0
    * @rangefoundry/catalog bumped to 0.1.0
    * @rangefoundry/svg-drawings bumped to 0.1.0
    * @rangefoundry/importers bumped to 0.1.0
    * @rangefoundry/schema bumped to 0.1.0
    * @rangefoundry/statistics bumped to 0.1.0
    * @rangefoundry/units bumped to 0.1.0
    * @rangefoundry/use-cases bumped to 0.1.0
  * devDependencies
    * @rangefoundry/catalog-files bumped to 0.1.0

## Changelog
