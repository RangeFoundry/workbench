import { expect, type Page } from '@playwright/test'
import { barButton } from './bar.ts'
import { putRecords } from './user-store.ts'

/** The workbench's input column: the defaults line, the cards Cartridge, Gun, Bullet, Powder and charge, each with its picker in its head, and the Run bar. */
export const loadForm = (page: Page, name = 'Load') => page.getByRole('form', { name })

/** Opens a card's "More (n)", its rarely needed rows: the Cartridge card's hold the primer and its lot, the brass record, the case capacity record and the case lot. */
export async function openMore(
  page: Page,
  card: 'cartridge' | 'firearm' | 'bullet' | 'powder',
  form = 'Load',
) {
  // the button answers once the page is hydrated
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  const more = loadForm(page, form).locator(`section[data-panel="${card}"] .more-toggle`)
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click()
  await expect(more).toHaveAttribute('aria-expanded', 'true')
}

/** Opens the values under the cartridge drawing. */
export const openDrawingValues = (page: Page) => page.locator('.figure-more summary').click()

/** The text of every field of the load form. */
export const formValues = (page: Page) =>
  loadForm(page)
    .getByRole('textbox')
    .evaluateAll((els) =>
      els.map((e) => [e.getAttribute('aria-label') ?? '', (e as HTMLInputElement).value]),
    )

/** A rifle of the browser store with one scope, as the firearm library saves it. */
export const fixtureRifle = {
  kind: 'firearm',
  id: '3b7e6d1c-5a2f-4e0b-8c94-1d6f0a9b2e57',
  name: 'Club rifle, 308 Win.',
  saved: '2026-10-14T00:00:00.000Z',
  data: {
    origin: 'user',
    name: 'Club rifle, 308 Win.',
    cartridge: 'catalogue:308-win',
    barrelLength: { value: 609.6 },
    twist: { value: 305 },
    twistHand: 'right',
    firearmMass: { value: 7000 },
    optics: [{ id: 'scope', kind: 'scope', name: 'Club scope' }],
    configurations: [
      {
        id: 'bench',
        name: 'Bench',
        mounts: [{ optic: 'scope', sightHeight: { value: 50 }, zeroRange: { value: 100000 } }],
      },
    ],
    active: 'bench',
  },
}

/** A load of the fixture records in the fixture rifle, as the workbench saves it. */
export const fixtureLoad = {
  kind: 'load',
  id: '2392880e-2b81-4ea6-971b-ca8f779e6f76',
  name: 'Club load 308',
  saved: '2026-11-14T18:22:41.596Z',
  data: {
    origin: 'user',
    cartridge: 'catalogue:308-win',
    firearm: `user:${fixtureRifle.id}`,
    bullet: 'catalogue:fixture-bullet-168',
    powder: 'catalogue:fixture-powder-fp40',
    charge: { value: 2.4 },
    seating: { by: 'overallLength', value: { value: 71.12 } },
    analysis: {
      overrides: {
        boreDiameter: 7.62,
        boreArea: 47.51,
        twist: 305,
        propellantTemperature: 15,
        startPressure: 300,
      },
      ladder: { stepCount: 5, step: 0.012959782, direction: 'down' },
    },
  },
}

/** Opens the stored fixture load from the Open menu's Saved loads drawer. */
export async function chooseSavedLoad(page: Page, language: 'en' | 'de' = 'en') {
  const de = language === 'de'
  const item = page.getByRole('menuitem', {
    name: de ? /^Gespeicherte Laborierungen/ : /^Saved loads/,
  })
  const drawer = page.getByRole('dialog', {
    name: de ? 'Gespeicherte Laborierungen' : 'Saved loads',
  })
  // in the drawer: a load tab can have the same name
  const name = drawer.getByRole('button', { name: fixtureLoad.name, exact: true })
  // retried: the menu can close again before the item's click while the page still hydrates; an open drawer's overlay blocks the menu, so then only its list is awaited
  await expect(async () => {
    if (!(await drawer.isVisible())) {
      if (!(await item.isVisible()))
        await (await barButton(page, de ? 'Öffnen' : 'Open')).click({ timeout: 1000 })
      await item.click({ timeout: 1000 })
    }
    await name.waitFor({ timeout: 2000 })
  }).toPass({ timeout: 15_000 })
  await name.click()
}

/** Stores the fixture load and rifle (or `firearm` under the rifle's id), opens the load from the Open menu of the fresh workbench and waits until it is complete, so a run sees all its values. */
export async function openSavedLoad(
  page: Page,
  language: 'en' | 'de' = 'en',
  firearm: typeof fixtureRifle = fixtureRifle,
) {
  const de = language === 'de'
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  await putRecords(page, [firearm, fixtureLoad])
  // the workbench reads the firearms as it mounts
  await page.reload()
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
  // the result tabs measure their row with the web fonts in place
  await page.evaluate(() => document.fonts.ready)
  await chooseSavedLoad(page, language)
  // complete once its bullet is seated: volume and travel follow the seating, which takes over the default 5 s under parallel workers
  await expect(
    loadForm(page, de ? 'Laborierung' : 'Load').locator('.field-flag-seating'),
  ).toHaveCount(2, { timeout: 15_000 })
}

/** Opens a result tab and returns its panel: on the phone behind the Chart and ladder tab, from the More menu when the tab row has no room for it. */
export async function openResultTab(page: Page, name: string) {
  const results = page.getByRole('tab', { name: /^(Chart and ladder|Diagramm und Leiter)$/ })
  const direct = page.getByRole('tab', { name, exact: true })
  const more = page.locator('.tabs-more').locator('visible=true')
  const panel = page.getByRole('tabpanel', { name })
  await expect(results.or(direct).or(more).first()).toBeVisible()
  if (await results.isVisible()) await results.click()
  await expect(direct.or(more).first()).toBeVisible()
  // the row measures its tabs again while the page settles: a tab can move into the More menu
  const clicked =
    (await direct.isVisible()) &&
    (await direct.click({ timeout: 3000 }).then(
      () => true,
      () => false,
    ))
  // a click that lands after its timeout shows the panel; the More menu lists only the tabs that do not fit in the row
  if (!clicked && !(await panel.isVisible())) {
    await more.first().click()
    await page.getByRole('menuitem', { name, exact: true }).click()
  }
  await expect(panel).toBeVisible()
  return panel
}
