import { expect, type Page, test } from '@playwright/test'
import { barButton } from './bar.ts'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { putPhoto, putRecords, storedContent } from './user-store.ts'

// Export all of a store seeded without the app, so the file pins what a later version of the store must still export and import.

const maker = {
  kind: 'manufacturer',
  id: '3f1c2b4e-9a7d-4c1e-8b25-6d0f4a9e7c13',
  name: 'Home Loader',
  saved: '2026-10-13T10:00:00.000Z',
  data: { origin: 'user' },
}
const bullet = {
  kind: 'bullet',
  id: '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  name: 'Home Loader 168 gr',
  saved: '2026-10-13T10:00:00.000Z',
  data: {
    origin: 'user',
    manufacturer: 'user:3f1c2b4e-9a7d-4c1e-8b25-6d0f4a9e7c13',
    basedOn: 'catalogue:alpha-30425',
    overrides: {
      name: '168 gr',
      diameter: { value: 7.82 },
      mass: { value: 10.886 },
      base: { type: 'boat-tail', angle: null },
    },
  },
}
const firearm = {
  kind: 'firearm',
  id: '7a2d9c10-5b3e-4f68-9d41-0c8e2b6a1f57',
  name: 'Match pistol',
  saved: '2026-10-20T00:00:00.000Z',
  data: {
    origin: 'user',
    name: 'Match pistol',
    twistHand: 'right',
    optics: [],
    configurations: [],
    roundCount: 1000,
  },
}
const sheet = {
  kind: 'targetSheet',
  id: '4b5c6d7e-8f90-4a1b-8c2d-3e4f5a6b7c8d',
  name: 'Range sheet',
  saved: '2026-10-13T10:00:00.000Z',
  data: {
    photo: 'p1',
    references: [],
    targetRotation: 0,
    groups: [
      {
        id: 'g1',
        name: 'Group 1',
        colour: '#d9480f',
        distance: 100,
        shots: [{ x: 0.003, y: -0.001, placement: 'placed' }],
      },
    ],
  },
}
// a PNG of one pixel
const photo = {
  id: 'p1',
  type: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==',
}

/** Export all's file: the records in the order of their ids, then the photos they point at. */
const golden = {
  format: 'rangefoundry-user-data',
  version: 1,
  records: [maker, sheet, firearm, bullet],
  files: [photo],
}

/** Before every page load: the native pickers cannot be driven, so both use `export.json` of the origin private file system. */
const pickExportFile = (page: Page) =>
  page.addInitScript(() => {
    ;(window as unknown as Record<string, unknown>).showSaveFilePicker = async () =>
      (await navigator.storage.getDirectory()).getFileHandle('export.json', { create: true })
    ;(window as unknown as Record<string, unknown>).showOpenFilePicker = async () => [
      await (await navigator.storage.getDirectory()).getFileHandle('export.json'),
    ]
  })

test('Export all writes the stored records and photo as the golden file, which Import reads back into an empty browser', async ({
  page,
  browser,
  baseURL,
  storageState,
  serviceWorkers,
}) => {
  await storeUnits(page)
  await pickExportFile(page)
  await page.goto('./')
  await putRecords(page, [maker, bullet, firearm, sheet])
  await putPhoto(page, photo)

  await gotoHydrated(page, '/bullets/designer')
  await (await barButton(page, 'File')).click()
  await page.getByRole('menuitem', { name: 'Export all…' }).click()
  await expect(page.getByText(/^Exported 4 records to export\.json/)).toBeVisible()
  const text = await page.evaluate(async () => {
    const dir = await navigator.storage.getDirectory()
    return (await (await dir.getFileHandle('export.json')).getFile()).text()
  })
  expect(JSON.parse(text)).toEqual(golden)

  // a new context: its own IndexedDB and file system, as another browser
  const context = await browser.newContext({
    ...(baseURL ? { baseURL } : {}),
    ...(storageState ? { storageState } : {}),
    serviceWorkers,
  })
  const fresh = await context.newPage()
  await storeUnits(fresh)
  await pickExportFile(fresh)
  await gotoHydrated(fresh, '/bullets/designer')
  await fresh.evaluate(async (text) => {
    const dir = await navigator.storage.getDirectory()
    const writable = await (await dir.getFileHandle('export.json', { create: true })).createWritable()
    await writable.write(text)
    await writable.close()
  }, text)
  await (await barButton(fresh, 'File')).click()
  await fresh.getByRole('menuitem', { name: 'Import…' }).click()
  const dialog = fresh.getByRole('dialog', { name: 'Import' })
  // the preview writes nothing until Import
  await expect(dialog.getByRole('row', { name: /^firearms 1 1 0 0$/ })).toBeVisible()
  expect(await storedContent(fresh)).toEqual({ records: [], files: [] })
  await dialog.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(dialog.getByText(/^4 records added/)).toBeVisible()
  expect(await storedContent(fresh)).toEqual({
    records: [maker, sheet, firearm, bullet],
    files: [photo],
  })

  // Open on the same file in a browser with a record it lacks: Replace all leaves the browser holding the file alone
  await dialog.getByRole('button', { name: 'Close' }).last().click()
  const extra = { ...firearm, id: '0c1d2e3f-4a5b-4c6d-8e7f-8a9b0c1d2e3f', name: 'Extra' }
  await putRecords(fresh, [extra])
  await (await barButton(fresh, 'File')).click()
  await fresh.getByRole('menuitem', { name: 'Open file…' }).click()
  await dialog.getByRole('radio', { name: /^Replace all/ }).check()
  await expect(dialog.getByText(/deletes 1 record and 0 photos/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Replace all…' }).click()
  await fresh
    .getByRole('dialog', { name: 'Export all records of this browser to a file before replacing them?' })
    .getByRole('button', { name: 'Skip export' })
    .click()
  await fresh
    .getByRole('dialog', { name: /^Replace all deletes 1 record and 0 photos/ })
    .getByRole('button', { name: 'Replace all' })
    .click()
  await expect(dialog.getByText(/1 deleted/)).toBeVisible()
  expect(await storedContent(fresh)).toEqual({
    records: [maker, sheet, firearm, bullet],
    files: [photo],
  })
  await context.close()
})
