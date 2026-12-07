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

License: code AGPL-3.0-or-later. Data records (`records/`): a source that states its own license in `license` keeps it. Data from a third-party source that states no license carries no project license (`LicenseRef-Published-Facts`): the project claims no rights in third-party facts and grants none, and the source's terms apply. CC BY-SA 4.0 covers only the project's own results and contributions: fitted, derived and computed values, data contributors measured and submitted themselves, and the project's selection, structure and drawings (see `LICENSE`).
