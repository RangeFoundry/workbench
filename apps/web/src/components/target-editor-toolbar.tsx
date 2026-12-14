import { useLingui } from '@lingui/react'
import {
  ActionIcon,
  Anchor,
  Button,
  Checkbox,
  Flex,
  Group,
  Indicator,
  NativeSelect,
  Popover,
  SegmentedControl,
  TextInput,
  Tooltip,
} from '@mantine/core'
import {
  Camera,
  Eye,
  FilePlus,
  Image as ImageIcon,
  ImageOff,
  Maximize2,
  Minimize2,
  MousePointer,
  Pencil,
  RotateCcw,
  RotateCw,
  Scan,
  Target,
  Trash,
} from 'lucide-react'
import type { KeyboardEvent, ReactElement, ReactNode } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { plainNumber } from '../i18n/number.ts'
import { photoGuide } from '../lib/docs-url.ts'
import { redo, undo } from '../lib/history.ts'
import { type ShortcutId, shortcutAriaKeys, shortcutLabel } from '../lib/shortcuts.ts'
import { controlSize, tipEvents } from '../lib/theme.ts'
import englishMessages from '../locales/en/components/target-editor-toolbar.json' with { type: 'json' }
import { type Overlay, overlayHelp, overlayNames, type Tool } from './target-canvas.tsx'
import { FilterPanel, MarkerField, ScalePanel } from './target-editor-panels.tsx'
import type { Ed, Pop } from './target-editor-state.ts'

loadEnglish(englishMessages)

/** A toolbar icon button; its label is its name and its hover text. */
function IconButton({
  label,
  disabled,
  onClick,
  children,
  ...rest
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
  'data-expand'?: boolean
  'data-rename'?: boolean
  'aria-keyshortcuts'?: string
}) {
  return (
    <Tooltip label={label} multiline maw={260} events={tipEvents}>
      <ActionIcon
        variant="default"
        aria-label={label}
        {...(disabled !== undefined && { disabled })}
        onClick={onClick}
        {...rest}
      >
        <span className="icon-slot" aria-hidden="true">
          {children}
        </span>
      </ActionIcon>
    </Tooltip>
  )
}

/** A toolbar button with its popover `p`, its hover text off while open; `frame` wraps the popover. */
function ToolPopover({
  ed,
  p,
  tip,
  wideTip,
  name,
  description,
  icon,
  position,
  frame,
  children,
}: {
  ed: Ed
  p: Pop
  tip: ReactNode
  wideTip?: boolean
  name: string
  description?: string | undefined
  icon: ReactNode
  position?: 'bottom-start' | 'bottom-end'
  frame?: (popover: ReactNode) => ReactElement
  children: ReactNode
}) {
  const { pop, setPop, root } = ed
  const popover = (
    <Popover
      position={position ?? 'bottom-start'}
      shadow="sm"
      withinPortal={false}
      returnFocus
      transitionProps={{ duration: 0 }}
      opened={pop === p}
      onChange={(on) => setPop((x) => (on ? p : x === p ? undefined : x))}
      // closed with the focus inside, it goes back to the button, also after a Calibrate tool (the focus was on the canvas marker then)
      onClose={() =>
        requestAnimationFrame(() => {
          if (document.activeElement === document.body)
            root.current?.querySelector<HTMLElement>(`[data-pop="${p}"]`)?.focus()
        })
      }
    >
      <Popover.Target>
        {/* a controlled popover's target toggles it itself */}
        <ActionIcon
          variant="default"
          aria-label={name}
          data-pop={p}
          onClick={() => setPop((x) => (x === p ? undefined : p))}
          aria-description={description}
        >
          {icon}
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown className="toolbar-pop">{children}</Popover.Dropdown>
    </Popover>
  )
  return (
    <Tooltip label={tip} events={tipEvents} {...(wideTip && { multiline: true, maw: 260 })} disabled={pop === p}>
      {frame ? frame(popover) : <span className="tool-indicator">{popover}</span>}
    </Tooltip>
  )
}

/** The sheet's name while it is renamed. */
function SheetName({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { meta, setMeta, setRenaming, root } = ed
  return (
    <TextInput
      aria-label={i18n._({ id: 'targetEditor.sheetName', message: 'Sheet name' })}
      className="sheet-select"
      value={meta.name}
      maxLength={200}
      // oxlint-disable-next-line jsx-a11y/no-autofocus -- the name field appears when renaming starts, so focus moves into it
      autoFocus
      error={meta.name ? undefined : true}
      onChange={(e) => setMeta({ ...meta, name: e.currentTarget.value })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      onBlur={() => {
        if (!meta.name)
          setMeta((m) => ({
            ...m,
            name: i18n._({ id: 'targetEditor.targetSheet', message: 'Target sheet' }),
          }))
        setRenaming(false)
        requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[data-rename]')?.focus())
      }}
    />
  )
}

/** The list of the sheets of this browser. */
function SheetSelect({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { meta, sheets, stored, open } = ed
  return (
    <NativeSelect
      aria-label={i18n._({ id: 'targetEditor.targetSheet', message: 'Target sheet' })}
      // the narrow list cuts a long name
      title={meta.name}
      className="sheet-select"
      data={[
        ...(stored ? [] : [{ value: meta.id, label: meta.name }]),
        ...sheets.map((r) => ({ value: r.id, label: r.id === meta.id ? meta.name : r.name })),
      ]}
      value={meta.id}
      onChange={(e) => {
        const r = sheets.find((x) => x.id === e.currentTarget.value)
        if (r) open(r)
      }}
    />
  )
}

/** Rename, new and delete; the compact tab keeps one row, so they are in Expand. */
function SheetButtons({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { compact, setRenaming, create, stored, deleteSheet } = ed
  if (compact) return null
  return (
    <>
      <IconButton
        label={i18n._({ id: 'targetEditor.renameSheet', message: 'Rename sheet' })}
        data-rename
        onClick={() => setRenaming(true)}
      >
        <Pencil />
      </IconButton>
      <IconButton label={i18n._({ id: 'targetEditor.newSheet', message: 'New sheet' })} onClick={create}>
        <FilePlus />
      </IconButton>
      <IconButton
        label={i18n._({ id: 'targetEditor.deleteSheet', message: 'Delete sheet' })}
        disabled={!stored}
        onClick={deleteSheet}
      >
        <Trash />
      </IconButton>
    </>
  )
}

/** The Photo popover's content: the photo's buttons and its display filters. */
function PhotoPanel({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { sheet, coarse, setPop, fileInput, cameraInput, removePhoto } = ed
  return (
    <>
      <h2 className="prop-head">{i18n._({ id: 'targetEditor.photo', message: 'Photo' })}</h2>
      <p className="note">
        {coarse
          ? i18n._({
              id: 'targetEditor.takeChoosePhoto',
              message: 'Take or choose a photo; it stays in this browser and is never uploaded.',
            })
          : i18n._({
              id: 'targetEditor.chooseDropPastePhoto',
              message: 'Choose, drop or paste a photo; it stays in this browser and is never uploaded.',
            })}
        {photoGuide && (
          <>
            {' '}
            <Anchor href={photoGuide} target="_blank" rel="noopener">
              {i18n._({
                id: 'targetEditor.howTakePhotoApp',
                message: 'How to take a photo the app can score',
              })}
            </Anchor>
          </>
        )}
      </p>
      <Flex component="span" className="row-buttons" wrap="wrap" gap={4} mb="xs">
        <Button
          size={controlSize.row.button}
          variant="default"
          leftSection={<ImageIcon size={14} aria-hidden="true" />}
          onClick={() => {
            setPop(undefined)
            fileInput.current?.click()
          }}
        >
          {sheet.photo
            ? i18n._({ id: 'targetEditor.replacePhoto', message: 'Replace photo' })
            : i18n._({ id: 'targetEditor.addPhoto', message: 'Add photo' })}
        </Button>
        {coarse && (
          <Button
            size={controlSize.row.button}
            variant="default"
            leftSection={<Camera size={14} aria-hidden="true" />}
            onClick={() => {
              setPop(undefined)
              cameraInput.current?.click()
            }}
          >
            {i18n._({ id: 'targetEditor.camera', message: 'Camera' })}
          </Button>
        )}
        <Button
          size={controlSize.row.button}
          variant="default"
          leftSection={<ImageOff size={14} aria-hidden="true" />}
          disabled={!sheet.photo}
          onClick={() => {
            setPop(undefined)
            void removePhoto()
          }}
        >
          {i18n._({ id: 'targetEditor.removePhoto', message: 'Remove photo' })}
        </Button>
      </Flex>
      <FilterPanel ed={ed} />
    </>
  )
}

/** The photo tool: a button in the compact tab, a popover otherwise. */
function PhotoTool({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { compact, fileInput } = ed
  if (compact)
    return (
      <IconButton
        label={i18n._({
          id: 'targetEditor.photoChooseDropPaste',
          message: 'Photo: choose, drop or paste one; it stays in this browser and is never uploaded',
        })}
        onClick={() => fileInput.current?.click()}
      >
        <ImageIcon />
      </IconButton>
    )
  return (
    <ToolPopover
      ed={ed}
      p="photo"
      tip={i18n._({
        id: 'targetEditor.photoAddReplaceRemove',
        message: 'Photo: add, replace or remove; contrast and darken',
      })}
      name={i18n._({ id: 'targetEditor.photo', message: 'Photo' })}
      icon={
        <span className="icon-slot" aria-hidden="true">
          <ImageIcon />
        </span>
      }
    >
      <PhotoPanel ed={ed} />
    </ToolPopover>
  )
}

/** The camera button of the compact tab on a touch screen. */
function CameraButton({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { compact, coarse, cameraInput } = ed
  if (!compact || !coarse) return null
  return (
    <IconButton
      label={i18n._({ id: 'targetEditor.photoCamera', message: 'Photo from the camera' })}
      onClick={() => cameraInput.current?.click()}
    >
      <Camera />
    </IconButton>
  )
}

/** The hidden file inputs of the Photo tool: a file and the camera. */
function PhotoInputs({ ed }: { ed: Ed }) {
  const { fileInput, cameraInput, takePhoto } = ed
  return (
    <>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void takePhoto(e.currentTarget.files?.[0])
          e.currentTarget.value = ''
        }}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          void takePhoto(e.currentTarget.files?.[0])
          e.currentTarget.value = ''
        }}
      />
    </>
  )
}

/** The Calibrate popover: the scale references, rotation and origin. */
function CalibrateTool({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { compact, unscaled } = ed
  if (compact) return null
  return (
    <ToolPopover
      ed={ed}
      p="calibrate"
      tip={
        unscaled
          ? i18n._({
              id: 'targetEditor.calibratePhotoHasScale',
              message: 'Calibrate: the photo has no scale yet; mark a reference of known size',
            })
          : i18n._({
              id: 'targetEditor.calibrateScaleReferencesRotation',
              message: 'Calibrate: scale references, rotation and origin',
            })
      }
      wideTip
      name={i18n._({ id: 'targetEditor.calibrate', message: 'Calibrate' })}
      description={
        unscaled ? i18n._({ id: 'targetEditor.photoHasScaleYet', message: 'The photo has no scale yet.' }) : undefined
      }
      icon={
        <span className="icon-slot" aria-hidden="true">
          <Scan />
        </span>
      }
      frame={(popover) => (
        <Indicator
          disabled={!unscaled}
          size={9}
          offset={3}
          color="var(--warn-text)"
          withBorder
          className="tool-indicator"
          data-unscaled={unscaled || undefined}
        >
          {popover}
        </Indicator>
      )}
    >
      <h2 className="prop-head">{i18n._({ id: 'targetEditor.calibrate', message: 'Calibrate' })}</h2>
      <ScalePanel ed={ed} />
    </ToolPopover>
  )
}

/** The edit modes of the toolbar, each with its key. */
export const editModes = [
  { tool: 'shot', key: 'addShots', icon: Target },
  { tool: 'select', key: 'moveShots', icon: MousePointer },
  { tool: 'delete', key: 'deleteShots', icon: Trash },
] as const satisfies readonly { tool: Tool; key: ShortcutId; icon: unknown }[]

/** The edit modes Add, Move and Delete. */
function ToolSwitch({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { meta, storeError, tool, startTool } = ed
  const names = {
    shot: i18n._({ id: 'targetEditor.add', message: 'Add' }),
    select: i18n._({ id: 'targetEditor.move', message: 'Move' }),
    delete: i18n._({ id: 'targetEditor.delete', message: 'Delete' }),
  }
  const tips = {
    shot: i18n._({
      id: 'targetEditor.addShotsActive',
      message: 'Add ({key}): add shots to the active group by click or tap',
      values: { key: shortcutLabel('addShots') },
    }),
    select: i18n._({
      id: 'targetEditor.moveDragShotsPoints',
      message:
        'Move ({key}): drag shots, points of aim and reference points; Shift and a click selects more shots; drag the background to pan',
      values: { key: shortcutLabel('moveShots') },
    }),
    delete: i18n._({
      id: 'targetEditor.deleteShotsBox',
      message: 'Delete ({key}): remove a shot by click or tap, or the shots of the active group in a box you drag',
      values: { key: shortcutLabel('deleteShots') },
    }),
  }
  return (
    <SegmentedControl
      className="mode-switch"
      aria-label={i18n._({ id: 'targetEditor.editMode', message: 'Edit mode' })}
      // an edit before the store is read is lost when the sheet opens
      disabled={!meta.id && !storeError}
      value={editModes.some((m) => m.tool === tool) ? tool : ''}
      onChange={(v) => startTool(v as Tool)}
      data={editModes.map(({ tool: value, icon: Icon }) => ({
        value,
        label: (
          <Group component="span" display="inline-flex" gap={4} wrap="nowrap" title={tips[value]}>
            <Icon size={14} aria-hidden="true" />
            <span>{names[value]}</span>
          </Group>
        ),
      }))}
    />
  )
}

/** Undo, and Redo outside the compact tab. */
function UndoRedo({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { compact, h, setH } = ed
  return (
    <>
      <IconButton
        label={i18n._({
          id: 'targetEditor.undoShortcut',
          message: 'Undo ({shortcut})',
          values: { shortcut: shortcutLabel('undo') },
        })}
        aria-keyshortcuts={shortcutAriaKeys('undo')}
        disabled={!h.past.length}
        onClick={() => setH(undo)}
      >
        <RotateCcw />
      </IconButton>
      {!compact && (
        <IconButton
          label={i18n._({
            id: 'targetEditor.redoShortcut',
            message: 'Redo ({shortcut})',
            values: { shortcut: shortcutLabel('redo') },
          })}
          aria-keyshortcuts={shortcutAriaKeys('redo')}
          disabled={!h.future.length}
          onClick={() => setH(redo)}
        >
          <RotateCw />
        </IconButton>
      )}
    </>
  )
}

/** The Overlays popover: the switches of what the canvas draws. */
function OverlaysTool({ ed }: { ed: Ed }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  const { compact, overlays, toggleOverlay } = ed
  const overlayCount = (Object.keys(overlayNames) as Overlay[]).filter((o) => overlays[o]).length
  return (
    <ToolPopover
      ed={ed}
      p="overlays"
      tip={i18n._({
        id: 'targetEditor.overlaysOn',
        message: 'Overlays: {count, decimal} on',
        values: { count: overlayCount },
      })}
      name={i18n._({ id: 'targetEditor.overlays', message: 'Overlays' })}
      position="bottom-end"
      icon={<Eye size={16} aria-hidden="true" />}
      frame={(popover) => (
        <Indicator
          label={<span aria-hidden="true">{plainNumber(overlayCount)}</span>}
          size={14}
          offset={3}
          disabled={!overlayCount}
          color="gray"
          className="tool-indicator"
        >
          {popover}
        </Indicator>
      )}
    >
      <fieldset className="overlay-list">
        <legend className="overlay-legend">{i18n._({ id: 'targetEditor.overlays', message: 'Overlays' })}</legend>
        {(Object.keys(overlayNames) as Overlay[]).map((o) => {
          const help = overlayHelp[o]
          const title = help && t(help)
          return (
            <Checkbox
              key={o}
              label={t(overlayNames[o])}
              title={title}
              wrapperProps={{ title }}
              checked={overlays[o]}
              onChange={(e) => toggleOverlay(o, e.currentTarget.checked)}
            />
          )
        })}
      </fieldset>
      {!compact && <MarkerField ed={ed} />}
    </ToolPopover>
  )
}

/** The workbench tab's Expand and Close button. */
function ExpandButton({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { expand } = ed
  if (!expand) return null
  return (
    <IconButton
      label={
        expand.expanded
          ? i18n._({ id: 'targetEditor.close', message: 'Close' })
          : i18n._({ id: 'targetEditor.expand', message: 'Expand' })
      }
      data-expand
      onClick={() => expand.onChange(!expand.expanded)}
    >
      {expand.expanded ? <Minimize2 /> : <Maximize2 />}
    </IconButton>
  )
}

/** The editor's toolbar: sheet, photo, calibration, tools, undo and the overlays. */
export function Toolbar({ ed }: { ed: Ed }) {
  const { i18n } = useLingui()
  const { renaming, heading, exportMenu, toolbarKeys } = ed
  return (
    // oxlint-disable-next-line jsx-a11y/interactive-supports-focus -- a toolbar moves focus among its buttons (toolbarKeys); the bar itself takes none
    <div
      className="target-toolbar"
      role="toolbar"
      aria-label={i18n._({ id: 'targetEditor.targetSheetTools', message: 'Target sheet tools' })}
      onKeyDown={toolbarKeys}
    >
      {renaming ? <SheetName ed={ed} /> : <SheetSelect ed={ed} />}
      <SheetButtons ed={ed} />
      <span className="toolbar-gap" />
      <PhotoTool ed={ed} />
      <CameraButton ed={ed} />
      <PhotoInputs ed={ed} />
      <CalibrateTool ed={ed} />
      <span className="toolbar-gap" />
      <ToolSwitch ed={ed} />
      <UndoRedo ed={ed} />
      <OverlaysTool ed={ed} />
      {/* on /groups in the page bar */}
      {heading === undefined && exportMenu}
      <ExpandButton ed={ed} />
    </div>
  )
}

/** Arrow keys, Home and End move the focus along the toolbar; fields and the tool switch keep their keys. */
export const toolbarKeys = (e: KeyboardEvent<HTMLDivElement>) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
  const t = e.target as HTMLElement
  if (t.closest('input, select, textarea, [role="radiogroup"], .mantine-Popover-dropdown')) return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button, select, input[type="radio"]')].filter(
    (el) =>
      !el.closest('.mantine-Popover-dropdown') &&
      !(el as HTMLButtonElement).disabled &&
      el.getClientRects().length > 0 &&
      (el.getAttribute('type') !== 'radio' || (el as HTMLInputElement).checked),
  )
  const at = items.findIndex((el) => el === t || el.contains(t))
  if (at < 0) return
  e.preventDefault()
  const next =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? items.length - 1
        : (at + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length
  items[next]?.focus()
}
