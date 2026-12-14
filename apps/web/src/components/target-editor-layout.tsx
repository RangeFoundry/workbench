import type { I18n, MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { Button, Stack, Tabs } from '@mantine/core'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useState } from 'react'
import { loadEnglish, ungrouped } from '../i18n/lingui.ts'
import { keyReadouts } from '../lib/group-readouts.ts'
import { groupAttach } from '../lib/ladder-records.ts'
import { shortcutLabel } from '../lib/shortcuts.ts'
import { groupColour } from '../lib/target-editor.ts'
import { controlSize } from '../lib/theme.ts'
import englishMessages from '../locales/en/components/target-editor-layout.json' with { type: 'json' }
import { FileMenu, FileMenuPlaceholder } from './file-menu.tsx'
import { LinkToLoad } from './link-to-load.tsx'
import { PageBar } from './page-bar.tsx'
import { PrintButton } from './record-actions.tsx'
import { Canvas } from './target-editor-canvas.tsx'
import { AddShotButton, GroupPanel, ShotsPanel } from './target-editor-panels.tsx'
import type { Ed } from './target-editor-state.ts'
import { Headline, keyValueText, LadderPanel, StatsPanel } from './target-editor-stats.tsx'
import { TourButton } from './tour-button.tsx'
import type { ZeroTargetMenu } from './zero-target.tsx'

loadEnglish(englishMessages)

/** The shots section's head: the fold toggle and the add button. */
function ShotsHead({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { group, uid, shotsOpen, setShotsOpen, addShot } = ed
  if (!group) return null
  return (
    <div className="section-head">
      <h2 className="prop-head">
        <button
          type="button"
          className="head-toggle"
          aria-expanded={shotsOpen}
          aria-controls={`${uid}-shots`}
          onClick={() => setShotsOpen((o) => !o)}
        >
          {shotsOpen ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronUp size={12} aria-hidden="true" />}
          {i18n._({
            id: 'targetEditor.shotsCount',
            message: 'Shots ({count, decimal})',
            values: { count: group.shots.length },
          })}
        </button>
      </h2>
      <AddShotButton ed={ed} addShot={addShot} />
    </div>
  )
}

/** A heading of a side column: the page template's panel head on /groups. */
function SideHead({ ed, title }: { ed: Ed; title: string }) {
  if (!ed.panel) return <h2 className="prop-head">{title}</h2>
  return (
    <div className="page-panel-head">
      <h2 className="page-panel-title record-heading">{title}</h2>
    </div>
  )
}

/** The content of the side tab `v`. */
function SidePanel({ ed, v }: { ed: Ed; v: string }) {
  const { group, stats, addShot, notesPanel, charges } = ed
  if (v === 'groups') return <GroupPanel ed={ed} />
  if (v === 'shots')
    return (
      <>
        <div className="section-head">{group && <AddShotButton ed={ed} addShot={addShot} />}</div>
        {group && <ShotsPanel ed={ed} />}
      </>
    )
  if (v === 'stats')
    return (
      <>
        <Headline ed={ed} />
        {group && stats && <StatsPanel ed={ed} />}
        {group && group.shots.length > 0 && <LinkToLoad attach={groupAttach(group)} what={group.name} />}
      </>
    )
  if (v === 'notes') return notesPanel
  return charges ? <LadderPanel ed={ed} /> : null
}

/** The panels as tabs: beside the target, or in the phone's bottom sheet. */
function SideTabs({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { group, stats, side, setSide, panel, charges } = ed
  const tabs: [string, MessageDescriptor][] = [
    ['groups', /*i18n*/ { id: 'targetEditor.group', message: 'Group' }],
    ['shots', /*i18n*/ { id: 'targetEditor.shots', message: 'Shots' }],
    ['stats', /*i18n*/ { id: 'targetEditor.stats', message: 'Stats' }],
    ['notes', /*i18n*/ { id: 'targetEditor.notes', message: 'Notes' }],
    ...(charges
      ? [['ladder', /*i18n*/ { id: 'targetEditor.ladder', message: 'Ladder' }] as [string, MessageDescriptor]]
      : []),
  ]
  return (
    <Tabs value={side} onChange={setSide} className={`target-tabs${panel}`}>
      {panel && <SideHead ed={ed} title={group?.name ?? i18n._({ id: 'targetEditor.groups', message: 'Groups' })} />}
      <Tabs.List>
        {tabs.map(([v, label]) => (
          <Tabs.Tab key={v} value={v}>
            {i18n._(label)}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {tabs.map(([v]) => (
        <Tabs.Panel key={v} value={v} className="target-side">
          <SidePanel ed={ed} v={v} />
        </Tabs.Panel>
      ))}
      {/* the group's key values under every other tab, at the panel's foot */}
      {panel && side !== 'stats' && group && stats && (
        <div className="target-summary">
          <h3 className="prop-head">{i18n._({ id: 'targetEditor.summary', message: 'Summary' })}</h3>
          <Headline ed={ed} />
        </div>
      )}
    </Tabs>
  )
}

/** The phone's bottom sheet: a summary strip that opens the panels. */
function BottomSheet({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { group, stats, keyValues, system, uid, sheetOpen, setSheetOpen } = ed
  const summaryLine = group
    ? [
        group.name,
        i18n._(
          'targetEditor.countShots',
          { count: stats?.shotCount ?? 0 },
          { message: '{count, plural, one {# shot} other {# shots}}', formats: ungrouped },
        ),
        ...(stats && stats.shotCount > 1
          ? [
              i18n._({
                id: 'targetEditor.esValue',
                message: 'ES {value}',
                values: { value: keyValueText(keyValues, system, 'extremeSpread', i18n) },
              }),
            ]
          : []),
      ].join(' · ')
    : i18n._({ id: 'targetEditor.noGroup', message: 'No group' })
  return (
    <section
      className="target-sheet"
      data-open={sheetOpen || undefined}
      aria-label={i18n._({ id: 'targetEditor.groupPanels', message: 'Group panels' })}
    >
      <button
        type="button"
        className="sheet-strip"
        aria-expanded={sheetOpen}
        aria-controls={`${uid}-sheet`}
        onClick={() => setSheetOpen((o) => !o)}
      >
        {group && <span className="swatch" style={{ background: groupColour(group.colour) }} aria-hidden="true" />}
        <span className="strip-text">{summaryLine}</span>
        {sheetOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronUp size={16} aria-hidden="true" />}
        <span className="visually-hidden">
          {sheetOpen
            ? i18n._({ id: 'targetEditor.hidePanels', message: 'Hide panels' })
            : i18n._({ id: 'targetEditor.showPanels', message: 'Show panels' })}
        </span>
      </button>
      <div id={`${uid}-sheet`} className="sheet-body" hidden={!sheetOpen}>
        {sheetOpen && <SideTabs ed={ed} />}
      </div>
    </section>
  )
}

/** The side column of the compact tab: the key statistics, or how to start. */
function KeySide({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { group, stats, sheet, frame, startActions, coarse } = ed
  return (
    <aside
      className="target-side key-side"
      aria-label={i18n._({ id: 'targetEditor.keyStatistics', message: 'Key statistics' })}
    >
      <h3 className="prop-head">
        {group?.name ?? i18n._({ id: 'targetEditor.statisticsTitle', message: 'Statistics' })}
      </h3>
      {group?.shots.length ? (
        <>
          {stats && <StatsPanel ed={ed} />}
          <LinkToLoad attach={groupAttach(group)} what={group.name} />
          <ShotsPanel ed={ed} />
        </>
      ) : (
        <Stack gap={4}>
          <p className="note">{startNote(!!sheet.photo, !!frame, coarse, i18n)}</p>
          {startActions(controlSize.row.button)}
        </Stack>
      )}
    </aside>
  )
}

/** What to do first on a compact tab without shots. */
function startNote(photo: boolean, scaled: boolean, coarse: boolean, i18n: I18n) {
  if (!photo && coarse)
    return i18n._({
      id: 'targetEditor.drawnTargetTapShots2',
      message: 'A drawn target. Place shots, then tap where each shot hit. Or add a photo of the target.',
    })
  if (!photo)
    return i18n._({
      id: 'targetEditor.drawnTargetPlaceShots2',
      message: 'A drawn target. Place shots, then click where each shot hit. Or add a photo of the target.',
    })
  if (scaled && coarse)
    return i18n._({
      id: 'targetEditor.placeShotsThenTap',
      message: 'Place shots, then tap each hole.',
    })
  return scaled
    ? i18n._({
        id: 'targetEditor.placeShotsThenClick',
        message: 'Place shots, then click each hole.',
      })
    : i18n._({
        id: 'targetEditor.markReferenceKnownSize2',
        message: 'Mark a reference of known size (Expand, Calibrate) to place shots.',
      })
}

/** The statistics column of the wide layout, with the shots, the notes and the ladder. */
function StatsSide({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { group, stats, uid, shotsOpen, panel, charges, notesPanel, keyValues } = ed
  // the key values stay open, the other rows on request: the shot list keeps its room
  const [allStats, setAllStats] = useState(false)
  const more = keyValues.some((r) => !keyReadouts.includes(r.key))
  return (
    <aside
      className={`target-side stats-side${panel}`}
      aria-label={i18n._({ id: 'targetEditor.statisticsShots', message: 'Statistics and shots' })}
    >
      <SideHead ed={ed} title={i18n._({ id: 'targetEditor.statisticsTitle', message: 'Statistics' })} />
      <Headline ed={ed} />
      {group && stats && !more && <StatsPanel ed={ed} />}
      {group && stats && more && (
        <>
          <div id={`${uid}-stats`}>
            <StatsPanel ed={ed} brief={!allStats} />
          </div>
          <button
            type="button"
            className="head-toggle stats-more"
            aria-expanded={allStats}
            aria-controls={`${uid}-stats`}
            onClick={() => setAllStats((o) => !o)}
          >
            {allStats ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
            {i18n._({ id: 'targetEditor.allStatistics', message: 'All statistics' })}
          </button>
        </>
      )}
      <ShotsHead ed={ed} />
      <div id={`${uid}-shots`} className="shots-body" hidden={!shotsOpen}>
        {shotsOpen && group && <ShotsPanel ed={ed} />}
      </div>
      {group && group.shots.length > 0 && <LinkToLoad attach={groupAttach(group)} what={group.name} />}
      <h2 className="prop-head">{i18n._({ id: 'targetEditor.notes', message: 'Notes' })}</h2>
      {notesPanel}
      {charges && (
        <>
          <h2 className="prop-head">{i18n._({ id: 'targetEditor.ladder', message: 'Ladder' })}</h2>
          <LadderPanel ed={ed} />
        </>
      )}
    </aside>
  )
}

/** The target body: the canvas with the panels beside it, in the layout the width allows. */
export function Body({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { compact, wide, phone, panel } = ed
  if (compact)
    return (
      <>
        <Canvas key="canvas" ed={ed} />
        {/* target first: the side column keeps its width, empty or not, so nothing moves */}
        <KeySide key="key" ed={ed} />
      </>
    )
  if (wide)
    return (
      <>
        <aside
          key="left"
          className={`target-side${panel}`}
          aria-label={i18n._({ id: 'targetEditor.groups', message: 'Groups' })}
        >
          <SideHead ed={ed} title={i18n._({ id: 'targetEditor.groups', message: 'Groups' })} />
          <GroupPanel ed={ed} />
        </aside>
        <Canvas key="canvas" ed={ed} />
        <StatsSide key="right" ed={ed} />
      </>
    )
  return (
    <>
      <Canvas key="canvas" ed={ed} />
      {phone ? <BottomSheet key="sheet" ed={ed} /> : <SideTabs key="tabs" ed={ed} />}
    </>
  )
}

/** The page bar of /groups: the File menu of the open sheet, Export and Print. */
export function SheetPageBar({ ed }: { ed: Ed }) {
  const {
    heading,
    meta,
    fileData,
    kept,
    setSheets,
    open,
    reloadStored,
    storeFromMenu,
    exportMenu,
    printSheet,
    sheet,
    group,
  } = ed
  const { i18n } = useLingui()
  const [Zero, setZero] = useState<typeof ZeroTargetMenu>()
  if (heading === undefined) return null
  return (
    <PageBar
      title={/*i18n*/ { id: 'page.groups', message: 'Shot groups' }}
      translated
      actions={
        <>
          {/* from the sheet's id on, as the menu never runs without autosave; a placeholder keeps its place until then */}
          {meta.id ? (
            <FileMenu
              kind="targetSheet"
              name={meta.name || i18n._({ id: 'targetEditor.targetSheet', message: 'Target sheet' })}
              data={fileData}
              autosaved={meta.id}
              // the save effect brings the two together again
              kept={kept}
              onOpen={(_, __, r) => {
                setSheets((list) => [r, ...list.filter((x) => x.id !== r.id)])
                open(r)
              }}
              onStored={reloadStored}
              store={storeFromMenu}
            />
          ) : (
            <FileMenuPlaceholder />
          )}
          {exportMenu}
          {Zero ? (
            <Zero sheet={sheet} group={group} />
          ) : (
            <Button
              variant="default"
              // a plain import() on first use keeps it out of the route's first load
              onClick={() => import('./zero-target.tsx').then((m) => setZero(() => m.ZeroTargetMenu))}
            >
              {i18n._({ id: 'targetEditor.zeroTarget', message: 'Zero target' })}
            </Button>
          )}
          <TourButton page="groups" />
          <PrintButton
            onClick={printSheet}
            hint={i18n._({
              id: 'targetEditor.printWhatFitShows',
              message: 'Print: what Fit shows at a stated scale with a ruler, and the statistics (also {shortcut})',
              values: { shortcut: shortcutLabel('print') },
            })}
          />
        </>
      }
    />
  )
}
