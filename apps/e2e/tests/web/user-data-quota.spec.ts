import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import { barButton } from './bar.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putRecords, storedContent } from './user-store.ts'

// Chromium only (the `full` project): the quota is lowered through the DevTools protocol, Storage.overrideQuotaForOrigin

const maker = {
  kind: 'manufacturer',
  id: '3f1c2b4e-9a7d-4c1e-8b25-6d0f4a9e7c13',
  name: 'Home Loader',
  saved: '2026-10-13T10:00:00.000Z',
  data: { origin: 'user' },
}
/** Set before the first write: in Chromium a quota lowered while the store was open did not stop the next photo write. */
const quota = 1024 * 1024

/** A PNG of noise, which does not compress: about 4 MB, over the quota. */
const noisePng = async (page: Page) =>
  Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 1200
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2D canvas')
      const image = context.createImageData(canvas.width, canvas.height)
      // xorshift32 from a fixed seed: the same bytes each run
      let seed = 2463534242
      for (let i = 0; i < image.data.length; i++) {
        seed ^= seed << 13
        seed ^= seed >>> 17
        seed ^= seed << 5
        image.data[i] = i % 4 === 3 ? 255 : seed & 255
      }
      context.putImageData(image, 0, 0)
      return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length)
    }),
    'base64',
  )

test('a photo over the storage quota names the full store, keeps the stored records and Export all still writes them', async ({
  page,
}) => {
  await storeUnits(page)
  // no picker: Export all downloads the file, which the origin's quota does not cover
  await page.addInitScript(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }),
  )
  await page.goto('./')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Storage.overrideQuotaForOrigin', {
    origin: new URL(page.url()).origin,
    quotaSize: quota,
  })
  await putRecords(page, [maker])
  const png = await noisePng(page)
  expect(png.length).toBeGreaterThan(quota)

  await gotoHydrated(page, '/groups')
  await expect(page.getByRole('combobox', { name: 'Target sheet' })).not.toHaveValue('')
  await page
    .locator('.target-toolbar input[type=file]:not([capture])')
    .setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: png })
  await expect(page.locator('.target-status')).toContainText(
    'The browser storage for this page is full',
  )
  expect((await storedContent(page)).records).toContainEqual(maker)

  await gotoHydrated(page, '/bullets/designer')
  await (await barButton(page, 'Save options')).click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export all…' }).click(),
  ])
  const exported = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(exported.records).toContainEqual(maker)
})
