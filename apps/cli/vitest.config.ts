import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // process entry and the schema file writer, run as processes by pnpm; the fit's worker, run on threads coverage does not see
      exclude: ['src/bin.ts', 'src/write-json-schema.ts', 'src/fit-worker.ts'],
      reporter: ['text-summary', 'text', 'lcovonly'],
      thresholds: { statements: 80, branches: 70, functions: 80, lines: 80 },
    },
  },
})
