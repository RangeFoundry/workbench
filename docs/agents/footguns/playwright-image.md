# The pinned Playwright image

Read before changing the e2e job of `.github/workflows/ci.yml`, `apps/e2e/scripts/baseline.sh` or the `@playwright/test` version.

- CI runs the e2e tests, the drawing baseline and its paired contact sheet in `PLAYWRIGHT_IMAGE` (`ci.yml` env), the official image pinned by digest. It holds the browsers and the fonts they render with; the runner installs no browser.
- A `@playwright/test` update (catalog in `pnpm-workspace.yaml`) changes in the same pull request:
  - `playwright` in the same catalog, which the story tests of `packages/ui` run in the same image.
  - `PLAYWRIGHT_IMAGE` in `ci.yml`, tag and digest. The digest of a tag: `curl -sSI -H 'Accept: application/vnd.oci.image.index.v1+json' https://mcr.microsoft.com/v2/playwright/manifests/v<version>-noble | grep -i docker-content-digest`.
  - The version in `.devcontainer/Dockerfile` (the headless shell of the dev container).
- Dependabot does not read the workflow image. The pull step that the e2e job and the `ui` test job share (`.github/actions/playwright-image`) fails when the image's tag, or the Playwright version the pulled image records, is not the locked one.
- Snapshots of the drawing baseline are rendered with the image's fonts: update them only in the image, `sh apps/e2e/scripts/baseline.sh --update-snapshots` (Docker or Podman, against the served export), never with a browser of the host.
- When the local run is slow or unstable, start the Drawing baseline workflow (`.github/workflows/drawing-baseline.yml`) by hand on the pull request branch (its "Use workflow from" branch, `--ref` of the GitHub CLI): it renders the snapshots in the image on an x64 runner and commits the changed ones, signed by GitHub. CI does not run on that commit, as a push with `GITHUB_TOKEN` starts no workflow: push the next commit, or close and reopen the pull request.
