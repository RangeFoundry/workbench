import { availableParallelism } from 'node:os'
import { defineConfig } from 'vitest/config'
import { BaseSequencer, type TestSpecification } from 'vitest/node'

/** One worker with its fit threads peaked near 900 MB resident (fit tests, measured with vitest included): 9 cores in 2 GiB lost a worker to the OOM killer. */
const workerBytes = 1024 ** 3
const workers = Math.max(1, Math.min(availableParallelism(), Math.floor(process.availableMemory() / workerBytes)))

const isRefit = (f: TestSpecification) => f.moduleId.endsWith('/refit.test.ts')

/** The refit test first: its one refit runs longer than any other file, and without a results cache, as on CI, vitest starts larger files first. */
class RefitFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    // oxlint-disable-next-line unicorn/no-array-sort -- the sequencer's order, not Array#sort
    const sorted = await super.sort(files)
    return [...sorted.filter(isRefit), ...sorted.filter((f) => !isRefit(f))]
  }
}

export default defineConfig({
  test: {
    // a 4-vCPU CI runner takes ~15 times what a test takes alone (a fit test: 2.3 s alone, 34.9 s there), so 30 s failed it at random
    testTimeout: process.env.CI ? 90_000 : 30_000,
    sequence: { sequencer: RefitFirst },
    // a test file blocks while its fits run on threads, so a file per core, none kept for vitest, as far as the memory reaches
    maxWorkers: workers,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // process entry and the schema file writer, run as processes by pnpm; the fit's worker and its watcher, run on threads coverage does not see
      exclude: ['src/bin.ts', 'src/write-json-schema.ts', 'src/fit-worker.ts', 'src/fit-watch.ts'],
      reporter: ['text-summary', 'text', 'lcovonly'],
      thresholds: { statements: 80, branches: 70, functions: 80, lines: 80 },
    },
  },
})
