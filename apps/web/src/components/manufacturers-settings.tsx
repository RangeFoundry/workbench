import { Button, Group, Stack, Text } from '@mantine/core'
import { useCallback, useEffect, useState } from 'react'
import { deleteRecord, putRecords, storedRecords } from '@/platform/user-store.ts'
import { useTranslation } from '../i18n/language.ts'
import type { Say, Translator } from '../i18n/translate.ts'
import { errorText } from '../lib/error-text.ts'
import {
  type ManufacturerUse,
  manufacturersChanged,
  manufacturerUses,
} from '../lib/manufacturers.ts'
import { controlSize } from '../lib/theme.ts'
import { offerUndo } from './confirm.tsx'
import { ErrorNote, Loading } from './states.tsx'

/** One that nothing names is deleted at once, with Undo. */
export function ManufacturersForm() {
  const { t } = useTranslation()
  const [rows, setRows] = useState<ManufacturerUse[]>()
  const [failure, setFailure] = useState<Say>()
  const read = useCallback(
    () =>
      storedRecords().then(
        ({ records, invalid }) => {
          setFailure(undefined)
          setRows(manufacturerUses(records, invalid))
        },
        (e) => {
          setRows([])
          setFailure(
            () => (t: Translator['t']) =>
              t("The browser's records could not be read: {reason}", { reason: errorText(e) }),
          )
        },
      ),
    [],
  )
  useEffect(() => {
    void read()
  }, [read])

  async function remove({ record }: ManufacturerUse) {
    try {
      // counted again: a record saved since the list was read may name it now
      const { records, invalid } = await storedRecords()
      if (manufacturerUses(records, invalid).find((m) => m.record.id === record.id)?.uses !== 0) {
        await read()
        setFailure(
          () => (t: Translator['t']) =>
            t('{name} was not deleted: a record names it now.', { name: record.name }),
        )
        return
      }
      await deleteRecord(record.id)
    } catch (e) {
      setFailure(
        () => (t: Translator['t']) =>
          t('{name} was not deleted: {reason}', { name: record.name, reason: errorText(e) }),
      )
      return
    }
    await read()
    window.dispatchEvent(new Event(manufacturersChanged))
    offerUndo(
      (t) => t('Deleted {name} from this browser.', { name: record.name }),
      () =>
        putRecords([record])
          .then(read)
          .then(
            () => void window.dispatchEvent(new Event(manufacturersChanged)),
            (e) =>
              setFailure(
                () => (t: Translator['t']) =>
                  t('Undo of {name} failed: {reason}', { name: record.name, reason: errorText(e) }),
              ),
          ),
    )
  }

  return (
    <Stack gap="xs">
      <Text size="sm" c="dimmed">
        {t('Manufacturer names you typed that the catalogue lacks. Unused ones can be deleted.')}
      </Text>
      {failure && <ErrorNote>{failure(t)}</ErrorNote>}
      {rows === undefined ? (
        <Loading what="manufacturers" rows={2} />
      ) : rows.length === 0 ? (
        <Text size="sm">{t('No manufacturers of your own in this browser.')}</Text>
      ) : (
        <Stack component="ul" gap="xs" m={0} p={0} style={{ listStyle: 'none' }}>
          {rows.map((row) => (
            <Group component="li" key={row.record.id} justify="space-between" wrap="nowrap">
              <span>
                <Text span>{row.record.name}</Text>
                <Text span size="sm" c="dimmed">
                  {' '}
                  {row.uses === 0 ? t('unused') : t('used by {count}', { count: row.uses })}
                </Text>
              </span>
              {row.uses === 0 && (
                <Button
                  size={controlSize.row.button}
                  variant="default"
                  aria-label={t('Delete {name}', { name: row.record.name })}
                  onClick={() => void remove(row)}
                >
                  {t('Delete')}
                </Button>
              )}
            </Group>
          ))}
        </Stack>
      )}
    </Stack>
  )
}
