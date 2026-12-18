import { useLingui } from '@lingui/react'
import { Anchor, Tooltip } from '@mantine/core'
import dark from '@rangefoundry/brand/workbench/workbench-dark.svg'
import light from '@rangefoundry/brand/workbench/workbench-light.svg'
import { useId } from 'react'
import Image from '@/platform/image.tsx'
import Link from '@/platform/link.tsx'
import { loadEnglish } from '../i18n/lingui.ts'
import { alphaNote } from '../lib/alpha.ts'
import alphaEnglish from '../locales/en/lib/alpha.json' with { type: 'json' }

loadEnglish(alphaEnglish)

const name = 'RangeFoundry Workbench'

/** The theme's wordmark picked by CSS before hydration as in `ThemeSwitch`, the alpha tag beside it (shell.css); `full` shows the whole wordmark, else its mark. */
export function Brand({ full }: { full?: boolean }) {
  const note = useId()
  const { i18n } = useLingui()
  return (
    <>
      <Tooltip label={i18n._(alphaNote)} position="bottom-start" transitionProps={{ duration: 0 }}>
        <Anchor
          component={Link}
          href="/"
          display="flex"
          className={full ? 'brand brand-full' : 'brand'}
          aria-describedby={note}
        >
          <Image src={light} alt={name} width={113} height={40} className="mantine-dark-hidden" />
          <Image src={dark} alt={name} width={113} height={40} className="mantine-light-hidden" />
          <span className="alpha-badge">Alpha</span>
        </Anchor>
      </Tooltip>
      {/* the tooltip renders only while open: screen readers get the note from here */}
      <span id={note} className="visually-hidden">
        {i18n._(alphaNote)}
      </span>
    </>
  )
}
