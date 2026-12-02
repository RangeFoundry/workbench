import { expect, type Page, test } from '@playwright/test'
import { AxeBuilder, height, problems } from './a11y.ts'
import { barButton } from './bar.ts'
import { showGerman } from './german.ts'
import { gotoHydrated } from './nav.ts'
import { settingsEntry, storeUnits } from './units.ts'
import { putRecords } from './user-store.ts'
import { openResultTab } from './workbench.ts'
import { runSavedLoad } from './workbench-run.ts'

test.beforeEach(({ page }) => storeUnits(page))

const lead = {
  en: 'A ballistics database with interior and exterior ballistics simulations',
  de: 'Eine Ballistik-Datenbank mit Simulationen der Innen- und Außenballistik',
}

/** Chooses `language` in Settings, General, and closes the dialog. The tab and the group are named in the language shown. */
async function choose(page: Page, language: 'English' | 'Deutsch') {
  await settingsEntry(page).click()
  const dialog = page.getByRole('dialog', { name: /^(Settings|Einstellungen)$/ })
  await dialog.getByRole('tab', { name: /^(General|Allgemein)$/ }).click()
  await dialog
    .getByRole('radiogroup', { name: /^(Language|Sprache)$/ })
    .getByText(language, { exact: true })
    .click()
  await expect(dialog.getByRole('radio', { name: language, exact: true })).toBeChecked()
  return dialog
}

test('German is chosen in Settings, switches the home page and the dialog, and is remembered', async ({
  page,
}) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))

  await gotoHydrated(page, '/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByText(lead.en)).toBeVisible()

  const dialog = await choose(page, 'Deutsch')
  await expect(dialog).toHaveAccessibleName('Einstellungen')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(dialog.getByRole('tab', { name: 'Allgemein' })).toBeVisible()
  await dialog.getByRole('tab', { name: 'Einheiten' }).click()
  await expect(dialog.getByRole('radiogroup', { name: 'Voreinstellung' })).toBeVisible()
  await expect(dialog).toHaveCSS('opacity', '1')
  expect(
    (
      await new AxeBuilder({ page })
        .include('[role="dialog"]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze()
    ).violations,
  ).toEqual([])
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByText(lead.de)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Werkzeuge' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Patronen' })).toBeVisible()
  // the page and the dialog in German have no accessibility violation, the page language included
  const axe = () =>
    new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
  expect((await axe().analyze()).violations).toEqual([])
  // a count with the plural of the language
  await expect(
    page
      .locator('.home-count')
      .getByText(/^\d+ Datensätze?$/)
      .first(),
  ).toBeVisible()

  // remembered: the next visit starts English (the server's page), then shows the stored language
  await page.reload()
  await expect(page.getByText(lead.de)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')

  await choose(page, 'English')
  await expect(page.getByText(lead.en)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(problems).toEqual([])
})

// the axe sweep of both pages in German is in a11y-states.spec.ts
test('the Database list and a record page show in German', async ({ page }) => {
  await page.addInitScript((store) => localStorage.setItem(store, 'de'), 'language')

  await gotoHydrated(page, '/cartridges/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(page.getByRole('heading', { level: 1, name: 'Patronen' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Treibladungspulver' })).toBeVisible()
  await expect(page.getByRole('searchbox')).toHaveAttribute('placeholder', /Alias/)
  // the tab title is the page title in the language shown, after a full load and a client-side navigation
  const tabTitle = async () =>
    `${await page.getByRole('heading', { level: 1 }).getAttribute('title')} · RangeFoundry Workbench`
  await expect(page).toHaveTitle(await tabTitle())
  await page.getByRole('tab', { name: 'Treibladungspulver' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Treibladungspulver' })).toBeVisible()
  await expect(page).toHaveTitle(await tabTitle())

  await gotoHydrated(page, '/cartridges/308-win/')
  await expect(page.getByRole('link', { name: 'In der Werkbank verwenden' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Quellen/ })).toBeVisible()
})

test('a target sheet created on a full page load in German names its first group in German', async ({
  page,
}) => {
  await page.addInitScript((store) => localStorage.setItem(store, 'de'), 'language')

  // the German catalog loads after the editor's first render, which is English
  await gotoHydrated(page, '/groups')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  const name = page.getByRole('textbox', { name: 'Name des Schussbilds', exact: true })
  await expect(name).toHaveValue('Schussbild 1')
})

test('the workbench in German after the fixture load run has no axe finding', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height })
  await runSavedLoad(page)
  await showGerman(page)
  await expect(page.getByRole('tab', { name: 'Ladeleiter-Tabelle', exact: true })).toBeVisible()
  // the sampled band's note follows the result and makes the notes list scroll
  await expect(
    page.locator('.result-notes li', { hasText: /(Geschwindigkeit|Stichprobe)/ }),
  ).toBeAttached({ timeout: 10_000 })
  await page.waitForLoadState('networkidle')
  expect(await problems(page, 'workbench in German')).toEqual([])
})

test('the designers in German at 1280 px keep the title, every action, Safety and the theme switch in the page bar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height })
  await page.addInitScript((store) => localStorage.setItem(store, 'de'), 'language')
  for (const [path, title] of [
    ['/bullets/designer/', 'Geschoss-Editor'],
    ['/cartridges/designer/', 'Patronen-Editor'],
    ['/targets/designer/', 'Scheiben-Editor'],
  ] as const) {
    await gotoHydrated(page, path)
    const bar = page.locator('.page-bar')
    const h1 = bar.getByRole('heading', { level: 1, name: title })
    // the loading bar has the same title and gives way to the designer's bar once its code is in
    await expect(bar.locator('.toolbar')).toBeVisible()
    await expect(h1).toBeVisible()
    // the bar does not scroll and the title stands on one line
    expect(await bar.evaluate((b) => b.scrollWidth - b.clientWidth)).toBe(0)
    expect(
      await h1.evaluate((h) => {
        const range = document.createRange()
        range.selectNodeContents(h)
        return new Set([...range.getClientRects()].map((r) => r.top)).size
      }),
    ).toBe(1)
    await expect(bar.locator('.page-bar-safety')).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Dunkles Farbschema' })).toBeInViewport({
      ratio: 1,
    })
  }
})

test('the workbench in German at 1280 px keeps Run off the page bar status', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height })
  await page.addInitScript((store) => localStorage.setItem(store, 'de'), 'language')
  await gotoHydrated(page, '/workbench/')
  const bar = page.locator('.page-bar')
  await expect(bar.locator('.bar-result')).toHaveText('Nicht ausgeführt')
  expect(
    await bar.evaluate((b) => {
      const run = b.querySelector('.bar-run .mantine-Button-inner')?.getBoundingClientRect()
      const status = b.querySelector('.page-bar-status')?.getBoundingClientRect()
      const result = b.querySelector('.bar-result')
      return {
        apart: !!run && !!status && run.right <= status.left,
        resultCut: !result || result.scrollWidth > result.clientWidth,
      }
    }),
  ).toEqual({ apart: true, resultCut: false })
})

test.describe('offline', () => {
  // the offline layer's worker answers the reload
  test.use({ serviceWorkers: 'allow' })
  test.fixme(true, 'the app registers no offline layer worker yet')

  test('the German interface opens offline after a visit', async ({ page, context }) => {
    await gotoHydrated(page, '/')
    await choose(page, 'Deutsch')
    await page.keyboard.press('Escape')
    await expect(page.getByText(lead.de)).toBeVisible()
    await page.evaluate(() => navigator.serviceWorker.ready)
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

    await context.setOffline(true)
    await page.reload()
    await expect(page.getByText(lead.de)).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    await context.setOffline(false)
  })
})

test.describe('Safety notice', () => {
  // a first visit: nothing accepted yet
  test.use({ storageState: { cookies: [], origins: [] } })

  test('German stands beside the English text, each with the line that English is binding', async ({
    page,
  }) => {
    await page.addInitScript((store) => localStorage.setItem(store, 'de'), 'language')
    const dialog = page.getByRole('dialog', { name: 'Sicherheitsregeln' })
    const english = dialog.locator('[lang="en"]').first()
    const german = dialog.locator('[lang="de"]').first()
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('./')
      await expect(dialog).toBeVisible()
      await expect(dialog).toHaveCSS('opacity', '1')
      await expect(english).toContainText('Reloading ammunition is dangerous:')
      await expect(english).toContainText('The English text is binding.')
      await expect(german).toContainText('Wiederladen von Munition')
      await expect(german).toContainText('verbindlich')
      const [e, g] = await Promise.all([english.boundingBox(), german.boundingBox()])
      // side by side on a wide screen, the translation below the English text on a narrow one
      if (width > 800) expect(g?.x).toBeGreaterThan((e?.x ?? 0) + (e?.width ?? 0) - 1)
      else expect(g?.y).toBeGreaterThan((e?.y ?? 0) + (e?.height ?? 0) - 1)
      // the first focus stays on the text
      await expect(dialog.locator('.safety-text')).toBeFocused()
      expect(
        (
          await new AxeBuilder({ page })
            .include('[role="dialog"]')
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
            .analyze()
        ).violations,
      ).toEqual([])
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Ich akzeptiere' }).click()
    await expect(dialog).toBeHidden()
  })
})

test('a target editor alert follows a language switch', async ({ page }) => {
  await gotoHydrated(page, '/groups')
  await expect(page.getByRole('combobox', { name: 'Target sheet' })).not.toHaveValue('')
  await page
    .locator('.target-toolbar input[type=file]:not([capture])')
    .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
  const status = page.locator('.target-status')
  await expect(status).toHaveText(/^The file is not a photo/)
  await showGerman(page)
  await expect(status).toHaveText(/^Die Datei/)
})

test('a focused target editor field keeps the focus, and its help follows a language switch', async ({
  page,
}) => {
  await gotoHydrated(page, '/groups')
  await expect(page.getByRole('combobox', { name: 'Target sheet' })).not.toHaveValue('')
  const distance = page.getByRole('textbox', { name: 'Distance (m)', exact: true })
  await distance.focus()
  await distance.press('Home')
  await distance.press('ArrowRight')
  const help = page.locator('.target-help')
  await expect(help).toHaveText('Distance (m): Muzzle to target; the angles use it.')
  // the decimal comma swaps the field's input for a new one, which takes the focus and the caret
  await showGerman(page)
  const entfernung = page.getByRole('textbox', { name: 'Entfernung (m)', exact: true })
  await expect(entfernung).toBeFocused()
  await expect(entfernung).toHaveJSProperty('selectionStart', 1)
  await expect(help).toHaveText(/^Entfernung \(m\): Von der Mündung bis zur Zielscheibe; /)
})

test('a note of the import report follows a language switch', async ({ page }) => {
  const file = JSON.stringify({
    format: 'rangefoundry-user-data',
    version: 1,
    records: [
      { kind: 'stage', id: 'later-1', name: 'Later', saved: '2026-01-01T00:00:00.000Z', data: {} },
    ],
  })
  // a native picker cannot be driven: the file comes from the origin private file system
  await page.addInitScript((text) => {
    ;(window as unknown as Record<string, unknown>).showOpenFilePicker = async () => {
      const handle = await (await navigator.storage.getDirectory()).getFileHandle('later.json', {
        create: true,
      })
      const w = await handle.createWritable()
      await w.write(text)
      await w.close()
      return [handle]
    }
  }, file)
  await gotoHydrated(page, '/bullets/designer')
  await (await barButton(page, 'Open')).click()
  await page.getByRole('menuitem', { name: 'Import…' }).click()
  const report = page.getByRole('dialog', { name: 'Import' })
  await expect(report.getByText(/^Skipped records of a kind/)).toBeVisible()
  await showGerman(page)
  await expect(report.getByText(/^Übersprungen, Datensätze einer Art/)).toBeVisible()
})

test('a workbench status follows a language switch', async ({ page }) => {
  await gotoHydrated(page, '/workbench')
  await page.getByRole('button', { name: 'Run simulation' }).click()
  const status = page.locator('.result p.status')
  await expect(status).toHaveText('Choose the cartridge.')
  await showGerman(page)
  await expect(status).toHaveText(/^Wählen /)
})

test('a range mode problem follows a language switch, with its reason', async ({ page }) => {
  const id = '7a2d9c10-5b3e-4f68-9d41-0c8e2b6a1f57'
  // a load at its session limit: the shot is stored, and the load refuses to name the session
  const sessions = Array.from(
    { length: 50 },
    (_, i) => `user:00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  )
  await gotoHydrated(page, '/range')
  await putRecords(page, [
    {
      kind: 'load',
      id,
      name: 'Full load',
      saved: '2026-10-20T10:00:00.000Z',
      data: { origin: 'user', charge: { value: 42.5 }, sessions },
    },
  ])
  await gotoHydrated(page, `/range?load=${id}`)
  const field = page.getByLabel(/^Velocity/)
  await field.fill('850')
  await field.press('Enter')
  await expect(page.getByText(/: A load keeps 50 sessions at most\.$/)).toBeVisible()
  await showGerman(page)
  await expect(page.getByText(/Gespeichert, .*: Eine Laborierung führt/)).toBeVisible()
})

test('a number field message follows a language switch', async ({ page }) => {
  await runSavedLoad(page)
  await openResultTab(page, 'Trajectory')
  const field = page.getByLabel(/^Largest range/)
  await field.fill('')
  // a native paste needs clipboard access: the event carries the text
  await field.evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text/plain', '1,234')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  })
  await expect(page.getByText(/^Ambiguous: write 1\.234/)).toBeVisible()
  await showGerman(page)
  await expect(page.getByText(/^Mehrdeutig: /)).toBeVisible()
})

test('a load tab behind the shown one follows a language switch', async ({ page }) => {
  await runSavedLoad(page)
  await page.getByRole('button', { name: 'New load' }).click()
  const switcher = page.locator('.load-switch')
  const rows = page.locator('.load-row-name')
  await switcher.click()
  await rows.first().click()
  await switcher.click()
  await expect(rows.nth(1)).toHaveText('New load')
  await page.keyboard.press('Escape')
  await showGerman(page)
  await switcher.click()
  await expect(rows.nth(1)).toHaveText('Neue Laborierung')
})

test('the playback status and a chart readout follow a language switch', async ({ page }) => {
  await runSavedLoad(page)
  await expect(page.locator('.strip-bullet')).toBeAttached()
  await page
    .getByRole('slider', { name: /^(Bullet position|Time from ignition)$/ })
    .press('PageDown')
  const status = page.locator('.playback p[role="status"]')
  await expect(status).toHaveText(/^Shot start at /)
  const readout = page.getByRole('slider', { name: /^Simulated breech pressure.*, readout$/ })
  await readout.focus()
  await readout.press('End')
  await expect(readout).toHaveAttribute('aria-valuetext', /^\d+\.\d+ g: Time \d+\.\d+ ms, /)
  await showGerman(page)
  await expect(status).toHaveText(/^Schussbeginn bei /)
  // the slider is named in German now
  await expect(page.locator('.echart-keys:focus')).toHaveAttribute(
    'aria-valuetext',
    /^\d+,\d+ g: Zeit \d+,\d+ ms, /,
  )
})

test('an open tour step follows a language switch', async ({ page }) => {
  await gotoHydrated(page, '/powders/fixture-powder-fp40')
  await page.locator('.record-values').waitFor()
  await page.locator('.page-bar').getByRole('button', { name: 'Tour' }).click()
  const popover = page.locator('.driver-popover')
  await expect(popover.locator('.driver-popover-title')).toHaveText('Figure')
  await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/^Step 1 of /)
  await showGerman(page)
  await expect(popover.locator('.driver-popover-title')).toHaveText('Abbildung')
  await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/^Schritt 1 von /)
  await popover.getByRole('button', { name: 'Weiter' }).click()
  await expect(popover.locator('.driver-popover-title')).toHaveText('Werte')
})

test('a box label being printed follows a language switch', async ({ page }) => {
  // the page stays in its print state
  await page.addInitScript(() => {
    window.print = () => {}
  })
  await gotoHydrated(page, '/workbench')
  await putRecords(page, [
    {
      kind: 'load',
      id: '3c1f6a52-8e47-4b0d-9a2e-5d7b1c4e8f30',
      name: 'Label load',
      saved: '2026-10-20T10:00:00.000Z',
      data: { origin: 'user', charge: { value: 42.5 } },
    },
  ])
  await gotoHydrated(page, '/workbench')
  await (await barButton(page, 'Open')).click()
  await page.getByRole('menuitem', { name: /^Saved loads/ }).click()
  await page.getByRole('button', { name: 'Print a box label of Label load' }).click()
  const label = page.locator('.box-labels .box-label')
  await expect(label.locator('th', { hasText: /^Powder$/ })).toBeAttached()
  await expect(label.locator('td', { hasText: /^\d+\.\d+ g/ })).toBeAttached()
  await showGerman(page)
  await expect(label.locator('th', { hasText: /^Treibladungspulver$/ })).toBeAttached()
  await expect(label.locator('td', { hasText: /^\d+,\d+ g/ })).toBeAttached()
})
