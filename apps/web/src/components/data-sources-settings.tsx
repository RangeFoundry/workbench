import { useLingui } from '@lingui/react'
import { Anchor, Group, Paper, Stack, Switch, Text } from '@mantine/core'
import type { DataSet } from '@rangefoundry/schema'
import { useEffect, useState } from 'react'
import { loadEnglish, ungrouped } from '../i18n/lingui.ts'
import { dataFile } from '../lib/data-file.ts'
import { defaultSets, switchSet, useOnSets } from '../lib/data-set-choice.ts'
import type { ListedSet } from '../lib/data-sets.ts'
import { setShowLow, useShowLow } from '../lib/low-confidence-choice.ts'
import englishMessages from '../locales/en/components/data-sources-settings.json' with { type: 'json' }
import { confirmDialog } from './confirm.tsx'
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
      <LowConfidence />
      {listed.map((set) => (
        <DataSource key={set.id} set={set} />
      ))}
    </Stack>
  )
}

/** Whether lists, pickers and search show the records of low confidence; records that saved records name stay either way. Switching it on asks first. */
function LowConfidence() {
  const { i18n } = useLingui()
  const on = useShowLow()
  async function change(checked: boolean) {
    if (
      !checked ||
      (await confirmDialog({
        title: i18n._({ id: 'dataSources.lowConfirmTitle', message: 'Show low-confidence data?' }),
        message: (
          <Text size="sm">
            {i18n._({
              id: 'dataSources.lowConfirm',
              message:
                "Low-confidence values are uncertain: estimated, from weak sources or with a major unknown. Each one carries a warning. Results are simulations, not load data; always follow the maker's published data.",
            })}
          </Text>
        ),
        confirmLabel: i18n._({ id: 'dataSources.lowConfirmYes', message: 'Show' }),
      }))
    )
      setShowLow(checked)
  }
  return (
    <Paper withBorder p="sm">
      <Stack gap={4}>
        <Switch
          label={i18n._({ id: 'dataSources.showLow', message: 'Show low-confidence data' })}
          labelPosition="left"
          checked={on}
          onChange={(e) => void change(e.currentTarget.checked)}
        />
        <Text size="sm" c="dimmed">
          {i18n._({
            id: 'dataSources.showLowNote',
            message:
              'Off: records whose values rest on estimates or weak sources stay out of lists, pickers and search. Records you made, saved records use, or open by a link always show.',
          })}
        </Text>
      </Stack>
    </Paper>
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
  async function change(checked: boolean) {
    if (
      !checked ||
      (await confirmDialog({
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
      }))
    )
      switchSet(set.id, checked)
  }
  return (
    <Paper withBorder p="sm">
      <Stack gap={4}>
        <Group gap="xs" wrap="nowrap">
          <SourceMark origin={set.id} sets={[set]} />
          <Switch
            label={i18n._({
              id: 'dataSources.showSet',
              message: 'Show records of {title}',
              values: { title: set.title },
            })}
            labelPosition="left"
            checked={on}
            onChange={(e) => void change(e.currentTarget.checked)}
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
              <Anchor href={licenseUrl(manifest.license)} target="_blank" rel="noreferrer" size="sm">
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
