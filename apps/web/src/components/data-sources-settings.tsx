import { useLingui } from '@lingui/react'
import { Anchor, Group, Paper, Stack, Switch, Text } from '@mantine/core'
import type { DataSet } from '@rangefoundry/schema'
import { useEffect, useState } from 'react'
import { loadEnglish, ungrouped } from '../i18n/lingui.ts'
import { dataFile } from '../lib/data-file.ts'
import { defaultSets, switchSet, useOnSets } from '../lib/data-set-choice.ts'
import type { ListedSet } from '../lib/data-sets.ts'
import englishMessages from '../locales/en/components/data-sources-settings.json' with {
  type: 'json',
}
import { licenseUrl, SourceMark } from './source-mark.tsx'

loadEnglish(englishMessages)

/** The data sets of this build, each with its switch; a set of `defaultSets` is on until switched off. */
export function DataSourcesForm({ listed }: { listed: readonly ListedSet[] }) {
  const { i18n } = useLingui()
  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        {i18n._({
          id: 'dataSources.note',
          message: "Records from other projects, converted to this app's format.",
        })}
      </Text>
      {listed.map((set) => (
        <DataSource key={set.id} set={set} />
      ))}
    </Stack>
  )
}

/** One set: its switch, its counts, license and source from its manifest. */
function DataSource({ set }: { set: ListedSet }) {
  const { i18n } = useLingui()
  const on = useOnSets().includes(set.id)
  const [manifest, setManifest] = useState<DataSet>()
  useEffect(() => {
    let live = true
    dataFile<DataSet>(`catalogue/sets/${set.id}/set`).then(
      (m) => live && setManifest(m),
      // without its manifest the set still has its switch
      () => {},
    )
    return () => {
      live = false
    }
  }, [set.id])
  return (
    <Paper withBorder p="sm">
      <Stack gap={4}>
        <Group gap="xs" wrap="nowrap">
          <SourceMark origin={set.id} sets={[set]} />
          <Switch
            label={set.title}
            labelPosition="left"
            checked={on}
            onChange={(e) => switchSet(set.id, e.currentTarget.checked)}
          />
        </Group>
        {defaultSets.includes(set.id) && (
          <Text size="sm" c="dimmed">
            {i18n._({ id: 'dataSources.onByDefault', message: 'On by default.' })}
          </Text>
        )}
        {manifest && (
          <>
            <Text size="sm">
              {i18n._(
                'dataSources.counts',
                {
                  bullets: manifest.counts.bullets,
                  powders: manifest.counts.powders,
                  makers: manifest.counts.manufacturers,
                },
                {
                  message:
                    '{bullets, plural, one {# bullet} other {# bullets}}, {powders, plural, one {# powder} other {# powders}}, {makers, plural, one {# maker} other {# makers}}',
                  formats: ungrouped,
                },
              )}
            </Text>
            <Text size="sm" c="dimmed">
              {i18n._({
                id: 'dataSources.license',
                message:
                  "License {license}. Converted to this app's record format: units and fields changed. Source at commit {commit}.",
                values: { license: manifest.license, commit: manifest.commit.slice(0, 7) },
              })}
            </Text>
            <Group gap="md">
              <Anchor href={manifest.url} target="_blank" rel="noreferrer" size="sm">
                {i18n._({ id: 'dataSources.source', message: 'The source' })}
              </Anchor>
              <Anchor
                href={licenseUrl(manifest.license)}
                target="_blank"
                rel="noreferrer"
                size="sm"
              >
                {i18n._({
                  id: 'dataSources.licenseLink',
                  message: 'License {license}',
                  values: { license: manifest.license },
                })}
              </Anchor>
            </Group>
          </>
        )}
      </Stack>
    </Paper>
  )
}
