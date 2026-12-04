# @rangefoundry/api

The RangeFoundry REST API: the compute operations of `@rangefoundry/use-cases` and the catalogue records, every public route under `/v1`. Its results are simulations, not load data. It is not published to npm: each `api` release is the container image `ghcr.io/rangefoundry/workbench-api`.

```sh
docker run -p 127.0.0.1:3000:3000 ghcr.io/rangefoundry/workbench-api:X.Y.Z
```

Releases and the image: https://rangefoundry.github.io/workbench/docs/release/

Changes: https://github.com/RangeFoundry/workbench/blob/main/apps/api/CHANGELOG.md

License: AGPL-3.0-or-later
