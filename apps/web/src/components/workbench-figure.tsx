import { Button } from '@astryxdesign/core/Button'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Maximize2 } from 'lucide-react'
import { type ComponentProps, useState } from 'react'
import dynamic from '@/platform/dynamic.tsx'
import { useTranslation } from '../i18n/language.ts'
import type { FigureView } from '../lib/figure-views.ts'
import type { SeatingPreview as Preview } from './seating-preview.tsx'
import { Loading } from './states.tsx'
import { useLoad } from './workbench-context.ts'

const SeatingPreview = dynamic(() => import('./seating-preview.tsx').then((m) => m.SeatingPreview), {
  loading: () => <Loading what="the preview" inline />,
})

/** The cartridge with the bullet seated live; edits redraw it, no simulation runs. */
export function CartridgeFigure({
  view: figureView,
  onView,
  previewKey,
  ...preview
}: {
  view: FigureView
  onView: (view: FigureView) => void
  /** The preview's key: a new cartridge or preset seats afresh. */
  previewKey: string
} & Omit<ComponentProps<typeof Preview>, 'view' | 'fullView'>) {
  const { t } = useTranslation()
  const [full, setFull] = useState(false)
  return (
    <section aria-label={t('Cartridge figure')} className="cartridge-figure">
      <div className="figure-view">
        <div className="figure-head">
          <SegmentedControl
            size="sm"
            layout="fill"
            label={t('Cartridge figure view')}
            value={figureView}
            onChange={(v) => onView(v as FigureView)}
          >
            <SegmentedControlItem value="cartridge" label={t('Cartridge')} />
            <SegmentedControlItem value="chamber" label={t('Chamber')} />
            <SegmentedControlItem value="combined" label={t('Combined')} />
          </SegmentedControl>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            label={t('Full view')}
            tooltip={t('Full view')}
            icon={<Maximize2 size={16} aria-hidden="true" />}
            onClick={() => setFull(true)}
          />
        </div>
        <div className="figure-panel">
          <SeatingPreview
            key={previewKey}
            view={figureView}
            fullView={{ opened: full, onClose: () => setFull(false) }}
            {...preview}
          />
        </div>
      </div>
    </section>
  )
}

/** Where the cartridge figure moves in a low desktop window; the one figure of the inputs is drawn here, so its seating stays. */
export function FigureTab() {
  const { setFigureTab } = useLoad()
  return <div ref={setFigureTab} className="figure-tab" />
}
