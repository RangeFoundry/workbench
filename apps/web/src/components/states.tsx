import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState as AstryxEmptyState } from '@astryxdesign/core/EmptyState'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { FunnelX, Info, OctagonExclamationPoint, TriangleExclamationPoint } from 'lucide-react'
import type { ReactNode } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/states.json' with { type: 'json' }

loadEnglish(englishMessages)

/** The one empty state of the app: nothing to show yet, and the action that adds it. */
export function EmptyNote({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode | undefined
}) {
  const descText = typeof description === 'string' ? description : undefined
  return (
    <div style={{ marginBlock: 'var(--space-xs)' }}>
      <AstryxEmptyState
        icon={icon}
        title={typeof title === 'string' ? title : String(title)}
        {...(descText !== undefined && { description: descText })}
        isCompact
      />
      {typeof description !== 'string' && description}
      {action}
    </div>
  )
}

/** A whole sentence each, as the word order of a language is its own; a new `what` gets its line here. */
const loadingLines = {
  bullets: /*i18n*/ { id: 'states.loading.bullets', message: 'Loading bullets' },
  cartridges: /*i18n*/ { id: 'states.loading.cartridges', message: 'Loading cartridges' },
  powders: /*i18n*/ { id: 'states.loading.powders', message: 'Loading powders' },
  cases: /*i18n*/ { id: 'states.loading.cases', message: 'Loading brass' },
  primers: /*i18n*/ { id: 'states.loading.primers', message: 'Loading primers' },
  disciplines: /*i18n*/ { id: 'states.loading.disciplines', message: 'Loading disciplines' },
  federations: /*i18n*/ { id: 'states.loading.federations', message: 'Loading federations' },
  firearms: /*i18n*/ { id: 'states.loading.firearms', message: 'Loading firearms' },
  'target faces': /*i18n*/ { id: 'states.loading.targetFaces', message: 'Loading targets' },
  bullet: /*i18n*/ { id: 'states.loading.bullet', message: 'Loading bullet' },
  cartridge: /*i18n*/ { id: 'states.loading.cartridge', message: 'Loading cartridge' },
  case: /*i18n*/ { id: 'states.loading.case', message: 'Loading the brass record' },
  discipline: /*i18n*/ { id: 'states.loading.discipline', message: 'Loading discipline' },
  federation: /*i18n*/ { id: 'states.loading.federation', message: 'Loading federation' },
  powder: /*i18n*/ { id: 'states.loading.powder', message: 'Loading powder' },
  primer: /*i18n*/ { id: 'states.loading.primer', message: 'Loading primer' },
  'target face': /*i18n*/ { id: 'states.loading.targetFace', message: 'Loading target' },
  curves: /*i18n*/ { id: 'states.loading.curves', message: 'Loading curves' },
  manufacturers: /*i18n*/ { id: 'states.loading.manufacturers', message: 'Loading manufacturers' },
  'the bullet record': /*i18n*/ {
    id: 'states.loading.theBulletRecord',
    message: 'Loading the bullet record',
  },
  'the cartridge record': /*i18n*/ {
    id: 'states.loading.theCartridgeRecord',
    message: 'Loading the cartridge record',
  },
  'the cases': /*i18n*/ { id: 'states.loading.theCases', message: 'Loading the brass' },
  'the designer': /*i18n*/ { id: 'states.loading.theDesigner', message: 'Loading the designer' },
  'the measurements': /*i18n*/ {
    id: 'states.loading.theMeasurements',
    message: 'Loading the measurements',
  },
  'the powder comparison': /*i18n*/ {
    id: 'states.loading.thePowderComparison',
    message: 'Loading the powder comparison',
  },
  'the preview': /*i18n*/ { id: 'states.loading.thePreview', message: 'Loading the preview' },
  'the settings': /*i18n*/ { id: 'states.loading.theSettings', message: 'Loading the settings' },
  'the shot groups': /*i18n*/ {
    id: 'states.loading.theShotGroups',
    message: 'Loading the shot groups',
  },
  'the trajectory': /*i18n*/ {
    id: 'states.loading.theTrajectory',
    message: 'Loading the trajectory',
  },
  'the truing': /*i18n*/ { id: 'states.loading.theTruing', message: 'Loading the truing' },
  'the unit settings': /*i18n*/ {
    id: 'states.loading.theUnitSettings',
    message: 'Loading the unit settings',
  },
  'the workbench defaults': /*i18n*/ {
    id: 'states.loading.theWorkbenchDefaults',
    message: 'Loading the workbench defaults',
  },
  'your data': /*i18n*/ { id: 'states.loading.yourData', message: 'Loading your data' },
} as const

/** What can load: a key of `loadingLines`. */
export type Loadable = keyof typeof loadingLines

/** `inline` is a bare line without skeleton and status role, for a place that must not change height. */
export function Loading({
  what,
  rows = 3,
  inline = false,
  tab = false,
}: {
  what: Loadable
  rows?: number | undefined
  inline?: boolean
  tab?: boolean
}) {
  const { i18n } = useLingui()
  const line = i18n._(loadingLines[what])
  if (tab)
    return (
      <p role="status" className="loading-line">
        {line}
      </p>
    )
  if (inline) return <p>{line}</p>
  return (
    <div role="status">
      <Text type="supporting" color="secondary">
        {line}…
      </Text>
      <div aria-hidden="true" style={{ marginTop: 'var(--space-xs)' }}>
        <VStack gap={2}>
          {Array.from({ length: rows }, (_, k) => (
            <Skeleton key={k} height={28} />
          ))}
        </VStack>
      </div>
    </div>
  )
}

/** How serious a message is: a note, something to check, or something that failed. */
export type Severity = 'info' | 'warning' | 'error'

/** One entry of a `MessageSlot`. */
export interface MessageEntry {
  severity: Severity
  text: ReactNode
}

const severities = {
  info: { word: /*i18n*/ { id: 'states.note', message: 'Note' }, Icon: Info },
  warning: {
    word: /*i18n*/ { id: 'states.warning', message: 'Warning' },
    Icon: TriangleExclamationPoint,
  },
  error: {
    word: /*i18n*/ { id: 'states.error', message: 'Error' },
    Icon: OctagonExclamationPoint,
  },
} as const

/** Icon, the severity's word and the text inside an Astryx Banner; errors announce as alert, others as status. */
export function Message({
  severity,
  title,
  children,
  onRetry,
  compact = false,
  announce = true,
}: {
  severity: Severity
  title?: string | undefined
  children?: ReactNode
  onRetry?: (() => void) | undefined
  compact?: boolean | undefined
  announce?: boolean | undefined
}) {
  const { i18n } = useLingui()
  const { word, Icon } = severities[severity]
  const label = <span className="message-label">{i18n._(word)}:</span>
  const bannerTitle = title ? (
    <>
      {label} {title}
    </>
  ) : (
    <>
      {label}
      {children ? ' ' : null}
      {children}
    </>
  )
  return (
    <div
      className="message"
      data-severity={severity}
      role={announce ? (severity === 'error' ? 'alert' : 'status') : 'note'}
      style={compact ? undefined : { marginBlock: 'var(--space-xs)' }}
    >
      <Banner
        status={severity}
        icon={<Icon size={18} aria-hidden="true" />}
        title={bannerTitle}
        description={title ? children : undefined}
        collapsible={false}
        endContent={
          onRetry ? (
            <Button
              size="sm"
              variant="secondary"
              label={i18n._({ id: 'states.retry', message: 'Retry' })}
              onClick={onRetry}
            />
          ) : undefined
        }
      />
    </div>
  )
}

/** As high as one message at least and as its messages at most; stays mounted as a polite live region. */
export function MessageSlot({ label, messages }: { label: string; messages: readonly MessageEntry[] }) {
  return (
    <fieldset className="message-slot" aria-label={label} aria-live="polite" data-count={messages.length}>
      {messages.map((m, k) => (
        // oxlint-disable-next-line react/no-array-index-key -- messages have no identity
        <Message key={k} severity={m.severity} compact announce={false}>
          {m.text}
        </Message>
      ))}
    </fieldset>
  )
}

/** `color` orange marks a warning that is no failure. */
export function ErrorNote({
  title,
  children,
  onRetry,
  color = 'red',
}: {
  title?: string
  children?: ReactNode
  onRetry?: () => void
  color?: 'red' | 'orange'
}) {
  return (
    <Message severity={color === 'red' ? 'error' : 'warning'} title={title} onRetry={onRetry}>
      {children}
    </Message>
  )
}

const unavailableLines = {
  Bullet: /*i18n*/ {
    id: 'states.unavailable.bullet',
    message: 'Bullet data is unavailable right now.',
  },
  Cartridge: /*i18n*/ {
    id: 'states.unavailable.cartridge',
    message: 'Cartridge data is unavailable right now.',
  },
  Case: /*i18n*/ { id: 'states.unavailable.case', message: 'Brass data is unavailable right now.' },
  Discipline: /*i18n*/ {
    id: 'states.unavailable.discipline',
    message: 'Discipline data is unavailable right now.',
  },
  'Event type': /*i18n*/ {
    id: 'states.unavailable.eventType',
    message: 'Event type data is unavailable right now.',
  },
  Federation: /*i18n*/ {
    id: 'states.unavailable.federation',
    message: 'Federation data is unavailable right now.',
  },
  Powder: /*i18n*/ {
    id: 'states.unavailable.powder',
    message: 'Powder data is unavailable right now.',
  },
  Primer: /*i18n*/ {
    id: 'states.unavailable.primer',
    message: 'Primer data is unavailable right now.',
  },
  'Target face': /*i18n*/ {
    id: 'states.unavailable.targetFace',
    message: 'Target data is unavailable right now.',
  },
} as const

export type DataKind = keyof typeof unavailableLines

export function DataError({ what, retry }: { what: DataKind; retry: () => void }) {
  const { i18n } = useLingui()
  return (
    <ErrorNote title={i18n._(unavailableLines[what])} onRetry={retry}>
      {i18n._({
        id: 'states.dataError',
        message: 'The data file could not be loaded. Check the connection and retry.',
      })}
    </ErrorNote>
  )
}

const noMatchLines = {
  bullets: /*i18n*/ { id: 'states.noMatch.bullets', message: 'No bullets match these filters.' },
  cartridges: /*i18n*/ {
    id: 'states.noMatch.cartridges',
    message: 'No cartridges match these filters.',
  },
  cases: /*i18n*/ { id: 'states.noMatch.cases', message: 'No brass matches these filters.' },
  disciplines: /*i18n*/ {
    id: 'states.noMatch.disciplines',
    message: 'No disciplines match these filters.',
  },
  federations: /*i18n*/ {
    id: 'states.noMatch.federations',
    message: 'No federations match these filters.',
  },
  firearms: /*i18n*/ { id: 'states.noMatch.firearms', message: 'No firearms match these filters.' },
  'log entries': /*i18n*/ {
    id: 'states.noMatch.logEntries',
    message: 'No entries match these filters.',
  },
  powders: /*i18n*/ { id: 'states.noMatch.powders', message: 'No powders match these filters.' },
  primers: /*i18n*/ { id: 'states.noMatch.primers', message: 'No primers match these filters.' },
  'target faces': /*i18n*/ {
    id: 'states.noMatch.targetFaces',
    message: 'No targets match these filters.',
  },
} as const

const noneLines: Partial<Record<keyof typeof noMatchLines, MessageDescriptor>> = {
  primers: /*i18n*/ { id: 'states.none.primers', message: 'The catalogue has no primers yet.' },
}

export function EmptyList({
  noun,
  filters,
  onClear,
}: {
  noun: keyof typeof noMatchLines
  filters?: string
  onClear?: () => void
}) {
  const { i18n } = useLingui()
  return (
    <EmptyNote
      icon={<FunnelX size={24} aria-hidden="true" />}
      title={i18n._((!filters && noneLines[noun]) || noMatchLines[noun])}
      description={filters}
      action={
        onClear &&
        filters && (
          <Button
            variant="secondary"
            size="sm"
            label={i18n._({ id: 'states.clearFilters', message: 'Clear filters' })}
            onClick={onClear}
          />
        )
      }
    />
  )
}
