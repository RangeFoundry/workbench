import { useLingui } from '@lingui/react'
import { Anchor } from '@mantine/core'
import type { Provenance } from '@rangefoundry/schema'
import { type ReactNode, useEffect, useState } from 'react'
import Link from '@/platform/link.tsx'
import { useAddress } from '@/platform/page-host.tsx'
import { loadEnglish } from '../i18n/lingui.ts'
import { listHref } from '../lib/list-return.ts'
import { databaseTabs } from '../lib/sections.ts'
import { type LinguiWording, sayLingui } from '../lib/wording.ts'
import englishMessages from '../locales/en/components/record-page.json' with { type: 'json' }
import sectionsEnglish from '../locales/en/lib/sections.json' with { type: 'json' }
import { PageBar } from './page-bar.tsx'
import { Panel } from './panel.tsx'
import { RecordActions, ShotGroupsButton, UseInWorkbench } from './record-actions.tsx'
import { provenanceKinds, Sources } from './sources.tsx'
import { MutedBadge } from './standard-badge.tsx'
import { routeOf } from './use-route.ts'

loadEnglish(englishMessages, sectionsEnglish)

/** "← Bullets": back to the record's list with the search it last had in this tab. */
function BackToList() {
  const { i18n } = useLingui()
  const [list, setList] = useState<{
    href: string
    label: (typeof databaseTabs)[number]['label']
  }>()
  const address = useAddress()
  // read after mounting: the prerendered page knows no search
  useEffect(() => {
    const route = routeOf(address.pathname())
    const tab = databaseTabs.find((x) => route.startsWith(`${x.href}/`))
    setList(tab && { href: listHref(tab.href), label: tab.label })
  }, [address])
  if (!list) return null
  const { href } = list
  return (
    <Anchor component={Link} href={href} size="sm" className="record-back screen-only">
      {i18n._({
        id: 'recordPage.backTo',
        message: '← {list}',
        values: { list: i18n._(list.label) },
      })}
    </Anchor>
  )
}

/** From 62em a fixed grid of figure, values and the side column over the sources; on a phone one column in document order. */
export function RecordPage({
  title,
  short,
  badges,
  className,
  compare,
  badgeNodes,
  workbench,
  groups,
  design,
  more,
  strip,
  figure,
  values,
  side,
  provenance,
  kind,
  sourceFacts,
  mark,
  credit,
  warnings = [],
}: {
  title: string
  /** The title on a phone, where the bar has room for the name alone (`PageBar`). */
  short?: string | undefined
  /** Facts beside the title (line, caliber, product number), not repeated in the tables. */
  badges: LinguiWording[]
  /** A layout of the grid, such as `record-chart` (powder) or `cartridge-record`. */
  className?: string
  /** "Compare" link. */
  compare?: string | undefined
  /** The badges as drawn in the bar, where they are more than text (the cartridge record's notes on hover); `badges` stays the line below 75em. */
  badgeNodes?: ReactNode
  /** A line under the bar, over the grid (the cartridge record's pressures). */
  strip?: ReactNode
  /** "Use in workbench" link. */
  workbench?: string | undefined
  /** "Open in shot groups" link. */
  groups?: string | undefined
  /** "Open in designer" link. */
  design?: string | undefined
  /** More links after Compare (the powder's Tune from strings). */
  more?: ReactNode
  /** The figure section; a record whose values carry their own figures (the cartridge's) has none. */
  figure?: ReactNode
  /** The values section: the record's table. */
  values: ReactNode
  /** The side column: coefficients, notes. */
  side?: ReactNode | undefined
  /** Absent on a record of basic fields only: no sources section. */
  provenance?: Provenance | undefined
  /** The record kind (`powders`), whose field labels name the fields a source covers. */
  kind?: string | undefined
  /** Over the sources table: facts of the record's standard (the cartridge record's table, date, country and method). */
  sourceFacts?: ReactNode
  /** The record's source mark (`SourceMark`), first beside the title. */
  mark?: ReactNode
  /** A line under the bar that credits the record's data set (`SetCredit`). */
  credit?: ReactNode
  /** Plausibility warnings of a data set's record (`checkBullet`, `checkPowder`), in English as the check writes them. */
  warnings?: readonly string[]
}) {
  const { i18n } = useLingui()
  const facts = badges.map((b) => sayLingui(i18n, b))
  return (
    <div className={`record record-frame${className ? ` ${className}` : ''}`}>
      <BackToList />
      <PageBar
        title={title}
        short={short}
        after={
          <>
            {mark}
            {badgeNodes ??
              facts.map((b, i) => (
                // oxlint-disable-next-line react/no-array-index-key -- two facts can read the same
                <MutedBadge key={i} className="record-badge">
                  {b}
                </MutedBadge>
              ))}
          </>
        }
        actions={
          <RecordActions
            compare={compare}
            workbench={workbench}
            groups={groups}
            design={design}
            more={more}
            tour
          />
        }
      />
      {/* below 75em the bar has no room beside the title: the same facts as a line under it */}
      {facts.length > 0 && (
        <p className="record-facts">
          {facts.map((b, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- two facts can read the same
            <span key={i}>{i < facts.length - 1 ? `${b} · ` : b}</span>
          ))}
        </p>
      )}
      {/* below 75em the bar keeps its actions behind Page actions: the primary one stays in view */}
      {(workbench || groups) && (
        <div className="record-phone-action">
          {workbench && <UseInWorkbench href={workbench} />}
          {groups && <ShotGroupsButton href={groups} />}
        </div>
      )}
      {credit}
      {strip}
      <div className="record-grid">
        {figure && <div className="record-figure">{figure}</div>}
        <div className="record-values">{values}</div>
        {side && <div className="record-side">{side}</div>}
        {warnings.length > 0 && (
          <Panel
            id="record-warnings"
            title={i18n._({ id: 'recordPage.warnings', message: 'Plausibility warnings' })}
            className="record-warnings"
          >
            <p>
              {i18n._({
                id: 'recordPage.warningsLead',
                message:
                  'Values of the source that look implausible, kept as the source gives them:',
              })}
            </p>
            <ul>
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Panel>
        )}
        {provenance && (
          <Panel
            id="record-sources"
            title={i18n._({
              id: 'recordPage.sources',
              message: 'Sources ({kind})',
              values: { kind: i18n._(provenanceKinds[provenance.kind]) },
            })}
            className="record-sources"
          >
            {sourceFacts}
            <Sources provenance={provenance} kind={kind} />
          </Panel>
        )}
      </div>
    </div>
  )
}
