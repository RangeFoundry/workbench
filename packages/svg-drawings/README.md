# @rangefoundry/svg-drawings

Figure models of cartridge drawings, bullet outlines, the seating of a bullet in its chamber and target faces: lines, arcs, dimensions and labels that a renderer turns into SVG or canvas. No DOM, React or I/O; lengths in mm, angles in degrees.

With Node 22 or later:

```sh
npm install @rangefoundry/svg-drawings
```

```js
import { lengthText } from '@rangefoundry/svg-drawings'
import { revolutionVolume } from '@rangefoundry/svg-drawings/bullet'

console.log(lengthText(25.4, 'in')) // 1.0000
console.log(revolutionVolume([[0, 0], [4, 0], [4, 10], [0, 10]], 10).toFixed(1)) // 502.7
```

Documentation: https://rangefoundry.github.io/workbench/docs/libraries/drawing/

Changes: https://github.com/RangeFoundry/workbench/blob/main/packages/svg-drawings/CHANGELOG.md

License: AGPL-3.0-or-later
