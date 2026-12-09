import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['scripts/**/*.ts'],
      reporter: ['text-summary', 'lcovonly'],
      thresholds: { statements: 87, branches: 75, functions: 100, lines: 89 },
    },
  },
})
