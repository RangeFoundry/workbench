import { expect, type Page } from '@playwright/test'
import { gotoHydrated } from './nav.ts'

const defaultOverrides: Record<string, string> = { lineOfSightOffset: 'cm' }

/** Before every page load unless one is stored, so the specs do not depend on the browser locale; Metric (SI) with drop in cm shows the units of the old metric switch. */
export const storeUnits = (page: Page, preset = 'metric-grams', overrides = defaultOverrides) =>
  page.addInitScript(
    ([[p, o], store]) => {
      if (localStorage.getItem(store) === null) localStorage.setItem(store, JSON.stringify({ preset: p, overrides: o }))
    },
    [[preset, overrides], 'units'] as const,
  )

/** The Settings entry of the sidebar: a button opening the settings dialog, in English or German. */
export const settingsEntry = (page: Page) =>
  page.getByRole('navigation', { name: /^(Main|Haupt)$/ }).getByRole('button', { name: /^(Settings|Einstellungen)$/ })

/** Opens the settings dialog from the sidebar and waits for it to be in view: it fades in. */
async function settingsDialog(page: Page) {
  await settingsEntry(page).click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByRole('tab', { name: 'Units' }).click()
  // the form shows once the stored choice is read
  await dialog.getByRole('radiogroup', { name: 'Preset' }).waitFor()
  // checks during the transition would read half-transparent colors
  await expect(dialog).toHaveCSS('opacity', '1')
  return dialog
}

/** The settings dialog in a second tab of the same browser context; the first page follows its changes. */
async function openSettings(page: Page) {
  const settings = await page.context().newPage()
  await gotoHydrated(settings, '/powders')
  await settingsDialog(settings)
  return settings
}

/** In the settings dialog of a second tab, then closed; the preset is a segmented control whose radio inputs are hidden behind their labels. */
export async function choosePreset(page: Page, name: string) {
  const settings = await openSettings(page)
  await settings.getByRole('radiogroup', { name: 'Preset' }).getByText(name, { exact: true }).click()
  await expect(settings.getByRole('radio', { name, exact: true })).toBeChecked()
  await settings.close()
}
