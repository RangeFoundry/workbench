import { useLingui } from '@lingui/react'
import { Badge, Tooltip } from '@mantine/core'
import type { ReactNode } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import { tipEvents } from '../lib/theme.ts'
import englishMessages from '../locales/en/components/standard-badge.json' with { type: 'json' }

loadEnglish(englishMessages)

/** The standard as text in an outlined badge, its plain name on hover and for screen readers; the color (`--standard-cip`) only repeats it. */
export function StandardBadge({ label }: { label: string }) {
  const { i18n } = useLingui()
  const tone = label === 'CIP' ? 'cip' : 'other'
  const name =
    label === 'CIP'
      ? i18n._({
          id: 'standardBadge.cip',
          message: 'CIP: the permanent international commission for the proof of small arms',
        })
      : undefined
  const badge = (
    <Badge
      component="span"
      variant="outline"
      tt="none"
      color={`var(--standard-${tone}, var(--ink))`}
      className="standard-badge"
    >
      <span aria-hidden={name ? true : undefined}>{label}</span>
      {name && <span className="visually-hidden">{name}</span>}
    </Badge>
  )
  return name ? (
    <Tooltip label={name} events={tipEvents}>
      {badge}
    </Tooltip>
  ) : (
    badge
  )
}

/** A record fact as a quiet badge: line, caliber, product number, the gap mark. */
export function MutedBadge({
  className,
  children,
}: {
  className?: string | undefined
  children: ReactNode
}) {
  return (
    <Badge component="span" variant="light" size="sm" color="gray" tt="none" className={className}>
      {children}
    </Badge>
  )
}

/** The mark of a cartridge record without values (no dimensions, no pressures), as the record pages' badges. */
export function GapBadge() {
  const { i18n } = useLingui()
  return (
    <MutedBadge className="gap-badge">
      {i18n._({ id: 'standardBadge.gap', message: 'Gap' })}
    </MutedBadge>
  )
}
