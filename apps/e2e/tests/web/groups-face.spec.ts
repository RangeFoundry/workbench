import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { AxeBuilder } from './a11y.ts'
import { based, gotoHydrated } from './nav.ts'
import { toolbarPopover } from './target.ts'
import { storeUnits } from './units.ts'

// the target face on a photo sets the scale, the center and the face of the group, and the holes found become shots once the photo is added, without a click
test.beforeEach(async ({ page }) => {
  await storeUnits(page)
})

const fellBack = (page: Page) => page.getByText('The hole model did not load; the classical detector ran instead.')

/** Test budget of a detection test: up to two 30 s detection waits after the photo is drawn and loaded. */
const detectionBudget = 90_000

/** The synthetic photos of the target recognition's tests. */
const targetPhotos = path.join(__dirname, '../../../../packages/target-recognition/test/fixtures/target-photos')

const PX_PER_MM = 7.5
/** Photo px of the face center. */
const C = { x: 700, y: 650 }

/** A hole at face mm, dark unless a color is given. */
type Hole = [number, number] | [number, number, string]

/** Drawn in the page from a face record: black area, ring lines and holes of 4.5 mm at `holes` (face mm), 1400 x 1300 px at 7.5 px per mm, seen from the front. */
async function facePng(page: Page, id: string, holes: Hole[], rings = true, shade = false) {
  await gotoHydrated(page, '/groups')
  const b64 = await page.evaluate(
    async ({ file, holes, rings, shade, k, c }) => {
      const face = (await (await fetch(file)).json()) as {
        rings: { diameter: { value: number } }[]
        blackDiameter: { value: number }
      }
      const cv = new OffscreenCanvas(1400, 1300)
      const g = cv.getContext('2d') as OffscreenCanvasRenderingContext2D
      g.fillStyle = '#efece3'
      g.fillRect(0, 0, 1400, 1300)
      const disc = (r: number) => {
        g.beginPath()
        g.arc(c.x, c.y, r * k, 0, 2 * Math.PI)
      }
      g.fillStyle = '#1c1c1e'
      disc(face.blackDiameter.value / 2)
      g.fill()
      if (rings) {
        g.lineWidth = 0.8 * k
        for (const r of face.rings) {
          const radius = r.diameter.value / 2
          g.strokeStyle = radius <= face.blackDiameter.value / 2 + 0.01 ? '#d8d8d4' : '#1c1c1e'
          disc(radius)
          g.stroke()
        }
      }
      for (const [x, y, color = '#262626'] of holes) {
        g.fillStyle = color
        g.beginPath()
        g.arc(c.x + x * k, c.y - y * k, 2.25 * k, 0, 2 * Math.PI)
        g.fill()
      }
      if (shade) {
        // a shadow over the left half of the sheet
        g.fillStyle = 'rgba(0, 0, 0, 0.5)'
        g.fillRect(0, 0, 700, 1300)
      }
      const bytes = new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer())
      let s = ''
      for (const x of bytes) s += String.fromCharCode(x)
      return btoa(s)
    },
    { file: based(`/api/target-faces/${id}.json`), holes, rings, shade, k: PX_PER_MM, c: C },
  )
  return Buffer.from(b64, 'base64')
}

const field = (page: Page, label: string, unit = 'mm') =>
  page.getByRole('textbox', { name: `${label} (${unit})`, exact: true })
const faceSelect = (page: Page) => page.getByRole('combobox', { name: 'Target on the photo', exact: true })
const scoreFace = (page: Page) => page.getByRole('combobox', { name: 'Target', exact: true })
const status = (page: Page) => page.locator('.target-status')
/** A chip of the result above the photo, by its label: Target, Caliber, Distance or Shots. */
const chip = (page: Page, label: string) =>
  page.locator('.detect-chips').getByRole('button', { name: new RegExp(`^${label} `) })
/** The open change menu of a chip. */
const menu = (page: Page) => page.locator('.detect-menu')
const shotField = (page: Page) => page.getByRole('spinbutton', { name: /^Shot \d+ x$/ })
const unsureMark = (page: Page) => page.getByRole('button', { name: /^Unsure hole \d+ of \d+, confidence \d+ %$/ })

/** The marker diameter of the sheet, which gives the hole size when no bullet does. */
async function setMarker(page: Page, mm: string) {
  await toolbarPopover(page, 'Overlays')
  await field(page, 'Marker').fill(mm)
  await field(page, 'Marker').blur()
  // Escape inside the popover closes it, so it covers no chip
  await field(page, 'Marker').press('Escape')
  await expect(page.locator('.toolbar-pop')).toHaveCount(0)
}

/** Opens a chip's change menu unless it is open. */
async function openChip(page: Page, label: string) {
  if ((await chip(page, label).getAttribute('aria-expanded')) !== 'true') await chip(page, label).click()
  await expect(menu(page)).toBeVisible()
}

/** The user's actions from choosing the photo on, counted. */
function counter() {
  const count = { n: 0 }
  const act = async (f: () => Promise<unknown>) => {
    count.n++
    await f()
  }
  return { count, act }
}

/** Midway between two ring lines, away from the black area. */
const sixHoles: [number, number][] = [
  [61.78, 22.49],
  [-10.03, 56.87],
  [-46.75, -17.02],
  [14.28, -39.23],
  [-63.87, 36.87],
  [16.88, 29.23],
]

async function load(page: Page, png: Buffer) {
  await expect(page.getByRole('combobox', { name: 'Target sheet' })).not.toHaveValue('')
  await page
    .locator('.target-toolbar input[type=file]:not([capture])')
    .setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: png })
  await expect(page.locator('.target-canvas image')).toHaveAttribute('href', /^blob:/)
}

/** Holds the request for one face record, which the face search waits for on a photo added; `release` lets it go. */
async function holdFaceSearch(page: Page) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const path = '/api/target-faces/issf-10m-air-rifle.json'
  await page.route(`**${path}`, async (route) => {
    await gate
    await route.continue()
  })
  return { path, release }
}

/** Calibrates by a line of `mm` between two photo points on the row `y`. */
async function markLine(page: Page, mm: string, xs: number[], y: number) {
  await toolbarPopover(page, 'Calibrate')
  await page.getByRole('textbox', { name: 'Known length (mm)', exact: true }).fill(mm)
  await page.getByRole('button', { name: 'Mark on photo' }).click()
  for (const x of xs) {
    const p = await page.evaluate(
      ([x, y]) => {
        const svg = document.querySelector('.target-canvas svg') as SVGSVGElement
        const q = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() as DOMMatrix)
        return { x: q.x, y: q.y }
      },
      [x, y],
    )
    await page.mouse.click(p.x, p.y)
  }
  await expect(page.getByRole('textbox', { name: 'Line 1 (mm)', exact: true })).toHaveValue(mm)
  await expect(status(page)).toHaveText('Line 1 added.')
}

/** Cancels the run from the Shots menu. */
async function cancelRun(page: Page) {
  await openChip(page, 'Shots')
  await menu(page)
    .getByRole('button', { name: /^Cancel \(/ })
    .click()
}

for (const response of ['success', 'failure'] as const) {
  test(`cancel ignores a late face request ${response}`, async ({ page }) => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const path = '/api/target-faces/issf-10m-air-rifle.json'
    await page.route(`**${path}`, async (route) => {
      await gate
      if (response === 'failure') await route.fulfill({ status: 503, body: '{}' })
      else await route.continue()
    })
    // the page asks for every face on load, the face search on the photo added waits for the same held request
    const sent = page.waitForRequest((r) => r.url().endsWith(path))
    const png = await facePng(page, 'issf-10m-air-pistol', [])
    await load(page, png)
    await sent
    await cancelRun(page)
    let workers = 0
    page.on('worker', () => {
      workers++
    })
    const finished = page.waitForResponse((r) => r.url().endsWith(path))
    release()
    await (await finished).finished()
    await expect(status(page)).toHaveText('Detection cancelled.')
    await expect(scoreFace(page)).toHaveValue('')
    expect(workers).toBe(0)
  })
}

test('a federation narrows the disciplines, a discipline its faces, and a face shows its federation', async ({
  page,
}) => {
  await page.goto('./groups')
  const federation = page.getByRole('combobox', { name: 'Federation', exact: true })
  await expect(federation.locator('option[value="dsb"]')).toBeAttached()
  await federation.selectOption('dsb')
  // a federation alone narrows the face list to its faces
  await expect(scoreFace(page).locator('option[value="bdmp-nr1-100m"]')).toHaveCount(0)
  const discipline = page.getByRole('combobox', { name: 'Discipline', exact: true })
  await discipline.fill('Zentralfeuer')
  await page
    .getByRole('option', { name: /Zentralfeuerpistole/ })
    .first()
    .click()
  // one face per stage of the discipline; the event comes from its mapping
  await expect(scoreFace(page).locator('option')).toHaveText(['None', /Präzision$/, /Duell$/])
  await expect(page.getByRole('combobox', { name: 'Event', exact: true })).toHaveCount(0)
  // a face picked from every face shows the federation of its discipline
  await scoreFace(page).selectOption('')
  await federation.selectOption('')
  await scoreFace(page).selectOption('bdmp-nr1-100m')
  await expect(federation).toHaveValue('bdmp')
})

test('a known hole size: choosing the photo is the one action, and the holes found are shots at once', async ({
  page,
}) => {
  test.setTimeout(detectionBudget)
  const png = await facePng(page, 'issf-10m-air-pistol', sixHoles)
  await setMarker(page, '4.5')
  const { count, act } = counter()
  await act(() => load(page, png))
  await expect(shotField(page)).toHaveCount(6, { timeout: 30_000 })
  await expect(chip(page, 'Target')).toContainText('Air Pistol')
  // the marker's size preselects its caliber class, which the chip names
  await expect(chip(page, 'Caliber')).toContainText('4.5 mm (.177) air')
  await expect(chip(page, 'Shots')).toHaveText('Shots 6')
  // every hole of this photo is sure: no amber mark, nothing to check
  await expect(unsureMark(page)).toHaveCount(0)
  await expect(chip(page, 'Shots')).not.toHaveAttribute('data-warn')
  // the run's result shows first, for its 8 s, then the Shot tool's hint
  await expect(status(page)).toHaveText(/^6 shots found, 0 unsure \(amber\)\./)
  await expect(status(page)).toHaveText('Click a hole to add a shot to the active group.', {
    timeout: 12_000,
  })
  // the hole model ran, not its fallback
  await openChip(page, 'Shots')
  await expect(menu(page).getByRole('button', { name: 'Detect again' })).toBeVisible()
  await expect(fellBack(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  expect(count.n).toBe(1)
  // at 1280 x 650 the shot list scrolls in its own box and Notes stays in view below it
  await page.setViewportSize({ width: 1280, height: 650 })
  const side = page.getByRole('complementary', { name: 'Statistics and shots' })
  await expect(side.getByRole('heading', { name: 'Notes' })).toBeInViewport()
  await expect(side.getByRole('button', { name: 'Add note' })).toBeInViewport()
  expect(await side.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1)
  // the rows beyond the key values open on request
  const more = side.getByRole('button', { name: 'All statistics' })
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await expect(side.getByRole('rowheader', { name: 'Width', exact: true })).toHaveCount(0)
  await more.click()
  await expect(side.getByRole('rowheader', { name: 'Width', exact: true })).toBeVisible()
})

test('an unsure hole is amber: a tap removes its shot, a second tap or Enter counts it again', async ({ page }) => {
  test.setTimeout(detectionBudget)
  // a faint hole: the model finds it below the sure tier
  const png = await facePng(page, 'issf-10m-air-pistol', [...sixHoles, [40.5, -55.2, '#cbc8c0']])
  await setMarker(page, '4.5')
  await load(page, png)
  await expect(shotField(page)).toHaveCount(7, { timeout: 30_000 })
  const mark = unsureMark(page)
  await expect(mark).toHaveCount(1)
  await expect(mark).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page, 'Shots')).toHaveText('Shots 7 · 1 to check')
  await expect(chip(page, 'Shots')).toHaveAttribute('data-warn')
  // the amber mark and the chips pass the checks
  const { violations } = await new AxeBuilder({ page })
    .include('.detect-chips')
    .include('.target-canvas')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
  // a tap removes the shot and adds none
  await mark.click()
  await expect(shotField(page)).toHaveCount(6)
  await expect(mark).toHaveAttribute('aria-pressed', 'false')
  // a second tap counts it again
  await mark.click()
  await expect(shotField(page)).toHaveCount(7)
  // by key: Enter removes it and counts it again
  await mark.press('Enter')
  await expect(shotField(page)).toHaveCount(6)
  await mark.press('Enter')
  await expect(shotField(page)).toHaveCount(7)
  // the Shots menu says so, and ends the review: the marks go, the shots stay
  await openChip(page, 'Shots')
  await expect(menu(page)).toContainText('1 unsure hole is amber on the photo.')
  await menu(page).getByRole('button', { name: 'Checked: clear the amber marks' }).click()
  await expect(mark).toHaveCount(0)
  await expect(shotField(page)).toHaveCount(7)
  await expect(chip(page, 'Shots')).toHaveText('Shots 7')
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true })

  test('at 390 px the photo is the one action and a tap on the amber hole the one correction', async ({ page }) => {
    test.setTimeout(detectionBudget)
    const png = await facePng(page, 'issf-10m-air-pistol', [...sixHoles, [40.5, -55.2, '#cbc8c0']])
    await field(page, 'Distance', 'm').fill('10')
    await field(page, 'Distance', 'm').blur()
    await page.setViewportSize({ width: 390, height: 844 })
    // the shot list sits in the closed panels: count the shots on the sheet
    const shots = page.getByRole('button', { name: /^Group 1, shot \d+,/ })
    const { count, act } = counter()
    await act(() => load(page, png))
    await expect(shots).toHaveCount(7, { timeout: 30_000 })
    await expect(chip(page, 'Target')).toHaveText('Target 10m Air Pistol Target · detected')
    await expect(chip(page, 'Caliber')).toHaveText('Caliber 4.5 mm (.177) air · discipline')
    for (const label of ['Target', 'Caliber', 'Distance', 'Shots']) await expect(chip(page, label)).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await act(() => unsureMark(page).tap())
    await expect(shots).toHaveCount(6)
    expect(count.n).toBe(2)
    // the hole model ran, not its fallback
    await openChip(page, 'Shots')
    await expect(fellBack(page)).toHaveCount(0)
  })
})

test('the target names the caliber when it has one size, and the shots sit on the holes', async ({ page }) => {
  test.setTimeout(detectionBudget)
  const png = await facePng(page, 'issf-10m-air-pistol', sixHoles)
  // the face's event shot at the group's distance becomes the discipline
  await field(page, 'Distance', 'm').fill('10')
  await field(page, 'Distance', 'm').blur()
  const { count, act } = counter()
  await act(() => load(page, png))
  // no marker or bullet: the air pistol's one caliber class gives the hole size, no guess
  await expect(shotField(page)).toHaveCount(6, { timeout: 30_000 })
  // each chip names where its value came from
  await expect(chip(page, 'Caliber')).toHaveText('Caliber 4.5 mm (.177) air · discipline')
  await expect(chip(page, 'Target')).toHaveText('Target 10m Air Pistol Target · detected')
  await expect(scoreFace(page)).toHaveValue('issf-10m-air-pistol')
  // the recognized face and event are the same entry of the discipline list
  await expect(page.getByRole('combobox', { name: 'Discipline', exact: true })).toHaveValue('ISSF 10m Air Pistol')
  await expect(page.getByRole('combobox', { name: 'Federation', exact: true })).toHaveValue('issf')
  expect(count.n).toBe(1)
  // the shots sit where the holes were drawn: target mm, y up, the face center at 0
  const shots: [number, number][] = []
  for (const n of [1, 2, 3, 4, 5, 6])
    shots.push([
      Number(await page.getByRole('spinbutton', { name: `Shot ${n} x` }).inputValue()),
      Number(await page.getByRole('spinbutton', { name: `Shot ${n} y` }).inputValue()),
    ])
  for (const [x, y] of sixHoles)
    expect(
      shots.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < 1.5),
      `${x} ${y} in ${JSON.stringify(shots)}`,
    ).toBe(true)
  // a coordinate shows in full: the text is not wider than its field
  const clipped = await page
    .getByRole('spinbutton', { name: /^Shot \d+ [xy]$/ })
    .evaluateAll((inputs) =>
      inputs.filter((i) => i.scrollWidth > i.clientWidth).map((i) => i.getAttribute('aria-label')),
    )
  expect(clipped).toEqual([])
  // the shots table fits its box at the lowest window of the side layout and a wide one
  for (const width of [1050, 1100, 1400]) {
    await page.setViewportSize({ width, height: 900 })
    // a box not laid out yet would count as fitting
    await expect(page.locator('.shots-scroll')).toBeVisible()
    await expect
      .poll(() =>
        page.locator('.shots-scroll').evaluateAll((e) => e.filter((x) => x.scrollWidth > x.clientWidth).length),
      )
      .toBe(0)
  }
})

test('each chip opens its change menu, and Escape gives the focus back to the chip', async ({ page }) => {
  test.setTimeout(detectionBudget)
  const png = await facePng(page, 'issf-10m-air-pistol', sixHoles)
  await setMarker(page, '4.5')
  await load(page, png)
  await expect(shotField(page)).toHaveCount(6, { timeout: 30_000 })
  // the chips sit above the photo: the canvas starts below them
  const chips = await page.locator('.detect-chips').boundingBox()
  const canvas = await page.locator('.target-canvas').boundingBox()
  expect(canvas?.y).toBeGreaterThanOrEqual((chips?.y ?? 0) + (chips?.height ?? 0) - 1)
  const editors: [string, (p: Page) => Promise<void>][] = [
    ['Target', (p) => expect(faceSelect(p)).toHaveValue('issf-10m-air-pistol|10m-air-pistol')],
    ['Caliber', (p) => expect(menu(p).getByRole('textbox', { name: 'Hole size (mm)' })).toBeVisible()],
    ['Distance', (p) => expect(menu(p).getByRole('textbox', { name: 'Distance (m)' })).toBeVisible()],
    ['Shots', (p) => expect(menu(p).getByRole('button', { name: 'Detect again' })).toBeVisible()],
  ]
  for (const [label, editor] of editors) {
    await chip(page, label).click()
    await expect(menu(page)).toBeVisible()
    await editor(page)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(chip(page, label)).toBeFocused()
  }
  // nothing was changed on the way
  await expect(shotField(page)).toHaveCount(6)
})

test('a photo below the minimum quality names the problem in the Shots menu, and the run goes on', async ({ page }) => {
  test.setTimeout(detectionBudget)
  const holes: [number, number][] = [
    [61.78, 22.49],
    [-10.03, 56.87],
    [-46.75, -17.02],
  ]
  await load(page, await facePng(page, 'issf-10m-air-pistol', holes, true, true))
  await expect(page.locator('[data-detect-result]')).toBeAttached({ timeout: 30_000 })
  // the problems count as things to check
  await expect(chip(page, 'Shots')).toContainText('to check')
  await openChip(page, 'Shots')
  const notes = menu(page).locator('.quality-notes')
  await expect(notes).toContainText('The light is uneven')
  await expect(notes).toContainText('Retake in an even light')
  const { violations } = await new AxeBuilder({ page })
    .include('.detect-menu')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
})

test('a face chosen for scoring on a sheet calibrated by a line does not move the detection', async ({ page }) => {
  test.setTimeout(detectionBudget)
  const holes: [number, number][] = [
    [61.78, 22.49],
    [-10.03, 56.87],
    [-46.75, -17.02],
  ]
  // the face search on the photo added is held and cancelled, so the line sets the scale
  const { release } = await holdFaceSearch(page)
  await load(page, await facePng(page, 'issf-10m-air-pistol', holes))
  await cancelRun(page)
  await page.keyboard.press('Escape')
  release()
  // a line reference across the outer ring: 155.5 mm
  await markLine(page, '155.5', [117, 1283], 650)
  // the popover closed: its message goes with it
  await page.getByRole('button', { name: 'Calibrate', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Known length (mm)', exact: true })).toBeHidden()
  await expect(status(page)).toHaveText('')
  // the face is chosen for scoring: no ring marks, no point of aim, the origin is the photo corner
  await scoreFace(page).selectOption('issf-10m-air-pistol')
  await openChip(page, 'Caliber')
  await field(page, 'Hole size').fill('4.5')
  await field(page, 'Hole size').press('Enter')
  await page.keyboard.press('Escape')
  await openChip(page, 'Shots')
  await menu(page).getByRole('button', { name: 'Detect holes' }).click()
  await expect(shotField(page)).toHaveCount(3, { timeout: 30_000 })
})

test('no target fits: the target is a guess, and a typed black diameter sets the scale', async ({ page }) => {
  test.setTimeout(detectionBudget)
  // a black area without ring lines
  const png = await facePng(page, 'issf-10m-air-pistol', [], false)
  await load(page, png)
  await expect(page.locator('[data-detect-result]')).toBeAttached({ timeout: 30_000 })
  // a guess is amber and says so in words
  await expect(chip(page, 'Target')).toHaveAttribute('data-warn')
  await expect(chip(page, 'Target')).toContainText(/guessed|scale from the paper/)
  await openChip(page, 'Target')
  // the ranking is offered
  await expect(faceSelect(page)).toBeEnabled()
  // typed by hand: nothing is applied before the field is left or Enter is pressed
  await field(page, 'Black diameter').pressSequentially('59.5')
  await expect(field(page, 'Black diameter')).toHaveValue('59.5')
  await expect(chip(page, 'Target')).toHaveAttribute('data-warn')
  await page.keyboard.press('Enter')
  // the black area sets the scale: no guess any more
  await expect(chip(page, 'Target')).not.toHaveAttribute('data-warn')
  await expect(menu(page)).toContainText('1 reference')
})

test('a photo without any face: the paper gives the scale, taken as A4', async ({ page }) => {
  test.setTimeout(detectionBudget)
  await load(page, await blankPng(page))
  await expect(chip(page, 'Target')).toHaveText('Target none · scale from the paper (A4)', {
    timeout: 30_000,
  })
  await expect(chip(page, 'Target')).toHaveAttribute('data-warn')
  await expect(page.locator('[data-detect-result]')).toBeAttached({ timeout: 30_000 })
  // the plain photo has no holes; its quality notes may count as things to check
  await expect(chip(page, 'Shots')).toHaveText(/^Shots 0\b/)
})

test('a target search on a sheet calibrated by a line keeps the line when no target fits', async ({ page }) => {
  test.setTimeout(detectionBudget)
  // the face search on the photo added is held and cancelled, so the line sets the scale
  const { release } = await holdFaceSearch(page)
  await load(page, await blankPng(page))
  await cancelRun(page)
  await page.keyboard.press('Escape')
  release()
  await markLine(page, '100', [200, 600], 300)
  await page.keyboard.press('Escape')
  await openChip(page, 'Target')
  await menu(page).getByRole('button', { name: 'Find target' }).click()
  await expect(status(page)).toHaveText('No target found: the scale stays as calibrated.', {
    timeout: 30_000,
  })
  await expect(chip(page, 'Target')).not.toContainText('scale from the paper')
  await menu(page).getByRole('button', { name: 'Calibrate' }).click()
  await expect(page.getByRole('textbox', { name: 'Line 1 (mm)', exact: true })).toHaveValue('100')
})

// the target recognition's synthetic photos: ringed faces of no target record, whose best-ranked face matches one ring
for (const file of ['phone-light.jpg', 'scan-light.jpg']) {
  test(`a ringed face that no target fits (${file}): no target is guessed, the paper gives the scale`, async ({
    page,
  }) => {
    test.setTimeout(detectionBudget)
    await gotoHydrated(page, '/groups')
    await expect(page.getByRole('combobox', { name: 'Target sheet' })).not.toHaveValue('')
    await page.locator('.target-toolbar input[type=file]:not([capture])').setInputFiles({
      name: file,
      mimeType: 'image/jpeg',
      buffer: readFileSync(path.join(targetPhotos, file)),
    })
    await expect(chip(page, 'Target')).toHaveText('Target none · scale from the paper (A4)', {
      timeout: 30_000,
    })
    await expect(page.locator('[data-detect-result]')).toBeAttached({ timeout: 30_000 })
    await expect(status(page)).not.toContainText('The hole must be at least')
  })
}

/** A plain light photo of 800 x 600 px. */
async function blankPng(page: Page) {
  await gotoHydrated(page, '/groups')
  const blank = await page.evaluate(async () => {
    const cv = new OffscreenCanvas(800, 600)
    const g = cv.getContext('2d') as OffscreenCanvasRenderingContext2D
    g.fillStyle = '#efece3'
    g.fillRect(0, 0, 800, 600)
    const bytes = new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer())
    let s = ''
    for (const x of bytes) s += String.fromCharCode(x)
    return btoa(s)
  })
  return Buffer.from(blank, 'base64')
}

test('a photo whose target search was cancelled has no scale: the run waits for a click', async ({ page }) => {
  test.setTimeout(detectionBudget)
  const { release } = await holdFaceSearch(page)
  await load(page, await blankPng(page))
  await cancelRun(page)
  release()
  await expect(menu(page).getByRole('button', { name: 'Detect holes' })).toBeVisible()
  await page.keyboard.press('Escape')
  await layoutWithoutScale(page)
  // the chips are part of the page
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
})

/** The group panel and the photo popover of a sheet with a photo and no scale, at 1280 x 650. */
async function layoutWithoutScale(page: Page) {
  await page.setViewportSize({ width: 1280, height: 650 })
  const panel = page.getByRole('complementary', { name: 'Groups' })
  const box = async (l: ReturnType<Page['locator']>) => {
    const b = await l.boundingBox()
    if (!b) throw new Error('not shown')
    return b
  }
  // Federation, Discipline and Target span the column, each select naming its option in its title
  const name = await box(panel.getByRole('textbox', { name: 'Group name', exact: true }))
  for (const label of ['Federation', 'Discipline', 'Target']) {
    const select = panel.getByRole('combobox', { name: label, exact: true })
    expect((await box(select)).width, label).toBeGreaterThan(2 * name.width)
  }
  await expect(scoreFace(page)).toHaveAttribute('title', 'None')
  // the point of aim's x and y of one width beside the label, Set and Clear below them
  const x = await box(panel.getByLabel('Point of aim x', { exact: true }))
  const y = await box(panel.getByLabel('Point of aim y', { exact: true }))
  expect(Math.abs(x.width - y.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(x.y - y.y)).toBeLessThanOrEqual(1)
  const set = panel.getByRole('button', { name: 'Set', exact: true })
  expect((await box(set)).y).toBeGreaterThan(x.y + x.height - 1)
  // the buttons that wait for a scale say so
  for (const button of [set, page.getByRole('button', { name: 'Add shot' }).first()])
    await expect(button).toHaveAttribute('title', 'Mark a reference first (Calibrate).')
  // the photo filters show their value and reset to the photo as it is
  await toolbarPopover(page, 'Photo')
  const contrast = page.getByRole('slider', { name: 'Contrast' })
  const reset = page.getByRole('button', { name: 'Reset Contrast' })
  await expect(reset).toBeDisabled()
  await contrast.focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.filter-readout').first()).toHaveText('1.1')
  await reset.click()
  await expect(page.locator('.filter-readout').first()).toHaveText('1.0')
  await page.keyboard.press('Escape')
}

test('the sheet pans by arrow keys and zooms in at a double click, no drag needed', async ({ page }) => {
  await gotoHydrated(page, '/groups')
  const sheet = page.getByRole('application', { name: 'Target sheet' })
  const view = async () =>
    ((await sheet.getAttribute('viewBox')) ?? '').split(' ').map(Number) as [number, number, number, number]
  const [, , w0] = await view()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const [x1, y1, w1] = await view()
  expect(w1).toBeLessThan(w0)

  await sheet.focus()
  // reached by a key, the focus ring is drawn inside the box, which clips what lies outside it
  await sheet.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(sheet).toBeFocused()
  await expect(sheet).toHaveCSS('outline-offset', '-3px')
  await sheet.press('ArrowRight')
  await sheet.press('ArrowDown')
  const [x2, y2, w2] = await view()
  expect(x2).toBeGreaterThan(x1)
  expect(y2).toBeGreaterThan(y1)
  expect(w2).toBe(w1)

  await sheet.dblclick({ position: { x: 40, y: 40 } })
  const [, , w3] = await view()
  expect(w3).toBeLessThan(w2)
})

test('no rings found: the Score row says why and opens the target chip, whose target gives the score', async ({
  page,
}) => {
  test.setTimeout(detectionBudget)
  const png = await facePng(page, 'issf-10m-air-pistol', sixHoles, false)
  await setMarker(page, '4.5')
  await load(page, png)
  await expect(shotField(page)).toHaveCount(6, { timeout: 30_000 })
  const side = page.getByRole('complementary', { name: 'Statistics and shots' })
  const score = side.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Score', exact: true }) })
  await expect(score.getByRole('cell')).toHaveText('No target: no score.Target')
  // the group's size stays measured in mm
  await expect(side.getByRole('columnheader', { name: 'mm', exact: true })).toBeVisible()
  for (const label of ['ES', 'Mean radius'])
    await expect(
      side.getByRole('row').filter({ has: page.getByRole('rowheader', { name: label, exact: true }) }),
    ).toHaveText(/\d/)
  await score.getByRole('button', { name: 'Target', exact: true }).click()
  await expect(menu(page)).toBeVisible()
  await faceSelect(page).selectOption('bdmp-nr4')
  await expect(score.getByRole('cell')).toHaveText(/^\d+( \(\d+\.\d\))?$/)
})
