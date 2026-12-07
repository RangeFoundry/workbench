# @rangefoundry/catalog

The RangeFoundry catalogue records as one JSON bundle and the checks the records pass. The package reads no files.

With Node 22 or later:

```sh
npm install @rangefoundry/catalog
```

```js
import bundle from '@rangefoundry/catalog/bundle.json' with { type: 'json' }
import { twistPlausible } from '@rangefoundry/catalog/plausibility'

console.log(bundle.cartridges.length > 0) // true
console.log(twistPlausible(254)) // true
```

Documentation: https://rangefoundry.github.io/workbench/docs/libraries/catalog/

Changes: https://github.com/RangeFoundry/workbench/blob/main/packages/catalog/CHANGELOG.md

License: code AGPL-3.0-or-later. Data records (`records/`): each source states its license in its `license` field, data from a source without one is CC BY-SA 4.0, except data a maker published (a source with `origin` `manufacturer`), the bullet, powder and manufacturer records of facts a maker or another publisher prints, and case capacity records whose citations link a publisher's `terms`, which carry no project license (see `LICENSE`).
