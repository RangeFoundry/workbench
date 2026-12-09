import { useLingui } from '@lingui/react'
import {
  Box,
  Button,
  Checkbox,
  type MantineColorScheme,
  SegmentedControl,
  Stack,
  Tabs,
  Text,
  Title,
  useMantineColorScheme,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { type ReactNode, useRef } from 'react'
import { buildLine, sourceAddress } from '@/platform/build-env.ts'
import { chooseLanguage, type Language, languages, useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { useDataSets } from '../lib/data-sets.ts'
import englishMessages from '../locales/en/components/settings-sections.json' with { type: 'json' }
import { DataSourcesForm } from './data-sources-settings.tsx'
import { useInstall } from './install-button.tsx'
import { ManufacturersForm } from './manufacturers-settings.tsx'
import { RepositoryLink } from './repository-link.tsx'
import type { SettingsTab } from './settings-dialog.ts'
import { setSingleKeys, useSingleKeys } from './shortcuts.tsx'
import { UnitsForm } from './units-settings.tsx'
import { useShowAllFields } from './use-more-fields.ts'
import { useTabInView } from './use-tab-in-view.ts'
import { WorkbenchDefaultsForm } from './workbench-defaults.tsx'
import { YourDataForm } from './your-data-settings.tsx'

loadEnglish(englishMessages)

function Appearance() {
  const { colorScheme, setColorScheme } = useMantineColorScheme()
  const { i18n } = useLingui()
  return (
    <div>
      <p className="segment-label" id="settings-theme">
        {i18n._({ id: 'settingsSections.theme', message: 'Theme' })}
      </p>
      <SegmentedControl
        aria-labelledby="settings-theme"
        value={colorScheme}
        data={[
          { value: 'auto', label: i18n._({ id: 'settingsSections.system', message: 'System' }) },
          { value: 'light', label: i18n._({ id: 'settingsSections.light', message: 'Light' }) },
          { value: 'dark', label: i18n._({ id: 'settingsSections.dark', message: 'Dark' }) },
        ]}
        onChange={(v) => setColorScheme(v as MantineColorScheme)}
      />
    </div>
  )
}

/** The language of the interface, labeled by its section's title. The names are each language's own, so one can be found from any. */
function LanguageChoice() {
  const { chosen } = useTranslation()
  return (
    <SegmentedControl
      aria-labelledby="settings-language"
      value={chosen}
      data={languages.map((l) => ({
        value: l.code,
        label: <span lang={l.code}>{l.name}</span>,
      }))}
      onChange={(v) => chooseLanguage(v as Language)}
    />
  )
}

function Keyboard() {
  const on = useSingleKeys()
  const { i18n } = useLingui()
  return (
    <Checkbox
      checked={on}
      onChange={(e) => setSingleKeys(e.currentTarget.checked)}
      label={i18n._({ id: 'settingsSections.singleKeys', message: 'Single-key shortcuts' })}
      description={i18n._({
        id: 'settingsSections.singleKeysHelp',
        message:
          '? opens the shortcut list, / searches the list on a page. Shortcuts with Ctrl or Cmd always work.',
      })}
    />
  )
}

function ShowAllFields() {
  const [on, set] = useShowAllFields()
  const { i18n } = useLingui()
  return (
    <Checkbox
      mb="sm"
      checked={on}
      onChange={(e) => set(e.currentTarget.checked)}
      label={i18n._({ id: 'settingsSections.showAllFields', message: 'Show all fields' })}
      description={i18n._({
        id: 'settingsSections.showAllFieldsHelp',
        message: 'Shows every input of the load cards; More then has nothing to open.',
      })}
    />
  )
}

function Offline() {
  const install = useInstall()
  const { i18n } = useLingui()
  return (
    <Stack gap="sm" align="flex-start">
      <Text size="sm">
        {i18n._({
          id: 'settingsSections.offlineNote',
          message:
            'Offline, every page works except record pages you have not opened before. Workbench runs work for loads opened online in this browser and for your own records.',
        })}
      </Text>
      {install ? (
        <Button onClick={install}>
          {i18n._({ id: 'settingsSections.install', message: 'Install as an app' })}
        </Button>
      ) : (
        <Box component="ul" m={0} pis="1.25rem" fz="sm">
          <li>
            {i18n._({
              id: 'settingsSections.installChrome',
              message: 'Chrome, Edge: Install in the address bar or the browser menu.',
            })}
          </li>
          <li>
            {i18n._({
              id: 'settingsSections.installIos',
              message: 'Safari on iPhone and iPad: Share, then Add to Home Screen.',
            })}
          </li>
          <li>
            {i18n._({
              id: 'settingsSections.installMac',
              message: 'Safari on a Mac: File, then Add to Dock.',
            })}
          </li>
        </Box>
      )}
    </Stack>
  )
}

/** A headed block of the General tab. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Stack component="section" gap="xs" aria-labelledby={id}>
      <Title order={3} id={id}>
        {title}
      </Title>
      {children}
    </Stack>
  )
}

/** A row of tabs on a phone; loaded apart from the pages when the dialog first opens. */
export function SettingsSections({
  tab,
  onTab,
  onClose,
}: {
  tab: SettingsTab
  onTab: (t: SettingsTab) => void
  onClose: () => void
}) {
  const phone = useMediaQuery('(width < 36em)')
  const { i18n } = useLingui()
  // a build that lists no data set has no such tab
  const { listed } = useDataSets()
  const list = useRef<HTMLDivElement>(null)
  useTabInView(list, tab, phone)
  return (
    <Tabs
      value={tab}
      onChange={(t) => t && onTab(t as SettingsTab)}
      orientation={phone ? 'horizontal' : 'vertical'}
      // the panel clear of the tab list; vertical tab labels start at the left
      styles={
        phone
          ? { panel: { paddingTop: '0.75rem' } }
          : { panel: { paddingInlineStart: '1rem' }, tabLabel: { textAlign: 'left' } }
      }
    >
      <Tabs.List
        ref={list}
        aria-label={i18n._({ id: 'settingsSections.settings', message: 'Settings' })}
      >
        <Tabs.Tab value="general">
          {i18n._({ id: 'settingsSections.general', message: 'General' })}
        </Tabs.Tab>
        <Tabs.Tab value="units">
          {i18n._({ id: 'settingsSections.units', message: 'Units' })}
        </Tabs.Tab>
        <Tabs.Tab value="workbench">
          {i18n._({ id: 'settingsSections.workbench', message: 'Workbench' })}
        </Tabs.Tab>
        {listed.length > 0 && (
          <Tabs.Tab value="data-sources">
            {i18n._({ id: 'settingsSections.dataSources', message: 'Data sources' })}
          </Tabs.Tab>
        )}
      </Tabs.List>
      <Tabs.Panel value="general">
        <Stack gap="lg">
          <Section
            id="settings-appearance"
            title={i18n._({ id: 'settingsSections.appearance', message: 'Appearance' })}
          >
            <Appearance />
          </Section>
          <Section
            id="settings-language"
            title={i18n._({ id: 'settingsSections.language', message: 'Language' })}
          >
            <LanguageChoice />
          </Section>
          <Section
            id="settings-keyboard"
            title={i18n._({ id: 'settingsSections.keyboard', message: 'Keyboard' })}
          >
            <Keyboard />
          </Section>
          <Section
            id="settings-your-data"
            title={i18n._({ id: 'settingsSections.yourData', message: 'Your data' })}
          >
            <YourDataForm onNavigate={onClose} />
          </Section>
          <Section
            id="settings-offline"
            title={i18n._({ id: 'settingsSections.offline', message: 'Offline' })}
          >
            <Offline />
          </Section>
          {/* temporary home: moves with the page for the browser's own records */}
          <Section
            id="settings-manufacturers"
            title={i18n._({
              id: 'settingsSections.manufacturers',
              message: 'Manufacturers in this browser',
            })}
          >
            <ManufacturersForm />
          </Section>
          <Section
            id="settings-about"
            title={i18n._({ id: 'settingsSections.about', message: 'About' })}
          >
            <Text size="sm">{buildLine}</Text>
            <RepositoryLink url={sourceAddress} />
          </Section>
        </Stack>
      </Tabs.Panel>
      <Tabs.Panel value="units">
        <Text size="sm" c="dimmed" mb="xs">
          {i18n._({
            id: 'settingsSections.unitsNote',
            message: 'Values are stored in SI units; a change only converts the display.',
          })}
        </Text>
        <UnitsForm />
      </Tabs.Panel>
      <Tabs.Panel value="workbench">
        <ShowAllFields />
        <Text size="sm" c="dimmed" mb="xs">
          {i18n._({
            id: 'settingsSections.workbenchNote',
            message: 'New workbench loads start from these values; an open load keeps its own.',
          })}
        </Text>
        <WorkbenchDefaultsForm />
      </Tabs.Panel>
      {listed.length > 0 && (
        <Tabs.Panel value="data-sources">
          <DataSourcesForm listed={listed} />
        </Tabs.Panel>
      )}
    </Tabs>
  )
}
