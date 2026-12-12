import { useLingui } from '@lingui/react'
import {
  Box,
  Button,
  type MantineColorScheme,
  SegmentedControl,
  Stack,
  Switch,
  Tabs,
  Text,
  Title,
  useMantineColorScheme,
} from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { Database, FlaskConical, Ruler, SlidersHorizontal } from 'lucide-react'
import { type ReactNode, useRef, useSyncExternalStore } from 'react'
import { buildLine, sourceAddress } from '@/platform/build-env.ts'
import { chooseLanguage, type Language, languages, useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { useDataSets } from '../lib/data-sets.ts'
import { readAutoRun, storeAutoRun, subscribeAutoRun } from '../lib/workbench-defaults.ts'
import englishMessages from '../locales/en/components/settings-sections.json' with { type: 'json' }
import { DataSourcesForm } from './data-sources-settings.tsx'
import { useInstall } from './install-button.tsx'
import { ManufacturersForm } from './manufacturers-settings.tsx'
import { RepositoryLink } from './repository-link.tsx'
import type { SettingsTab } from './settings-dialog.ts'
import { setSingleKeys, useSingleKeys } from './shortcuts.tsx'
import { UnitsForm } from './units-settings.tsx'
import { useExpertMode } from './use-more-fields.ts'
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

/** The language of the interface, labeled by its own heading. The names are each language's own, so one can be found from any. */
function LanguageChoice() {
  const { chosen } = useTranslation()
  const { i18n } = useLingui()
  return (
    <div>
      <p className="segment-label" id="settings-language">
        {i18n._({ id: 'settingsSections.language', message: 'Language' })}
      </p>
      <SegmentedControl
        aria-labelledby="settings-language"
        value={chosen}
        data={languages.map((l) => ({
          value: l.code,
          label: <span lang={l.code}>{l.name}</span>,
        }))}
        onChange={(v) => chooseLanguage(v as Language)}
      />
    </div>
  )
}

function Keyboard() {
  const on = useSingleKeys()
  const { i18n } = useLingui()
  return (
    <Switch
      checked={on}
      onChange={(e) => setSingleKeys(e.currentTarget.checked)}
      label={i18n._({ id: 'settingsSections.singleKeys', message: 'Single-key shortcuts' })}
      description={i18n._({
        id: 'settingsSections.singleKeysHelp',
        message: '? opens the shortcut list, / searches the list on a page. Shortcuts with Ctrl or Cmd always work.',
      })}
    />
  )
}

/** Expert mode and auto-run behavior switches for the Load workbench. */
function WorkbenchBehavior() {
  const [expert, setExpert] = useExpertMode()
  const autoRun = useSyncExternalStore(subscribeAutoRun, readAutoRun, () => true)
  const { i18n } = useLingui()
  return (
    <Stack gap="md">
      <Switch
        checked={expert}
        onChange={(e) => setExpert(e.currentTarget.checked)}
        label={i18n._({ id: 'settingsSections.expertMode', message: 'Expert mode' })}
        description={i18n._({
          id: 'settingsSections.expertModeHelp',
          message: 'Shows all advanced load inputs and extra simulation readouts without opening More.',
        })}
      />
      <Switch
        checked={autoRun}
        onChange={(e) => storeAutoRun(e.currentTarget.checked)}
        label={i18n._({ id: 'settingsSections.autoRun', message: 'Run automatically' })}
        description={i18n._({
          id: 'settingsSections.autoRunHelp',
          message: 'Recomputes the simulation shortly after an input changes.',
        })}
      />
    </Stack>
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
        <Button onClick={install}>{i18n._({ id: 'settingsSections.install', message: 'Install as an app' })}</Button>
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

/** A card-grouped settings block with a clear heading and optional helper text. */
function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <Stack component="section" gap="sm" aria-labelledby={id} className="settings-card">
      <Stack gap="2xs">
        <Title order={3} id={id}>
          {title}
        </Title>
        {note && (
          <Text size="sm" c="dimmed">
            {note}
          </Text>
        )}
      </Stack>
      {children}
    </Stack>
  )
}

/** Categorized settings panels; vertical icon nav on wide screens, scrollable tab row on phones. */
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
  const { listed } = useDataSets()
  const list = useRef<HTMLDivElement>(null)
  useTabInView(list, tab, phone)
  const tabIcon = { size: 16, 'aria-hidden': true as const, focusable: false }
  return (
    <Tabs
      value={tab}
      onChange={(t) => t && onTab(t as SettingsTab)}
      orientation={phone ? 'horizontal' : 'vertical'}
      styles={
        phone
          ? { panel: { paddingTop: '0.75rem' } }
          : { panel: { paddingInlineStart: '1rem' }, tabLabel: { textAlign: 'left' } }
      }
    >
      <Tabs.List ref={list} aria-label={i18n._({ id: 'settingsSections.settings', message: 'Settings' })}>
        <Tabs.Tab value="general" leftSection={<SlidersHorizontal {...tabIcon} />}>
          {i18n._({ id: 'settingsSections.general', message: 'General' })}
        </Tabs.Tab>
        <Tabs.Tab value="units" leftSection={<Ruler {...tabIcon} />}>
          {i18n._({ id: 'settingsSections.units', message: 'Units' })}
        </Tabs.Tab>
        <Tabs.Tab value="workbench" leftSection={<FlaskConical {...tabIcon} />}>
          {i18n._({ id: 'settingsSections.workbench', message: 'Workbench' })}
        </Tabs.Tab>
        <Tabs.Tab value="data" leftSection={<Database {...tabIcon} />}>
          {i18n._({ id: 'settingsSections.data', message: 'Data' })}
        </Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="general">
        <Stack gap="md">
          <Section
            id="settings-appearance"
            title={i18n._({ id: 'settingsSections.appearanceAndLanguage', message: 'Appearance and language' })}
          >
            <div className="settings-pair">
              <Appearance />
              <LanguageChoice />
            </div>
          </Section>
          <Section id="settings-keyboard" title={i18n._({ id: 'settingsSections.keyboard', message: 'Keyboard' })}>
            <Keyboard />
          </Section>
          <Section id="settings-about" title={i18n._({ id: 'settingsSections.about', message: 'About' })}>
            <Text size="sm">{buildLine}</Text>
            <RepositoryLink url={sourceAddress} />
          </Section>
        </Stack>
      </Tabs.Panel>
      <Tabs.Panel value="units">
        <Section
          id="settings-units"
          title={i18n._({ id: 'settingsSections.units', message: 'Units' })}
          note={i18n._({
            id: 'settingsSections.unitsNote',
            message: 'Values are stored in SI units; a change only converts the display.',
          })}
        >
          <UnitsForm />
        </Section>
      </Tabs.Panel>
      <Tabs.Panel value="workbench">
        <Stack gap="md">
          <Section
            id="settings-workbench-behavior"
            title={i18n._({ id: 'settingsSections.modeAndBehavior', message: 'Mode and behavior' })}
          >
            <WorkbenchBehavior />
          </Section>
          <Section
            id="settings-workbench-defaults"
            title={i18n._({ id: 'settingsSections.loadDefaults', message: 'Load defaults' })}
            note={i18n._({
              id: 'settingsSections.workbenchNote',
              message: 'New workbench loads start from these values; an open load keeps its own.',
            })}
          >
            <WorkbenchDefaultsForm />
          </Section>
        </Stack>
      </Tabs.Panel>
      <Tabs.Panel value="data">
        <Stack gap="md">
          <Section id="settings-your-data" title={i18n._({ id: 'settingsSections.yourData', message: 'Your data' })}>
            <YourDataForm onNavigate={onClose} />
          </Section>
          {listed.length > 0 && (
            <Section
              id="settings-data-sources"
              title={i18n._({ id: 'settingsSections.dataSources', message: 'Data sources' })}
            >
              <DataSourcesForm listed={listed} />
            </Section>
          )}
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
            id="settings-offline"
            title={i18n._({ id: 'settingsSections.offlineAndApp', message: 'Offline and app' })}
          >
            <Offline />
          </Section>
        </Stack>
      </Tabs.Panel>
    </Tabs>
  )
}
