import { useLingui } from '@lingui/react'
import { ActionIcon, Alert, Button, Checkbox, Group, Popover, Stack, Tooltip } from '@mantine/core'
import type { ConfidenceClass, UserRecord } from '@rangefoundry/schema'
import { ChevronDown, Trash } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/platform/navigation.ts'
import { type UsedKind, usePageHost } from '@/platform/page-host.tsx'
import { deleteRecords, storedRecords } from '@/platform/user-store.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { classOnly } from '../lib/confidence.ts'
import { switchSet } from '../lib/data-set-choice.ts'
import { type ListedSet, linkedOffSets } from '../lib/data-sets.ts'
import { errorText } from '../lib/error-text.ts'
import { intoParam } from '../lib/open-loads.ts'
import { workbenchHref } from '../lib/query.ts'
import { type Origin, originName, originOf, origins, readOrigins, toggleOrigin, userRecordId } from '../lib/sources.ts'
import { controlSize } from '../lib/theme.ts'
import englishMessages from '../locales/en/components/list-sources.json' with { type: 'json' }
import { AppPopover } from './app-popover.tsx'
import { confirmDialog } from './confirm.tsx'
import type { DirectoryColumn } from './directory-table.tsx'
import { ConfidenceMark } from './field-table.tsx'
import { SourceMark } from './source-mark.tsx'
import { ErrorNote } from './states.tsx'

loadEnglish(englishMessages)

/** Read after mounting (again on each `reread` and `retry`), none while the store cannot be read; `remove` asks as the File menu's list does, `read`: the store has answered once, `failed`: the last read's error text, which `retry` clears. */
export function useUserRecords(reread?: unknown) {
  const { i18n } = useLingui()
  const [records, setRecords] = useState<UserRecord[]>([])
  const [read, setRead] = useState(false)
  const [failed, setFailed] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    storedRecords().then(
      (r) => {
        if (!live) return
        setRecords(r.records)
        setRead(true)
        setFailed(undefined)
      },
      (e) => live && setFailed(errorText(e)),
    )
    return () => {
      live = false
    }
  }, [reread, attempt])
  const retry = useCallback(() => {
    setFailed(undefined)
    setAttempt((n) => n + 1)
  }, [])
  const remove = useCallback(
    async (rowId: string, rowName: string) => {
      const id = userRecordId(rowId)
      // the record's name, as the File menu's list shows it
      const name = records.find((r) => r.id === id)?.name ?? rowName
      if (
        !id ||
        !(await confirmDialog({
          title: i18n._({
            id: 'listSources.deleteAsk',
            message: 'Delete {name} from this browser? This cannot be undone.',
            values: { name },
          }),
          confirmLabel: i18n._({ id: 'listSources.delete', message: 'Delete' }),
          danger: true,
        }))
      )
        return
      try {
        await deleteRecords([id])
      } catch {
        await confirmDialog({
          title: i18n._({
            id: 'listSources.notDeleted',
            message: '{name} was not deleted: the browser refused.',
            values: { name },
          }),
          confirmLabel: i18n._({ id: 'listSources.ok', message: 'OK' }),
        })
        return
      }
      setRecords((rs) => rs.filter((r) => r.id !== id))
    },
    [records, i18n],
  )
  return [records, remove, read, failed, retry] as const
}

/** A list's note for a failed read of this browser's records: its rows of this browser are missing, Retry reads again. */
export function UserRecordsFailed({ error, onRetry }: { error: string; onRetry: () => void }) {
  const { i18n } = useLingui()
  return (
    <ErrorNote
      title={i18n._({
        id: 'listSources.readFailed',
        message: 'The records of this browser could not be read.',
      })}
      onRetry={onRetry}
    >
      {error}
    </ErrorNote>
  )
}

/** The user variants resolved against the catalogue after mounting, none until then. */
export function useResolved<V>(records: readonly UserRecord[], read: (records: readonly UserRecord[]) => Promise<V[]>) {
  const [views, setViews] = useState<V[]>([])
  useEffect(() => {
    let live = true
    read(records).then(
      (v) => live && setViews(v),
      () => {},
    )
    return () => {
      live = false
    }
  }, [records, read])
  return views
}

/** The sources that are off live in the list's URL; the last one on cannot be turned off. */
export function SourceFilter({
  src,
  counts,
  onChange,
  sources = origins,
  sets = [],
}: {
  src: string | undefined
  counts: Record<Origin, number>
  onChange: (src: string) => void
  sources?: readonly Origin[] | undefined
  /** The data sets switched on, for their names. */
  sets?: readonly ListedSet[] | undefined
}) {
  const { i18n } = useLingui()
  const shown = readOrigins(src, sources)
  const text =
    shown.length === sources.length
      ? i18n._({ id: 'listSources.all', message: 'All sources' })
      : shown.map((o) => originName(i18n, o, sets)).join(', ')
  return (
    <AppPopover position="bottom-start" trapFocus>
      <Popover.Target>
        <Button
          className="source-filter"
          data-set={shown.length < sources.length || undefined}
          variant="default"
          size={controlSize.row.button}
          aria-label={i18n._({
            id: 'listSources.button',
            message: 'Source: {text}',
            values: { text },
          })}
          aria-haspopup="dialog"
          w="9rem"
          rightSection={<ChevronDown size={12} aria-hidden="true" />}
          justify="space-between"
        >
          {text}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap={8}>
          {sources.map((o) => {
            const checked = shown.includes(o)
            const last = checked && shown.length === 1
            return (
              <Tooltip
                key={o}
                label={i18n._({
                  id: 'listSources.lastOn',
                  message: 'At least one source stays on',
                })}
                disabled={!last}
              >
                <Checkbox
                  checked={checked}
                  disabled={last}
                  label={
                    <Group component="span" justify="space-between" gap="md" wrap="nowrap">
                      {/* the filter is the legend of the row marks: each mark beside its name */}
                      <Group component="span" gap={6} wrap="nowrap">
                        <span aria-hidden="true">
                          <SourceMark origin={o} sets={sets} />
                        </span>
                        <span>{originName(i18n, o, sets)}</span>
                      </Group>
                      <span className="source-count">{counts[o] ?? 0}</span>
                    </Group>
                  }
                  onChange={() => onChange(toggleOrigin(src, o, sources))}
                />
              </Tooltip>
            )
          })}
        </Stack>
      </Popover.Dropdown>
    </AppPopover>
  )
}

/** Every row carries its source's mark (`SourceMark`): RF, Mine with its Delete (where the list deletes), or a data set's short name; a phone shows the mark in the row's facts. */
export function sourceColumn<
  T extends { id: string; origin?: Origin | undefined; confidence?: ConfidenceClass | undefined },
>(
  name: (row: T) => string,
  onDelete?: (rowId: string, name: string) => void,
  sets: readonly ListedSet[] = [],
): DirectoryColumn<T> {
  return {
    key: 'source',
    label: /*i18n*/ { id: 'listSources.column.source', message: 'Source' },
    help: /*i18n*/ {
      id: 'listSources.column.sourceHelp',
      message:
        'RF: the RangeFoundry catalog. Mine: designs saved in this browser. A data set marks its rows with its short name.',
    },
    width: '9rem',
    value: (r) => originOf(r),
    cell: (r, tabIndex) =>
      r.origin === 'user' && onDelete ? (
        <Group component="span" display="inline-flex" gap={4} wrap="nowrap">
          <SourceMark origin="user" sets={sets} />
          <DeleteRow row={r} name={name(r)} onDelete={onDelete} tabIndex={tabIndex} />
        </Group>
      ) : (
        <Marks row={r} sets={sets} />
      ),
    phone: (r) => <Marks row={r} sets={sets} />,
  }
}

/** A row's source mark and the class of its record. */
function Marks({
  row,
  sets,
}: {
  row: { origin?: Origin | undefined; confidence?: ConfidenceClass | undefined }
  sets: readonly ListedSet[]
}) {
  return (
    <Group component="span" display="inline-flex" gap={4} wrap="nowrap">
      <SourceMark origin={originOf(row)} sets={sets} />
      <ConfidenceMark confidence={classOnly(row.confidence)} />
    </Group>
  )
}

/** A shared link that asks for data sets switched off in this browser: it shows the other rows, and offers to switch them on. */
export function SetLinkAlert({
  src,
  listed,
  on,
}: {
  src: string | undefined
  listed: readonly ListedSet[]
  on: readonly ListedSet[]
}) {
  const { i18n } = useLingui()
  const off = linkedOffSets(
    src,
    listed,
    on.map((s) => s.id),
  )
  if (off.length === 0) return null
  return (
    <Stack gap="xs">
      {off.map((set) => (
        <Alert key={set.id} color="blue" variant="light">
          <Group justify="space-between" gap="xs">
            <span>
              {i18n._({
                id: 'listSources.setOff',
                message: 'This link shows records from {name}, which is off.',
                values: { name: set.title },
              })}
            </span>
            <Button size={controlSize.bar.button} variant="light" onClick={() => switchSet(set.id, true)}>
              {i18n._({ id: 'listSources.setTurnOn', message: 'Turn it on' })}
            </Button>
          </Group>
        </Alert>
      ))}
    </Stack>
  )
}

/** The data sets switched on could not be read, offline before their first visit: the list shows the other rows. */
export function SetsUnread() {
  const { i18n } = useLingui()
  return (
    <Alert color="gray" variant="light">
      {i18n._({
        id: 'listSources.setsUnread',
        message: 'The data sets could not be loaded, so their records are missing. They load once you are online.',
      })}
    </Alert>
  )
}

/** One row's Use action at desktop widths: loads the record into the open workbench load (or starts a new one). */
function UseRow({
  kind,
  row,
  name,
  shown,
  tabIndex,
}: {
  kind: UsedKind
  row: { id: string; origin?: Origin | undefined }
  name: string
  shown: string | undefined
  tabIndex: number
}) {
  const { i18n } = useLingui()
  const router = useRouter()
  const onUse = usePageHost()?.onUse
  const ref = row.origin === 'user' ? `user:${userRecordId(row.id) ?? row.id}` : row.id
  const href = shown ? `${workbenchHref(kind, ref)}&${intoParam}=open` : workbenchHref(kind, ref)
  const text = i18n._({ id: 'listSources.use', message: 'Use' })
  const label = shown
    ? i18n._({ id: 'listSources.useInThisLoad', message: 'Use {name} in this load', values: { name } })
    : i18n._({ id: 'listSources.useInWorkbench', message: 'Use {name} in workbench', values: { name } })
  return (
    <Button
      className="row-action"
      variant="subtle"
      size={controlSize.row.button}
      tabIndex={tabIndex}
      aria-label={label}
      onClick={() => (onUse ? onUse(kind, ref) : router.push(href))}
    >
      {text}
    </Button>
  )
}

/** Desktop per-row Use action column, pinned at the right edge of wide list tables (#211 S29). */
export function useInLoadColumn<T extends { id: string; origin?: Origin | undefined }>(
  kind: UsedKind,
  name: (row: T) => string,
  shown: string | undefined,
  can?: (row: T) => boolean,
): DirectoryColumn<T> {
  return {
    key: 'use',
    label: /*i18n*/ { id: 'listSources.column.use', message: 'Use' },
    width: '4.5rem',
    screenOnly: true,
    sticky: true,
    cell: (r, tabIndex) =>
      can && !can(r) ? null : <UseRow kind={kind} row={r} name={name(r)} shown={shown} tabIndex={tabIndex} />,
  }
}

/** A Mine row's Delete: in the Source column, and on a phone (where that column is hidden) at the row's end. */
export function DeleteRow({
  row,
  name,
  onDelete,
  tabIndex,
}: {
  row: { id: string }
  name: string
  onDelete: (rowId: string, name: string) => void
  tabIndex: number
}) {
  const { i18n } = useLingui()
  return (
    <Tooltip label={i18n._({ id: 'listSources.deleteRow', message: 'Delete from this browser' })}>
      <ActionIcon
        className="row-action"
        tabIndex={tabIndex}
        variant="subtle"
        color="red"
        size={controlSize.row.icon}
        aria-label={i18n._({
          id: 'listSources.deleteName',
          message: 'Delete {name}',
          values: { name },
        })}
        onClick={() => onDelete(row.id, name)}
      >
        <Trash size={14} aria-hidden="true" />
      </ActionIcon>
    </Tooltip>
  )
}
