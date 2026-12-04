FROM mcr.microsoft.com/devcontainers/typescript-node:26-bookworm@sha256:37a0de6c51d0154ff7035b7471780b379286637207359e1b852704891452bdbd

# agent-side tools that run in the container: MCP servers for Mantine docs and Playwright
# the e2e headless shell too: keep 1.65.1 equal to @playwright/test in pnpm-lock.yaml (postCreateCommand installs it on a mismatch)
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npm i -g --prefix /usr/local @mantine/mcp-server@9.8.2 @playwright/mcp@0.0.86 \
  && cd /usr/local/lib/node_modules/@playwright/mcp && npx playwright install --with-deps chromium \
  && npx -y playwright@1.65.1 install --only-shell chromium \
  && chown -R node:node /ms-playwright \
  && npm cache clean --force && rm -rf /root/.npm/_npx

# API contract tools of `pnpm run api:check` and `pnpm run api:conformance`; keep the versions equal to the images in ci.yml
RUN arch=$(dpkg --print-architecture) \
  && case $arch in \
    amd64) sum=96365453163118e6503eb71742643d9ee67f91aedbaadd1a1ce9c6213e3b71c7 ;; \
    arm64) sum=8d4b8ddd467440885675db918e229ab8db330111c6428eb864e7eb766a7f4071 ;; \
  esac \
  && curl -fsSL -o /tmp/oasdiff.tar.gz https://github.com/oasdiff/oasdiff/releases/download/v1.41.0/oasdiff_1.41.0_linux_$arch.tar.gz \
  && echo "$sum  /tmp/oasdiff.tar.gz" | sha256sum -c - \
  && tar -xzf /tmp/oasdiff.tar.gz -C /usr/local/bin oasdiff \
  && rm /tmp/oasdiff.tar.gz
COPY --from=ghcr.io/astral-sh/uv:0.12.23@sha256:61d393e44e249f2e4b526b6c7ddcecce245946826e608e11c93ad4f5bba55b21 /uv /uvx /usr/local/bin/
RUN UV_TOOL_BIN_DIR=/usr/local/bin UV_TOOL_DIR=/opt/uv-tools UV_PYTHON_DOWNLOADS=never UV_NO_CACHE=1 \
  uv tool install schemathesis==4.34.4

# pnpm, the version .github/pnpm/package-lock.json pins for CI (keep both equal), in place of the image's own. The
# native binary comes as an optional dependency; without install scripts the bins stay shebang-less placeholders that
# fail `exec` (`devcontainer exec ... pnpm`), so pnpm's own install.js, run once, links the binary over them
RUN npm rm -g pnpm && npm i -g --ignore-scripts --prefix /usr/local pnpm@12.16.1 \
  && node /usr/local/lib/node_modules/pnpm/install.js && npm cache clean --force

# runtime user: the image's own non-root user (rootless podman keep-id maps the host uid to it)
USER node
