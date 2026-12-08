import { ActionIcon, Button, Drawer, Popover } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { Check, ChevronDown, FolderOpen, Pencil, Plus, X } from 'lucide-react'
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import type { Translator } from '../i18n/translate.ts'
import { controlSize } from '../lib/theme.ts'
import { formatQuantity, type UnitSystem } from '../lib/units.ts'
import { AppPopover } from './app-popover.tsx'
import { useUnits } from './units-settings.tsx'
import type { UseWorkbenchStateResult } from './use-workbench-load.ts'

type LoadTabItem = {
  key: string
  title: string
  /** The long name: cartridge, bullet, powder and charge. */
  full?: string | undefined
  active: boolean
  unsaved: boolean
  outcome?: UseWorkbenchStateResult['outcome']
}

/** A run load's charge, peak pressure and muzzle velocity for its tab's tooltip, the velocity last; nothing before a run. */
function tabValues(outcome: LoadTabItem['outcome'], system: UnitSystem) {
  if (outcome?.kind !== 'ok') return
  return [
    [formatQuantity('charge', system, outcome.load.charge), system.charge.symbol],
    [
      formatQuantity('pressure', system, outcome.body.pressureRange.nominalPressure),
      system.pressure.symbol,
    ],
    [
      formatQuantity('velocity', system, outcome.body.result.muzzleVelocity),
      system.velocity.symbol,
    ],
  ].map((v) => v.join('\u00a0'))
}

/** The tab of `key`, else the shown one, in `list`. */
const tabIn = (list: HTMLElement | null, key?: string) =>
  [...(list?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])].find((el) =>
    key ? el.dataset.key === key : el.getAttribute('aria-selected') === 'true',
  )

/** The workbench below the tabs, which shows the selected load. */
export const loadPanelId = 'load-panel'
export const loadTabId = (key: string) => `load-tab-${key}`

/** The step of an arrow key along the row, 0 for another key. */
const arrowStep = (key: string) => (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0)

/** The fades at the ends of `row` that hide tabs. */
function useFades(row: RefObject<HTMLDivElement | null>) {
  const [fade, setFade] = useState({ start: false, end: false })
  useEffect(() => {
    const el = row.current
    if (!el) return
    const measure = () =>
      setFade({
        start: el.scrollLeft > 1,
        end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      })
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', measure)
      observer.disconnect()
    }
  }, [row])
  return fade
}

/** The open loads as a tablist: arrow keys move the focus, Enter shows a load, Alt+Shift+arrows and a drag move a tab, Delete and a middle click close one, F2 and a double click rename the shown one. */
function TabRow({
  items,
  onSwitch,
  onClose,
  onMove,
  onRename,
}: {
  items: LoadTabItem[]
  onSwitch: (key: string) => void
  /** Settles once the tab is closed or kept. */
  onClose: (key: string) => unknown
  onMove: (key: string, to: number) => void
  onRename: () => void
}) {
  const { t } = useTranslation()
  const { system } = useUnits()
  const scroller = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  /** A tab moved by key: the focus follows it. */
  const refocus = useRef<string>(undefined)
  const dragged = useRef<string>(undefined)
  const fade = useFades(scroller)
  const shown = items.find((tb) => tb.active)?.key
  // the shown tab in view, as a new tab is added at the end
  useEffect(() => {
    tabIn(list.current)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [shown, items.length])
  // a move takes the focused tab out of the document: it goes back to the tab
  useEffect(() => {
    if (refocus.current === undefined) return
    const key = refocus.current
    refocus.current = undefined
    tabIn(list.current, key)?.focus()
  })
  /** True for a key the row handles. */
  const handled = (key: string, i: number, tb: LoadTabItem) => {
    const step = arrowStep(key)
    if (step || key === 'Home' || key === 'End') {
      const to = key === 'Home' ? 0 : key === 'End' ? items.length - 1 : i + step
      tabIn(list.current, items[(to + items.length) % items.length]?.key)?.focus()
    } else if (key === 'Delete' && items.length > 1) {
      // a closed tab takes the focus with it, also once the question's dialog has faded: the shown tab takes it
      void Promise.resolve(onClose(tb.key)).then(() =>
        requestAnimationFrame(() => {
          if (!tabIn(list.current, tb.key)) tabIn(list.current)?.focus()
        }),
      )
    } else if (key === 'F2' && tb.active) onRename()
    else return false
    return true
  }
  const keys = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const tb = items[i]
    if (!tb || e.ctrlKey || e.metaKey) return
    const step = arrowStep(e.key)
    if (step && e.altKey && e.shiftKey) {
      refocus.current = tb.key
      onMove(tb.key, i + step)
      e.preventDefault()
    } else if (!e.altKey && handled(e.key, i, tb)) e.preventDefault()
  }
  return (
    <div
      ref={scroller}
      className="load-tabs-scroll"
      data-fade-start={fade.start || undefined}
      data-fade-end={fade.end || undefined}
    >
      <div ref={list} role="tablist" aria-label={t('All open loads')} className="load-tabs">
        {items.map((tb, i) => {
          const values = tabValues(tb.outcome, system)
          return (
            <div
              key={tb.key}
              role="presentation"
              className="load-tab"
              data-active={tb.active || undefined}
              draggable
              onDragStart={(e) => {
                dragged.current = tb.key
                e.dataTransfer.effectAllowed = 'move'
                // a type of its own: no text field takes the drop
                e.dataTransfer.setData('application/x-load-tab', tb.key)
              }}
              onDragOver={(e) => {
                if (dragged.current === undefined) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (dragged.current !== undefined && dragged.current !== tb.key)
                  onMove(dragged.current, i)
                dragged.current = undefined
              }}
              onDragEnd={() => {
                dragged.current = undefined
              }}
            >
              <button
                type="button"
                role="tab"
                id={loadTabId(tb.key)}
                aria-controls={loadPanelId}
                data-key={tb.key}
                className="load-tab-name"
                aria-selected={tb.active}
                aria-keyshortcuts="F2 Delete Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
                tabIndex={tb.active ? 0 : -1}
                title={[tb.full ?? tb.title, values?.join(' · ')].filter(Boolean).join('\n')}
                onClick={() => tb.active || onSwitch(tb.key)}
                onDoubleClick={() => tb.active && onRename()}
                onAuxClick={(e) => {
                  if (e.button === 1 && items.length > 1) onClose(tb.key)
                }}
                onKeyDown={(e) => keys(e, i)}
              >
                <span className="load-tab-title">
                  <span className="load-tab-label">{tb.title}</span>
                  {tb.unsaved && (
                    <>
                      <span className="load-row-dot" aria-hidden="true" />
                      <span className="visually-hidden">{t(', draft')}</span>
                    </>
                  )}
                </span>
                {/* the velocity only: the generated name holds the charge, and a narrow tab cuts no text */}
                {values && <span className="load-tab-values">{values.at(-1)}</span>}
              </button>
              {items.length > 1 && (
                // pointer only: Delete closes the focused tab, and the list under All names each Close
                <button
                  type="button"
                  className="load-close"
                  tabIndex={-1}
                  aria-hidden="true"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onClose(tb.key)}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** The shown load's name field over the start of the strip, with its keys and count under it; a phone adds Done. */
function RenameField({
  generated,
  initial,
  phone,
  onChange,
  onEnd,
}: {
  generated: string
  initial: string
  phone: boolean
  onChange: (name: string) => void
  /** Ends the edit: true keeps the text typed. */
  onEnd: (keep: boolean, text: string) => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(initial)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.select(), [])
  return (
    <span className="load-edit-wrap">
      <input
        ref={field}
        className="load-edit"
        aria-label={t('Load name')}
        aria-describedby="load-edit-hint"
        placeholder={generated}
        maxLength={200}
        value={draft}
        onChange={(e) => {
          setDraft(e.currentTarget.value)
          onChange(e.currentTarget.value)
        }}
        onBlur={() => onEnd(true, draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onEnd(true, draft)
          else if (e.key === 'Escape') {
            e.stopPropagation()
            onEnd(false, draft)
          }
        }}
      />
      {phone && (
        // pressed before the field blurs, so the tap is not lost to the blur's rerender
        <Button
          size={controlSize.row.button}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onEnd(true, draft)}
        >
          {t('Done')}
        </Button>
      )}
      <span id="load-edit-hint" className="load-edit-hint">
        {t('Enter saves · Esc cancels · {count} of {max} characters', {
          count: draft.length,
          max: 200,
        })}
      </span>
    </span>
  )
}

/** The switcher's name: the visible "All n" from 48em, else the shown load's number and name. */
function switchLabel(
  phone: boolean,
  shown: LoadTabItem | undefined,
  n: number,
  label: string,
  count: number,
  t: Translator['t'],
) {
  if (!phone) return t('All {count}, switch load ({count} open)', { count })
  return shown?.unsaved
    ? t('Load {n}: {label}, draft, switch load ({count} open)', { n, label, count })
    : t('Load {n}: {label}, switch load ({count} open)', { n, label, count })
}

/** The loads as a tablist from 48em, as a sheet on a phone; the shown load is renamed in place. */
export function LoadTabs({
  items,
  onSwitch,
  onClose,
  onMove,
  onNew,
  onList,
  due,
  name,
  generated,
  onRename,
}: {
  items: LoadTabItem[]
  onSwitch: (key: string) => void
  onClose: (key: string) => unknown
  /** Moves a tab to an index of the list without it. */
  onMove: (key: string, to: number) => void
  onNew: () => void
  onList: () => void
  /** The export reminder is due. */
  due: boolean
  /** The shown load's name, and the generated one it falls back to. */
  name: string
  generated: string
  /** The typed name as it changes; undefined: the generated name. */
  onRename: (name: string | undefined) => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [said, setSaid] = useState('')
  /** Opens a new load; the status clears first, so a second one is announced too. */
  const startNew = () => {
    onNew()
    setSaid('')
    requestAnimationFrame(() => setSaid(t('New load is open')))
  }
  const switcher = useRef<HTMLButtonElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  /** The name before the edit, which Escape puts back. */
  const before = useRef<{ custom: boolean; name: string }>(undefined)
  const index = items.findIndex((tb) => tb.active)
  const shown = items[index]
  const [menu, setMenu] = useState(false)
  /** True while the sheet closes for a new load: the focus goes to its cartridge, not back to the sheet's opener. */
  const leaving = useRef(false)
  // on a phone the loads open as a sheet from the window's foot, with New load in it
  const phone = useMediaQuery('(width < 48em)') ?? false
  /** The unmounted field may blur once more: the edit ends once. */
  const open = useRef(false)
  const finish = (keep: boolean, text: string) => {
    if (!open.current) return
    open.current = false
    if (!keep && before.current) onRename(before.current.custom ? before.current.name : undefined)
    else if (text.trim() !== text || !text.trim()) onRename(text.trim() || undefined)
    setEditing(false)
    ;(phone ? switcher.current : tabIn(strip.current))?.focus()
  }
  const rename = () => {
    setMenu(false)
    before.current = { custom: name !== generated, name }
    open.current = true
    setEditing(true)
  }
  const trigger = (
    <Button
      ref={switcher}
      variant="default"
      className="load-switch"
      aria-label={switchLabel(phone, shown, index + 1, name, items.length, t)}
      // WCAG 2.5.3: the name holds the visible number and label as two words (the space after the number)
      title={shown?.full ?? shown?.title}
      aria-haspopup="dialog"
      aria-expanded={menu}
      data-unsaved={shown?.unsaved || undefined}
      data-due={due || undefined}
      {...(phone && {
        leftSection: (
          <span className="load-index" aria-hidden="true">
            {index + 1}{' '}
          </span>
        ),
      })}
      rightSection={<ChevronDown size={12} aria-hidden="true" />}
      onClick={() => setMenu((o) => !o)}
    >
      {/* from 48em the tabs show the loads: the button lists them all */}
      {phone ? name : t('All {count}', { count: items.length })}
    </Button>
  )
  const menuBody = (
    <>
      <ul className="load-menu" aria-label={t('All open loads')}>
        {items.map((tb) => (
          <li key={tb.key} className="load-row" data-active={tb.active || undefined}>
            <button
              type="button"
              className="load-row-name"
              aria-current={tb.active ? 'true' : undefined}
              title={tb.full ?? tb.title}
              onClick={() => {
                setMenu(false)
                onSwitch(tb.key)
              }}
            >
              <span className="load-row-check" aria-hidden="true">
                {tb.active && <Check size={14} strokeWidth={2.25} />}
              </span>
              <span className="load-row-title">{tb.title}</span>
              {tb.unsaved && (
                <>
                  <span className="load-row-dot" aria-hidden="true" />
                  <span className="visually-hidden">{t(', draft')}</span>
                </>
              )}
            </button>
            {items.length > 1 && (
              <button
                type="button"
                className="load-close"
                aria-label={t('Close {title}', { title: tb.title })}
                onClick={() => {
                  // the question about unsaved changes is a dialog: the menu gives way
                  if (tb.unsaved) setMenu(false)
                  onClose(tb.key)
                }}
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="load-menu-actions">
        <Button
          variant="subtle"
          size={controlSize.row.button}
          leftSection={<Pencil size={14} aria-hidden="true" />}
          onClick={rename}
        >
          {t('Rename this load')}
        </Button>
        <Button
          variant="subtle"
          size={controlSize.row.button}
          leftSection={<FolderOpen size={14} aria-hidden="true" />}
          aria-haspopup="dialog"
          data-due={due || undefined}
          onClick={() => {
            setMenu(false)
            onList()
          }}
        >
          {t('Saved loads')}
        </Button>
        {phone && (
          <Button
            variant="subtle"
            size={controlSize.row.button}
            leftSection={<Plus size={14} aria-hidden="true" />}
            onClick={() => {
              leaving.current = true
              setMenu(false)
              startNew()
            }}
          >
            {t('New load')}
          </Button>
        )}
      </div>
    </>
  )
  // another load is shown: the edit of the earlier one is over
  useEffect(() => {
    open.current = false
    setEditing(false)
  }, [shown?.key])
  return (
    <div ref={strip} className="load-strip">
      {!phone && (
        <TabRow
          items={items}
          onSwitch={onSwitch}
          onClose={onClose}
          onMove={onMove}
          onRename={rename}
        />
      )}
      <div className="load-switch-wrap">
        {phone ? (
          <>
            {trigger}
            <Drawer
              opened={menu}
              onClose={() => setMenu(false)}
              returnFocus={!leaving.current}
              onExitTransitionEnd={() => {
                leaving.current = false
              }}
              position="bottom"
              title={t('All open loads')}
              closeButtonProps={{ 'aria-label': t('Close') }}
              classNames={{ content: 'load-sheet' }}
            >
              {menuBody}
            </Drawer>
          </>
        ) : (
          <AppPopover opened={menu} onChange={setMenu} position="bottom-start" trapFocus>
            <Popover.Target>{trigger}</Popover.Target>
            <Popover.Dropdown>{menuBody}</Popover.Dropdown>
          </AppPopover>
        )}
        {/* the whole name on paper */}
        <span className="print-only">{shown?.full ?? shown?.title}</span>
      </div>
      <ActionIcon
        variant="default"
        aria-label={t('New load')}
        title={t('New load')}
        onClick={startNew}
      >
        <Plus size={18} aria-hidden="true" />
      </ActionIcon>
      {editing && (
        <RenameField
          generated={generated}
          initial={name}
          phone={phone}
          onChange={onRename}
          onEnd={finish}
        />
      )}
      <span className="visually-hidden" role="status">
        {said}
      </span>
    </div>
  )
}
