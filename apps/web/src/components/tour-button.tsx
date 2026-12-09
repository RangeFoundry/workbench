import { Button, Indicator, Tooltip } from '@mantine/core'
import type { Config, Driver } from 'driver.js'
import { Signpost } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import type { Translator } from '../i18n/translate.ts'
import { tipEvents } from '../lib/theme.ts'
import { markTourSeen, type TourPage, tourSeen, tours } from '../lib/tours.ts'
import { focusBack } from './focus-back.ts'

/** The short tour of `page`: whether the viewer has opened it, and its start; focus returns to `button`'s element. */
export function useTour(page: TourPage) {
  const { t } = useTranslation()
  const button = useRef<HTMLButtonElement>(null)
  // read after mount: the static page has no storage
  const [seen, setSeen] = useState(true)
  useEffect(() => setSeen(tourSeen(page)), [page])
  /** The open tour and its texts in a language: a language switch words the shown step again. */
  const open = useRef<{ driver: Driver; config: (t: Translator['t']) => Config }>(null)
  useEffect(() => {
    const tour = open.current
    if (!tour?.driver.isActive()) return
    tour.driver.setConfig(tour.config(t))
    tour.driver.moveTo(tour.driver.getActiveIndex() ?? 0)
  }, [t])

  async function start() {
    // a plain import() on first use keeps the library out of the route's initial weight
    const [{ driver }, { keepBelowTopBar }] = await Promise.all([
      import('driver.js'),
      import('./tour-placement.ts'),
      import('driver.js/dist/driver.css'),
    ])
    // a step whose element is not shown (another layout, a closed tab) is left out
    const shown = tours[page].flatMap((s) => {
      const element = [...document.querySelectorAll(s.target)].find(
        (e) => e.getClientRects().length > 0,
      )
      return element ? [{ element, s }] : []
    })
    if (shown.length === 0) return
    markTourSeen(page)
    setSeen(true)
    const config = (t: Translator['t']): Config => ({
      steps: shown.map(({ element, s }) => ({
        element,
        popover: { title: t(s.title), description: t(s.text) },
      })),
      popoverClass: 'tour-popover',
      animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      showProgress: true,
      progressText: t('Step {current} of {total}', {
        current: '{{current}}',
        total: '{{total}}',
      }),
      nextBtnText: t('Next'),
      prevBtnText: t('Back'),
      doneBtnText: t('Done'),
      closeBtnLabel: t('Close the tour'),
      onPopoverRender: (p) => {
        keepBelowTopBar(p.wrapper)
        p.wrapper.setAttribute('aria-modal', 'true')
        // the glyph is not the button's name: only the label is read
        const glyph = document.createElement('span')
        glyph.setAttribute('aria-hidden', 'true')
        glyph.textContent = p.closeButton.textContent
        p.closeButton.replaceChildren(glyph)
      },
      // below 75em the button sat in the closed Page actions panel: its toggle takes focus
      onDestroyed: () => focusBack(button.current, '.page-bar .page-bar-toggle'),
    })
    open.current = { driver: driver(config(t)), config }
    open.current.driver.drive()
  }
  return { seen, start, button }
}

/** Starts the short tour of `page`; a dot marks it until the viewer has opened it once. */
export function TourButton({ page }: { page: TourPage }) {
  const { t } = useTranslation()
  const { seen, start, button } = useTour(page)
  return (
    <Indicator disabled={seen} size={8} offset={4}>
      <Tooltip label={t('Tour of this page')} events={tipEvents}>
        <Button
          ref={button}
          variant="default"
          className="bar-icon"
          leftSection={<Signpost size={18} aria-hidden="true" />}
          onClick={start}
        >
          {t('Tour')}
        </Button>
      </Tooltip>
    </Indicator>
  )
}
