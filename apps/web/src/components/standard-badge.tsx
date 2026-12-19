import { Badge } from '@astryxdesign/core/Badge'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { useLingui } from '@lingui/react'
import type { ReactNode } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/standard-badge.json' with { type: 'json' }

loadEnglish(englishMessages)

/** The standard as text in an Astryx badge, its plain name on hover and for screen readers. */
export function StandardBadge({ label }: { label: string }) {
  const { i18n } = useLingui()
  const name =
    label === 'CIP'
      ? i18n._({
          id: 'standardBadge.cip',
          message: 'CIP: the permanent international commission for the proof of small arms',
        })
      : undefined
  const badge = (
    <span className="standard-badge">
      <Badge
        variant={label === 'CIP' ? 'info' : 'neutral'}
        label={
          <>
            <span aria-hidden={name ? true : undefined}>{label}</span>
            {name && <span className="visually-hidden">{name}</span>}
          </>
        }
      />
    </span>
  )
  return name ? <Tooltip content={name}>{badge}</Tooltip> : badge
}

/** A record fact as a quiet Astryx badge: line, caliber, product number, the gap mark. */
export function MutedBadge({ className, children }: { className?: string | undefined; children: ReactNode }) {
  return (
    <span className={className}>
      <Badge variant="neutral" label={children} />
    </span>
  )
}

/** The mark of a cartridge record without values (no dimensions, no pressures), as the record pages' badges. */
export function GapBadge() {
  const { i18n } = useLingui()
  return <MutedBadge className="gap-badge">{i18n._({ id: 'standardBadge.gap', message: 'Gap' })}</MutedBadge>
}
