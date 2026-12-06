import { expect, test } from '@playwright/test'
import { based, gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'

test.beforeEach(({ page }) => storeUnits(page))

test('a bullet record lists the cartridges it fits, linked', async ({ page }) => {
  await gotoHydrated(page, '/bullets/fixture-bullet-168')
  const list = page.getByRole('list', { name: 'Cartridges' })
  // the first ten show; Show all brings the rest
  await page.getByRole('button', { name: /^Show all \d+$/ }).click()
  await expect(list.getByRole('link', { name: '308 Win.', exact: true })).toHaveAttribute(
    'href',
    based('/cartridges/308-win/'),
  )
  await expect(page.getByRole('table', { name: 'Ballistic coefficients' })).toContainText('G7')
  // the symbol keys move over the rows the group filter shows only
  const data = page.getByRole('table', { name: 'Bullet data' })
  await page
    .getByRole('radiogroup', { name: 'Bullet data: group' })
    .getByText('Size', { exact: true })
    .click()
  await expect(data.locator('tr:not([data-off]) [tabindex]')).toHaveCount(2)
  await data.locator('[tabindex="0"]').focus()
  await page.keyboard.press('End')
  await expect(data.locator('tr:not([data-off]) [tabindex]').last()).toBeFocused()
})

test('a cartridge record links the bullet list of the bullets that fit it, the rule on hover; none for a cartridge without', async ({
  page,
}) => {
  await page.goto('./cartridges/308-win')
  const link = page.getByRole('link', { name: /^Bullets \(\d+\)$/ })
  await expect(link).toHaveAttribute('href', based('/bullets/?fits=308-win'))
  await link.focus()
  await expect(page.getByRole('tooltip')).toContainText('above the mean of the land and groove')
  const count = Number((await link.innerText()).match(/\d+/)?.[0])
  await link.click()
  await expect(page).toHaveURL(/\/bullets\/\?fits=308-win$/)
  await expect(page.getByRole('table', { name: 'Bullets, fitting 308 Win.' })).toBeVisible()
  // "n of m bullets", or "n bullets" where every bullet fits
  await expect(page.locator('.page-bar-status [role="status"]')).toHaveText(
    new RegExp(`^${count}( of \\d+)? bullets$`),
  )
  await page.getByRole('searchbox', { name: 'Search' }).fill('fixture')
  await expect(page.getByRole('link', { name: '30 Cal 168 gr HPBT Fixture' })).toBeVisible()
  // no bullet record of the catalogue has a diameter this cartridge takes
  await page.goto('./cartridges/4-bore-rifle')
  await expect(page.getByRole('heading', { name: 'Chamber' })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Bullets \(/ })).toHaveCount(0)
})
