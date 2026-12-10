import { expect, it } from 'vitest'
import { strayImages } from '../src/tracked-images.ts'

it('names the images outside the folders that ship images', () => {
  expect(
    strayImages([
      'docs/proposals/issue-93/after-390-dark.png',
      'apps/web/src/Logo.SVG',
      'apps/web/public/icon.svg',
      'packages/target-recognition/test/fixtures/face.jpg',
      'README.md',
    ]),
  ).toEqual(['docs/proposals/issue-93/after-390-dark.png', 'apps/web/src/Logo.SVG'])
})
