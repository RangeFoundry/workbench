import type { i18n as coreI18n } from '@lingui/core'
import { Anchor, Group, Stack, Text } from '@mantine/core'
import type { DataSet } from '@rangefoundry/schema'
import { loadEnglish } from '../i18n/lingui.ts'
import { dataFile } from '../lib/data-file.ts'
import { switchSet } from '../lib/data-set-choice.ts'
import type { ListedSet } from '../lib/data-sets.ts'
import englishMessages from '../locales/en/components/confirm-data-set.json' with { type: 'json' }
import { confirmDialog } from './confirm.tsx'
import { licenseUrl } from './source-mark.tsx'

loadEnglish(englishMessages)

/** Asks before switching the data set `set` on: whose data it is, its source and license, and that nobody here has checked it. Switches it on when the user confirms; off needs no question. `i18n` words the question. */
export async function confirmDataSet(set: ListedSet, i18n: Pick<typeof coreI18n, '_'>): Promise<boolean> {
  // without its manifest the question still names the set
  const manifest = await dataFile<DataSet>(`catalogue/sets/${set.id}/set`).catch(() => undefined)
  const yes = await confirmDialog({
    title: i18n._({
      id: 'dataSources.setConfirmTitle',
      message: 'Show records of {title}?',
      values: { title: set.title },
    }),
    message: (
      <Stack gap="xs">
        <Text size="sm">
          {i18n._({
            id: 'dataSources.setConfirm',
            message:
              "These records come from {title}, not from RangeFoundry. We have not checked them: use them at your own risk, and always follow the maker's published data.",
            values: { title: set.title },
          })}
        </Text>
        {manifest && (
          <Group gap="md">
            <Anchor href={manifest.url} target="_blank" rel="noreferrer" size="sm">
              {i18n._({ id: 'dataSources.source', message: 'The source' })}
            </Anchor>
            <Anchor href={licenseUrl(manifest.license)} target="_blank" rel="noreferrer" size="sm">
              {i18n._({
                id: 'dataSources.licenseLink',
                message: 'License {license}',
                values: { license: manifest.license },
              })}
            </Anchor>
          </Group>
        )}
      </Stack>
    ),
    confirmLabel: i18n._({ id: 'dataSources.setConfirmYes', message: 'Show records' }),
  })
  if (yes) switchSet(set.id, true)
  return yes
}
