import { createFileRoute } from '@tanstack/react-router'
import { useMemo } from 'react'
import { BurnRateCompare, BurnRatesLead, NoCurve, PowdersByBurnRate } from '../../components/burn-rate-compare.tsx'
import { PageBar } from '../../components/page-bar.tsx'
import { useSetRows } from '../../components/use-set-rows.ts'
import { loadEnglish } from '../../i18n/lingui.ts'
import type { PowderSummary } from '../../lib/api-types.ts'
import { classifyPowder, isFitted, type UnfittedPowder } from '../../lib/burn-rate.ts'
import { sourceText, useDataSets } from '../../lib/data-sets.ts'
import { manufacturerNames } from '../../lib/manufacturers.ts'
import englishMessages from '../../locales/en/routes/powders/burn-rates.json' with { type: 'json' }
import { readCatalogue } from '../-data.ts'
import { listHead } from '../-list-route.ts'
import { searchOf } from '../-search.ts'

loadEnglish(englishMessages)

export const Route = createFileRoute('/powders/burn-rates')({
  validateSearch: searchOf('add'),
  loader: async () => {
    const c = await readCatalogue()
    const names = manufacturerNames(c.manufacturers().items)
    // the page carries names only; the overlay fetches the burn law of each powder it shows
    const all = (c.powders().items as PowderSummary[]).map((p) => ({
      c: classifyPowder(p, names),
      confidence: p.confidence,
    }))
    const options = all
      .flatMap(({ c, confidence }) => (isFitted(c) ? [{ value: c.id, label: c.label, confidence }] : []))
      .sort((a, b) => a.label.localeCompare(b.label))
    const unfitted = all.flatMap(({ c, confidence }) => (isFitted(c) ? [] : [{ ...c, confidence }]))
    return { options, unfitted }
  },
  head: () =>
    listHead(
      'Powder burn rates',
      'Dynamic vivacity curves of up to six powders, computed from fitted model parameters, not manufacturer data.',
    ),
  component: BurnRatesPage,
})

/** The powders of the data sets switched on, each named with its set's mark; the prerender has none, they join once read. */
function useSetUnfitted(): UnfittedPowder[] {
  const rows = useSetRows('powders')
  const { listed } = useDataSets()
  return useMemo(
    () =>
      rows.flatMap((p) => {
        const c = classifyPowder(p)
        // shortcut: a set powder with a fitted curve is not offered in the overlay; none has one, add it to `options` when a set ships one
        return isFitted(c) ? [] : [{ ...c, label: sourceText(c.label, p, listed) }]
      }),
    [rows, listed],
  )
}

function BurnRatesPage() {
  const { options, unfitted } = Route.useLoaderData()
  const fromSets = useSetUnfitted()
  return (
    <>
      <PageBar
        title={/*i18n*/ { id: 'page.powdersBurnRates', message: 'Powder burn rates' }}
        translated
        single
        actions={<PowdersByBurnRate />}
      />
      <BurnRatesLead />
      <BurnRateCompare options={options} />
      <NoCurve powders={[...unfitted, ...fromSets]} />
    </>
  )
}
