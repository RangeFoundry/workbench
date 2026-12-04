import { defineConfig, devices } from '@playwright/test'
import { safetyAck } from './tests/web/nav.ts'

// a trailing slash, so the specs' `./path` stays below the base path
const webUrl = (process.env.WEB_URL ?? 'http://localhost:3003').replace(/\/?$/, '/')
/** The Pages site (`pnpm run pages:serve`), with its base path and a trailing slash. Unset: no project `pages`. */
const pagesUrl = process.env.PAGES_URL?.replace(/\/?$/, '/')
/** Set: projects `firefox` and `webkit` run the smoke spec against `WEB_URL`. */
const allEngines = Boolean(process.env.ALL_ENGINES)
const browserAt = (url: string, device = devices['Desktop Chrome']) => ({
  ...device,
  baseURL: url,
  // the offline layer's worker would answer requests from its caches
  serviceWorkers: 'block' as const,
  // the Safety dialog accepted, as after a first visit (safety-dialog.tsx); safety.spec.ts starts without
  storageState: {
    cookies: [],
    origins: [
      {
        origin: new URL(url).origin,
        localStorage: [{ name: 'safety-ack', value: safetyAck }],
      },
    ],
  },
})

export default defineConfig({
  testDir: './tests',
  // every test has its own browser context: the tests of one file run on several workers
  fullyParallel: true,
  // a `test.only` or `describe.only` left in a spec fails the CI run instead of skipping the rest
  forbidOnly: !!process.env.CI,
  // on GitHub Actions the default `dot` plus annotations, so a failed test shows on the pull request without the job log
  ...(process.env.GITHUB_ACTIONS && { reporter: [['dot'], ['github']] }),
  // the default without {-projectName}: a renamed project still finds the committed snapshots
  snapshotPathTemplate:
    '{testDir}/{testFileDir}/{testFileName}-snapshots/{arg}{-snapshotSuffix}{ext}',
  projects: [
    {
      name: 'full',
      testDir: './tests/web',
      use: browserAt(webUrl),
    },
    // the browser store in each engine's own IndexedDB
    {
      name: 'storage-firefox',
      testDir: './tests/web',
      // import-entry.spec.ts waits for an Import dialog that Firefox does not open after the file chooser
      testMatch: [
        'user-store-layout.spec.ts',
        'user-data-export.spec.ts',
        'foreign-storage.spec.ts',
        'offline.spec.ts',
        'editions-worker.spec.ts',
      ],
      use: browserAt(webUrl, devices['Desktop Firefox']),
    },
    {
      name: 'storage-webkit',
      testDir: './tests/web',
      // the export, foreign storage and editions specs seed a photo Blob or Cache Storage, which a WebKit test context refuses
      testMatch: [
        'user-store-layout.spec.ts',
        'import-entry.spec.ts',
        'offline.spec.ts',
        'install-notice.spec.ts',
      ],
      use: browserAt(webUrl, devices['Desktop Safari']),
    },
    ...(pagesUrl
      ? [
          {
            name: 'pages',
            testDir: './tests/web',
            testMatch: 'smoke.spec.ts',
            use: browserAt(pagesUrl),
          },
        ]
      : []),
    ...(allEngines
      ? [
          {
            name: 'firefox',
            testDir: './tests/web',
            testMatch: 'smoke.spec.ts',
            use: browserAt(webUrl, devices['Desktop Firefox']),
          },
          {
            name: 'webkit',
            testDir: './tests/web',
            testMatch: 'smoke.spec.ts',
            use: browserAt(webUrl, devices['Desktop Safari']),
          },
        ]
      : []),
    // the app hydrates without a console message in every engine
    ...(
      [
        ['hydration-chromium', devices['Desktop Chrome']],
        ['hydration-firefox', devices['Desktop Firefox']],
        ['hydration-webkit', devices['Desktop Safari']],
      ] as const
    ).map(([name, device]) => ({
      name,
      testDir: './tests/hydration',
      use: browserAt(webUrl, device),
    })),
  ],
})
