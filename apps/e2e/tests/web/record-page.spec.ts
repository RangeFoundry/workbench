import { expect, type Page, type Request, test } from '@playwright/test'
import { based, gotoHydrated } from './nav.ts'

/** The exported file holds the head tags and a loading state, and the page renders from its data file in the browser; one record of each kind, all in the export's sample. */
const records: {
  route: string
  data: string
  id: string
  name: string
  title: string
  description: string
  /** What the browser draws from the data files, for a kind that has a drawing. */
  drawn?: string
}[] = [
  {
    route: 'cartridges',
    data: 'cartridges',
    id: '308-win',
    name: '308 Win.',
    title: '308 Win. dimensions and pressures',
    description: 'CIP dimensions and maximum pressures of 308 Win., with sources.',
    drawn: 'main figure.drawing-figure',
  },
  {
    route: 'bullets',
    data: 'bullets',
    id: 'fixture-bullet-168',
    name: 'Fixture Bullets 30 Cal 168 gr HPBT Fixture',
    title: 'Fixture Bullets 30 Cal 168 gr HPBT Fixture',
    description:
      'Drawing, diameter, mass and ballistic coefficients of the Fixture Bullets 30 Cal 168 gr HPBT Fixture, with sources.',
    drawn: 'main figure.drawing-figure',
  },
  {
    route: 'powders',
    data: 'powders',
    id: 'fixture-powder-fp40',
    name: 'Fixture Powder Co. FP40',
    title: 'Fixture Powder Co. FP40',
    description: 'Recorded properties of Fixture Powder Co. FP40, with sources.',
  },
  {
    route: 'targets',
    data: 'target-faces',
    id: 'issf-25m-precision-50m-pistol',
    name: '25m Precision and 50m Pistol Target',
    title: '25m Precision and 50m Pistol Target',
    description:
      'Ring diameters, black area and the disciplines shot on 25m Precision and 50m Pistol Target, with sources.',
    drawn: 'main svg.target-face-drawing',
  },
  {
    route: 'disciplines',
    data: 'disciplines',
    id: 'dsb-25m-pistole-revolver',
    name: '25 m Pistole/Revolver',
    title: '25 m Pistole/Revolver',
    description:
      'Distance, caliber classes and the targets of 25 m Pistole/Revolver, with its rule book.',
    drawn: 'main svg.target-face-drawing',
  },
  {
    route: 'federations',
    data: 'federations',
    id: 'dsb',
    name: 'Deutscher Schützenbund e.V.',
    title: 'Deutscher Schützenbund e.V.',
    description:
      'The rule books of Deutscher Schützenbund e.V., its disciplines and the targets they use.',
    drawn: 'main svg.target-face-drawing',
  },
]

/** The Sources panel every record page has: there once the record is read and drawn. */
const loaded = (page: Page) => page.getByRole('heading', { level: 2, name: /^Sources/ })

/** The record page once its data files are read: its panels and, where it has one, its drawing. */
async function expectLoaded(page: Page, r: (typeof records)[number]) {
  await expect(loaded(page)).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: r.name })).toBeVisible()
  if (r.drawn) await expect(page.locator(r.drawn).first()).toBeVisible()
}

for (const r of records) {
  const path = `/${r.route}/${r.id}/`
  const file = `/api/${r.data}/${r.id}.json`

  test.describe(r.route, () => {
    test("the exported file carries the record's own head tags and nothing of its content", async ({
      request,
    }) => {
      const html = await (await request.get(`.${path}`)).text()
      const head = html.slice(0, html.indexOf('</head>'))
      expect(head).toContain(`<title>${r.title}`)
      for (const tag of [
        `<meta name="description" content="${r.description}"/>`,
        `<meta property="og:title" content="${r.title}"/>`,
        `<meta property="og:description" content="${r.description}"/>`,
        `<meta name="twitter:title" content="${r.title}"/>`,
        `<meta name="twitter:description" content="${r.description}"/>`,
      ])
        expect(head).toContain(tag)
      expect(html).toContain('<h1')
      expect(html).not.toContain('id="record-sources"')
    })

    test('a record whose data file is gone shows the not-found message', async ({ page }) => {
      await page.route(`**${file}`, (route) => route.fulfill({ status: 404 }))
      await page.goto(`.${path}`)
      await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
      await expect(page.getByText('Nothing at this address')).toBeVisible()
      await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(1)
    })

    test.describe('offline', () => {
      test.use({ serviceWorkers: 'allow' })
      test('a visited record opens again offline, drawn from its stored data files', async ({
        page,
        context,
      }) => {
        // every data file the page reads besides the catalogue index, which the worker precaches
        const read = new Set<string>()
        let reading = 0
        let lastRead = Date.now()
        const isData = (url: string) => new URL(url).pathname.includes('/api/')
        page.on('request', (req) => {
          const { pathname } = new URL(req.url())
          if (!isData(req.url())) return
          reading++
          if (!pathname.includes('/catalogue/')) read.add(pathname)
        })
        const readDone = (req: Request) => {
          if (!isData(req.url())) return
          reading--
          lastRead = Date.now()
        }
        page.on('requestfinished', readDone)
        page.on('requestfailed', readDone)
        await gotoHydrated(page, path)
        await expectLoaded(page, r)
        expect(read).toContain(based(file))
        // the first visit's data files and scripts are stored; the worker answers the page with its precached shell
        await page.evaluate(async () => {
          await navigator.serviceWorker.ready
        })
        // once the worker is ready the page reads its record again (`__root.tsx`), with files its prerendered view never fetched, such as the manufacturer's
        lastRead = Date.now()
        const quiet = () => reading === 0 && Date.now() - lastRead > 500
        const missing = (files: string[]) =>
          page.evaluate(async (files) => {
            const scripts = performance
              .getEntriesByType('resource')
              .map((entry) => entry.name)
              .filter((url) => url.includes('/assets/') && url.endsWith('.js'))
            const urls = [...files, ...scripts]
            const found = await Promise.all(urls.map((u) => caches.match(u)))
            return urls.filter((_, i) => !found[i])
          }, files)
        await expect
          .poll(async () => (quiet() ? missing([...read]) : ['still reading']))
          .toEqual([])
        await context.setOffline(true)
        await page.reload()
        await expectLoaded(page, r)
        await context.setOffline(false)
      })
    })
  })
}
