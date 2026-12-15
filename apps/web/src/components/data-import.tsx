/** The Import dialog of data files: the preview with counts per kind and the Merge or Replace all choice, then the report. */
import { useLingui } from '@lingui/react'
import { Button, Checkbox, Group, Radio, Stack, Table, Text } from '@mantine/core'
import type { UserRecordKind } from '@rangefoundry/schema'
import { useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { plainNumber } from '../i18n/number.ts'
import { type Message, msg, type Translator } from '../i18n/translate.ts'
import type { ImportChoice, ImportPreview, KindCount, ImportReport as Report } from '../lib/data-files.ts'
import type { FileNote } from '../lib/load-file-formats.ts'
import { reasonText } from '../lib/user-data-wording.ts'
import { AppModal } from './app-modal.tsx'

type Skipped = { name: string; reason: string }[]

function SkippedFiles({ skipped }: { skipped: Skipped }) {
  const tr = useTranslation()
  const { t } = tr
  const { i18n } = useLingui()
  if (!skipped.length) return null
  return (
    <>
      <ul className="file-skipped">
        {skipped.map((s) => (
          <li key={s.name}>
            <strong>{s.name}</strong>: <span className="file-reason">{reasonText(s.reason, { ...tr, i18n })}</span>
          </li>
        ))}
      </ul>
      <p>
        {t(
          'Open or paste what Save or Copy JSON wrote. Import takes what Export all wrote. A chronograph file belongs to a load: add it in the Ladder & Chrono tab of the workbench.',
        )}
      </p>
    </>
  )
}

function Notes({ notes }: { notes: FileNote[] }) {
  const { t } = useTranslation()
  const { i18n } = useLingui()
  if (!notes.length) return null
  return (
    <ul className="file-skipped">
      {notes.map((n) => (
        <li key={n.name(t)}>
          <strong>{n.name(t)}</strong>: <span className="file-reason">{n.note(t, i18n)}</span>
        </li>
      ))}
    </ul>
  )
}

/** One row per kind of the files, in the order of `kindNames`, with the columns `columns` names. */
function KindTable<C extends string>({
  rows,
  columns,
  kindNames,
  caption,
}: {
  rows: Partial<Record<UserRecordKind, Record<C, number>>>
  columns: [C, Message][]
  kindNames: Record<UserRecordKind, Message>
  caption: string
}) {
  const { t } = useTranslation()
  const kinds = (Object.keys(kindNames) as UserRecordKind[]).filter((k) => rows[k])
  if (!kinds.length) return null
  return (
    <Table withRowBorders className="import-kinds">
      <caption className="visually-hidden">{caption}</caption>
      <Table.Thead>
        <Table.Tr>
          <Table.Th scope="col">{t('Kind')}</Table.Th>
          {columns.map(([c, label]) => (
            <Table.Th key={c} scope="col">
              {t(label)}
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {kinds.map((k) => (
          <Table.Tr key={k}>
            <Table.Th scope="row">{t(kindNames[k])}</Table.Th>
            {columns.map(([c]) => (
              <Table.Td key={c}>{plainNumber(rows[k]?.[c] ?? 0)}</Table.Td>
            ))}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

const previewColumns: [keyof KindCount, Message][] = [
  ['file', msg('In the file')],
  ['added', msg('New')],
  ['equal', msg('Already here')],
  ['changed', msg('Different')],
]

/** What the files hold against this browser, and the choice that writes them; nothing is written before Import or Replace all. */
function ImportPreviewView({
  preview,
  kindNames,
  busy,
  onImport,
  onCancel,
}: {
  preview: ImportPreview
  kindNames: Record<UserRecordKind, Message>
  busy: boolean
  onImport: (choice: ImportChoice) => void
  onCancel: () => void
}) {
  const { t, tn } = useTranslation()
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')
  const [changed, setChanged] = useState(false)
  const counts = Object.values(preview.kinds)
  const differ = counts.reduce((n, k) => n + k.changed, 0)
  const blocked = counts.reduce((n, k) => n + k.blocked, 0)
  const nothing = preview.records.length === 0 && preview.invalid.length === 0
  return (
    <Stack gap="sm">
      <SkippedFiles skipped={preview.skipped} />
      <Notes notes={preview.notes} />
      {nothing ? (
        <>
          <p>{t('Nothing to import.')}</p>
          <Group>
            <Button onClick={onCancel}>{t('Close')}</Button>
          </Group>
        </>
      ) : (
        <>
          <KindTable
            rows={preview.kinds}
            columns={previewColumns}
            kindNames={kindNames}
            caption={t('Records of the files by kind')}
          />
          {preview.invalid.length > 0 && (
            <p>
              {tn(
                preview.invalid.length,
                '{count} invalid record in the files: restored as it is where no browser record has its id.',
                '{count} invalid records in the files: restored as they are where no browser record has their id.',
              )}
            </p>
          )}
          {blocked > 0 && (
            <p>
              {tn(
                blocked,
                '{count} record is held by an invalid browser record of its id: Merge leaves it out, Replace all takes it.',
                '{count} records are held by invalid browser records of their ids: Merge leaves them out, Replace all takes them.',
              )}
            </p>
          )}
          <Radio.Group
            label={t('How to import')}
            value={mode}
            onChange={(v) => setMode(v === 'replace' ? 'replace' : 'merge')}
          >
            <Stack gap="xs" mt="xs">
              <Radio
                value="merge"
                label={t('Merge into this browser')}
                description={t('Adds the new records. Records already here stay as they are.')}
              />
              {mode === 'merge' && differ > 0 && (
                <Checkbox
                  ml="lg"
                  checked={changed}
                  onChange={(e) => setChanged(e.currentTarget.checked)}
                  label={tn(
                    differ,
                    'Also replace the {count} browser record that differs',
                    'Also replace the {count} browser records that differ',
                  )}
                />
              )}
              <Radio
                value="replace"
                label={t('Replace all')}
                description={t(
                  'This browser keeps only what the files hold: deletes {records} and {photos} that are not in them.',
                  goneWords(preview, tn),
                )}
              />
            </Stack>
          </Radio.Group>
          <Group>
            <Button
              disabled={busy}
              {...(mode === 'replace' && { color: 'red' })}
              onClick={() => onImport(mode === 'replace' ? { replace: true } : { replace: false, changed })}
            >
              {mode === 'replace' ? t('Replace all…') : t('Import')}
            </Button>
            <Button variant="default" onClick={onCancel}>
              {t('Cancel')}
            </Button>
          </Group>
        </>
      )}
    </Stack>
  )
}

/** The records and photos Replace all deletes, as counted words. */
const goneWords = (preview: ImportPreview, tn: Translator['tn']) => ({
  records: tn(preview.gone.records, '{count} record', '{count} records'),
  photos: tn(preview.gone.photos, '{count} photo', '{count} photos'),
})

/** The question before Replace all deletes, with the counts in words. */
export const replaceAllQuestion = (preview: ImportPreview, { t, tn }: Pick<Translator, 't' | 'tn'>) =>
  t(
    'Replace all deletes {records} and {photos} of this browser that the files do not hold, and writes the files over the browser copies. This cannot be undone.',
    goneWords(preview, tn),
  )

const reportColumns: ['taken', Message][] = [['taken', msg('Taken')]]

/** What the import stored, kept, deleted and left out, with the reasons. */
function ImportReportView({
  report,
  kindNames,
  onClose,
}: {
  report: Report
  kindNames: Record<UserRecordKind, Message>
  onClose: () => void
}) {
  const tr = useTranslation()
  const { t } = tr
  const said = report.said(tr)
  const nothing = report.added + report.replaced + report.equal === 0 && !said.invalid && !said.kept
  const taken = Object.fromEntries(Object.entries(report.taken).map(([k, n]) => [k, { taken: n }]))
  return (
    <Stack gap="sm">
      <p>{nothing ? t('Nothing was imported.') : said.summary}</p>
      <KindTable rows={taken} columns={reportColumns} kindNames={kindNames} caption={t('Records taken by kind')} />
      {said.invalid && <p>{said.invalid}</p>}
      {said.kept && <p>{said.kept}</p>}
      {said.held && <p>{said.held}</p>}
      <SkippedFiles skipped={report.skipped} />
      <Notes notes={report.notes} />
      <Group>
        <Button onClick={onClose}>{t('Close')}</Button>
      </Group>
    </Stack>
  )
}

/** The dialog "Import": the preview until the user imports or cancels, then the report; it does not close while the import writes. */
export function ImportDialog({
  preview,
  report,
  kindNames,
  busy,
  failure,
  onImport,
  onClose,
}: {
  preview: ImportPreview | undefined
  report: Report | undefined
  kindNames: Record<UserRecordKind, Message>
  busy: boolean
  /** Why the last Import or Replace all wrote nothing; empty for none. */
  failure: string
  onImport: (choice: ImportChoice) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <AppModal
      opened={preview !== undefined || report !== undefined}
      onClose={() => busy || onClose()}
      title={t('Import')}
    >
      {preview && (
        <ImportPreviewView preview={preview} kindNames={kindNames} busy={busy} onImport={onImport} onCancel={onClose} />
      )}
      {!preview && report && <ImportReportView report={report} kindNames={kindNames} onClose={onClose} />}
      <Text size="sm" c="var(--danger)" role="alert" mt="sm">
        {failure}
      </Text>
    </AppModal>
  )
}
