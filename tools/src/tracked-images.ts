/** Fails a tracked image outside the folders that ship images: `node tools/src/tracked-images.ts`. Screenshots go to the pull request or a CI artifact. */
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { executable } from './executable.ts'

const image = /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i
const shipping = [
  'apps/web/public/',
  'apps/web/src/assets/',
  'apps/docs/docs/photo-guide/',
  'apps/web/test/golden/',
  'apps/e2e/tests/web/drawing-baseline.spec.ts-snapshots/',
  'packages/target-recognition/test/fixtures/',
]

/** The images of `files` outside the folders that ship images. */
export function strayImages(files: string[]): string[] {
  return files.filter((file) => image.test(file) && !shipping.some((folder) => file.startsWith(folder)))
}

if (import.meta.main) {
  const root = path.join(import.meta.dirname, '../..')
  const files = execFileSync(executable('git'), ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
  const stray = strayImages(files.split('\0'))
  if (stray.length > 0) {
    console.error(
      `Images outside the folders that ship images; attach screenshots to the pull request or upload them as a CI artifact:\n${stray.join('\n')}`,
    )
    process.exit(1)
  }
}
