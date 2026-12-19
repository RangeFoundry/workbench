import { readFileSync } from 'node:fs'
import path from 'node:path'
import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { dataSets } from '../../../web/scripts/data-sets.ts'
import { gotoHydrated } from './nav.ts'
import { settingsEntry, storeUnits } from './units.ts'

// The synthetic data set `demo` switched on and off; the build of these tests lists no set, so they serve the files the static build writes for it

const bundle = JSON.parse(
  readFileSync(path.join(__dirname, '../../../../packages/catalog/dist/bundle.json'), 'utf8'),
) as Parameters<typeof dataSets>[1]
const read = dataSets([path.join(__dirname, '../../fixtures/data-sets')], bundle)
const files = new Map<string, unknown>([
  [
    'catalogue/sets/index',
    {
      sets: read.sets.map(({ set, excluded }) => ({
        id: set.id,
        title: set.title,
        label: set.label,
        idPrefix: set.idPrefix,
        excluded,
      })),
      removed: read.removed,
    },
  ],
  ...read.sets.flatMap(({ set, data }) => [
    [`catalogue/sets/${set.id}/set`, set] as const,
    [`catalogue/sets/${set.id}/index`, data.index] as const,
    ...Object.entries(data.records.bullet).map(
      ([id, bullet]) => [`catalogue/sets/${set.id}/bullets/${id}`, bullet] as const,
    ),
  ]),
])

const serveSets = (context: BrowserContext) =>
  context.route(/\/api\/catalogue\/sets\/.+\.json$/, (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^.*\/api\//, '').replace(/\.json$/, '')
    const body = files.get(name)
    return body === undefined ? route.fulfill({ status: 404 }) : route.fulfill({ json: body })
  })

const setName = 'Demo project database'

/** The Data sources tab of the settings dialog, opened from the sidebar. */
async function dataSources(page: Page) {
  await settingsEntry(page).click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByRole('tab', { name: 'Data' }).click()
  return dialog.getByRole('switch', { name: setName })
}

test('a set switched on lists its rows with its mark in every tab, and off removes them', async ({ context }) => {
  await serveSets(context)
  const open = async (path: string) => {
    const page = await context.newPage()
    await page.setViewportSize({ width: 1280, height: 900 })
    await storeUnits(page)
    await gotoHydrated(page, path)
    return page
  }
  const list = await open('/bullets/?src=demo')
  const row = list.getByRole('row').filter({ hasText: 'Flat .30 150 gr' })
  const offNote = list.getByText(`This link shows records from ${setName}, which is off.`)
  await expect(offNote).toBeVisible()
  await expect(row).toHaveCount(0)

  // a second tab switches the set; the list's tab follows without a reload
  const settings = await open('/powders/')
  const toggle = await dataSources(settings)
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  // switching a set on asks first: whose data it is and that nobody here has checked it
  await settings.getByRole('button', { name: 'Show records', exact: true }).click()
  await expect(toggle).toBeChecked()

  await list.bringToFront()
  // the mark shows the set's short label and names the set
  await expect(row).toContainText('DEMO')
  await expect(row).toContainText(setName)
  await expect(row).toContainText('Demo Maker')
  await expect(list.getByRole('row').filter({ hasText: 'Boat Tail .30 178 gr' })).toHaveCount(1)
  await expect(offNote).toBeHidden()

  // a set row opens its record page, read from the set's folder
  await row.getByRole('link', { name: /Flat \.30 150 gr/ }).click()
  await expect(list.getByRole('heading', { level: 1 })).toContainText('Flat .30 150 gr')
  await list.goBack()
  await expect(row).toHaveCount(1)

  await settings.bringToFront()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await list.bringToFront()
  await expect(row).toHaveCount(0)
  await expect(offNote).toBeVisible()
})
