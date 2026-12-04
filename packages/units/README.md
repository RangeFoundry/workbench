# @rangefoundry/units

Quantity kinds, the stored unit of each, conversion to and from SI, and the parser that reads numbers typed with either decimal mark. No formatting and no runtime dependencies.

With Node 26 or later:

```sh
npm install @rangefoundry/units
```

```js
import { fromSi, parseNumber, toSi } from '@rangefoundry/units'

toSi('length', 7.82) // 0.00782 (m)
fromSi('pressure', 3.8e8) // 3800 (bar)
parseNumber('1,5', '.') // { kind: 'number', value: 1.5, text: '1.5' }
```

Changes: https://github.com/RangeFoundry/workbench/blob/main/packages/units/CHANGELOG.md

License: AGPL-3.0-or-later
