# Changelog

## [0.2.0](https://github.com/RangeFoundry/workbench/compare/ballistics-v0.1.1...ballistics-v0.2.0) (2026-12-13)


### ⚠ BREAKING CHANGES

* one pressure range per step; the sampled band and the API's sampling option go ([#303](https://github.com/RangeFoundry/workbench/issues/303))

### Features

* **cli:** a harness that scores interior model variants on held-out rows, and a noise floor ([#274](https://github.com/RangeFoundry/workbench/issues/274)) ([bf51a88](https://github.com/RangeFoundry/workbench/commit/bf51a883b0d5dc0bf271d93f97a322580a3dcfe8))
* one pressure range per step; the sampled band and the API's sampling option go ([#303](https://github.com/RangeFoundry/workbench/issues/303)) ([eecfe82](https://github.com/RangeFoundry/workbench/commit/eecfe82428878a5f791d456adabd3e2a8849ee1b))


### Bug fixes

* **ballistics:** scale the chamber area with the bore area in a prediction ([#310](https://github.com/RangeFoundry/workbench/issues/310)) ([3a0cca5](https://github.com/RangeFoundry/workbench/commit/3a0cca5edb05093cb348130012a3daa1784a2562))

## [0.1.1](https://github.com/RangeFoundry/workbench/compare/ballistics-v0.1.0...ballistics-v0.1.1) (2026-12-10)


### Features

* **ballistics:** pass the Huber threshold through the pooled powder fit ([#76](https://github.com/RangeFoundry/workbench/issues/76)) ([7546538](https://github.com/RangeFoundry/workbench/commit/7546538e54e2ab274f6ca34c32c8f99b75f9ae02))
* **statistics:** add velocity analysis, energy and power factor functions ([#140](https://github.com/RangeFoundry/workbench/issues/140)) ([5906de4](https://github.com/RangeFoundry/workbench/commit/5906de4415552de5e8d15e93c36d4553cc0fdf6d))
* **use-cases:** solve a charge for two targets and name the limiting one ([#204](https://github.com/RangeFoundry/workbench/issues/204)) ([9033f7d](https://github.com/RangeFoundry/workbench/commit/9033f7dadb9cbc83e984b198e078388fe75e7efc))
* **web:** draw a measured pressure trace over the simulated curve ([#199](https://github.com/RangeFoundry/workbench/issues/199)) ([aaae3f6](https://github.com/RangeFoundry/workbench/commit/aaae3f60aa8366203cb1fc5fa74191208cebcb4b))


### Bug fixes

* **ballistics:** apply the start-pressure rules in recordLoad ([#205](https://github.com/RangeFoundry/workbench/issues/205)) ([caa5e00](https://github.com/RangeFoundry/workbench/commit/caa5e00bafac29b6f90377f7f0bfe1b30a2847d5))
* **ballistics:** the pressure label never reads tighter than the held-out pressure error ([#220](https://github.com/RangeFoundry/workbench/issues/220)) ([612609b](https://github.com/RangeFoundry/workbench/commit/612609b7247ed65e0e0851e9dd16b5470b9d7881))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/statistics bumped to 0.1.1

## 0.1.0 (2026-12-02)


### Documentation

* describe installing and releasing the published packages ([#44](https://github.com/RangeFoundry/workbench/issues/44)) ([eb570c4](https://github.com/RangeFoundry/workbench/commit/eb570c452e9dc8da11a253b656b58cc7500a6d61))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @rangefoundry/statistics bumped to 0.1.0
    * @rangefoundry/units bumped to 0.1.0
