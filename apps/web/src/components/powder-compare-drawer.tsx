import { Button, Drawer } from '@mantine/core'
import { useState } from 'react'
import dynamic from '@/platform/dynamic.tsx'
import { useTranslation } from '../i18n/language.ts'
import { controlSize } from '../lib/theme.ts'
import { Loading } from './states.tsx'
import { useLoad, useResult } from './workbench-context.ts'

const PowderCompare = dynamic(() => import('./powder-compare.tsx').then((m) => m.PowderCompare), {
  loading: () => <Loading what="the powder comparison" tab />,
})

/** The Powder card's comparison of other powders in this load, in a side panel; mounted at its first opening and kept, so its rows stay while it is closed. */
export function PowderCompareDrawer() {
  const { t } = useTranslation()
  const { powderTab, system } = useLoad()
  const { ok } = useResult()
  const [opened, setOpened] = useState(false)
  const [seen, setSeen] = useState(false)
  return (
    <div className="powder-compare-open wide">
      <Button
        variant="default"
        size={controlSize.row.button}
        onClick={() => {
          setOpened(true)
          setSeen(true)
        }}
      >
        {t('Compare powders…')}
      </Button>
      <Drawer.Root opened={opened} onClose={() => setOpened(false)} position="right" size="xl" keepMounted={seen}>
        <Drawer.Overlay />
        <Drawer.Content className="step-panel">
          {/* a div: a second <header> beside the site header would be another banner landmark */}
          <Drawer.Header component="div">
            <Drawer.Title>{t('Powders')}</Drawer.Title>
            <Drawer.CloseButton aria-label={t('Close the compare')} />
          </Drawer.Header>
          <Drawer.Body>
            {ok ? (
              seen && <PowderCompare key={powderTab.key} system={system} />
            ) : (
              <p className="prompt empty-state">{t('Run the simulation to see the powder comparison.')}</p>
            )}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Root>
    </div>
  )
}
