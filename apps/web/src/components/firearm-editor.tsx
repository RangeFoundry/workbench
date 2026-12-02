import { useLingui } from '@lingui/react'
import {
  ActionIcon,
  Button,
  Card,
  Checkbox,
  Group,
  NativeSelect,
  SegmentedControl,
  SimpleGrid,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core'
import type {
  Firearm,
  Optic,
  OpticConfiguration,
  OpticMount,
  QuantityValue,
} from '@rangefoundry/schema'
import { Plus, Trash, X } from 'lucide-react'
import type { Dispatch, SetStateAction } from 'react'
import { useTranslation } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { msg } from '../i18n/translate.ts'
import type { BulletSummary, CartridgeSummary } from '../lib/api-types.ts'
import { dayText } from '../lib/dates.ts'
import { fieldSi, fieldStored, freeId, storedOf } from '../lib/firearm.ts'
import {
  cylinderGapField,
  firearmFields,
  mountFields,
  opticFields,
  zeroFields,
} from '../lib/firearm-fields.ts'
import { controlSize } from '../lib/theme.ts'
import { truingSummary } from '../lib/truing-session.ts'
import type { UnitSystem } from '../lib/units.ts'
import englishMessages from '../locales/en/components/firearm-editor.json' with { type: 'json' }
import { EditorSiField } from './editor-si-field.tsx'
import { ManufacturerInput } from './manufacturer-input.tsx'
import { RecordSearch } from './record-search.tsx'
import type { useManufacturers } from './use-manufacturers.ts'

loadEnglish(englishMessages)

const rowLabel = {
  optic: /*i18n*/ { id: 'firearmEditor.opticField', message: '{label}, optic {n}' },
  mount: /*i18n*/ { id: 'firearmEditor.mountField', message: '{label}, {name} mount {n}' },
}

export const opticKinds = [
  { value: 'scope', label: msg('Scope') },
  { value: 'redDot', label: msg('Red dot') },
  { value: 'ironSights', label: msg('Iron sights') },
  { value: 'other', label: msg('Other') },
]

/** Filled in by the user; Save checks that it is a number. */
const empty = undefined as unknown as QuantityValue

/** The open firearm's editor in the tabs Firearm, Optics and Configurations. */
export function FirearmEditor({
  data,
  system,
  nameLeft,
  setNameLeft,
  setCartridgeNames,
  cartridgeName,
  setBulletNames,
  bulletName,
  manufacturers,
  patch,
  setOptic,
  setConfig,
  setMount,
  crossError,
  opticName,
  mounted,
}: {
  data: Firearm
  system: UnitSystem
  nameLeft: boolean
  setNameLeft: (left: boolean) => void
  setCartridgeNames: Dispatch<SetStateAction<Record<string, string>>>
  cartridgeName: (ref: string | undefined) => string | undefined
  setBulletNames: Dispatch<SetStateAction<Record<string, string>>>
  bulletName: (ref: string | undefined) => string | undefined
  manufacturers: ReturnType<typeof useManufacturers>
  patch: (p: Partial<Firearm>) => void
  setOptic: (i: number, p: Partial<Optic>) => void
  setConfig: (i: number, p: Partial<OpticConfiguration>) => void
  setMount: (i: number, k: number, p: Partial<OpticMount>) => void
  crossError: (...path: (string | number)[]) => string | undefined
  opticName: (id: string) => string
  mounted: (id: string) => boolean
}) {
  const { t, tn } = useTranslation()
  const { i18n } = useLingui()
  return (
    <section aria-labelledby="library-editor" className="library-editor">
      <Group gap="md" wrap="nowrap" className="page-panel-head library-head">
        <h2 id="library-editor" className="page-panel-title record-heading">
          {data.name || t('New firearm')}
        </h2>
        {data.cartridge && (
          <Group gap={0} wrap="nowrap">
            <Text c="dimmed" size="sm" truncate="end">
              {cartridgeName(data.cartridge)}
            </Text>
            <ActionIcon
              variant="subtle"
              size={controlSize.row.icon}
              aria-label={t('Clear the cartridge')}
              onClick={() => patch({ cartridge: undefined })}
            >
              <X size={14} aria-hidden="true" />
            </ActionIcon>
          </Group>
        )}
        {data.roundCount !== undefined && (
          <Text c="dimmed" size="sm">
            {data.roundCountDate
              ? t('{rounds}, as of {date}', {
                  rounds: tn(data.roundCount, '{count} round', '{count} rounds'),
                  date: dayText(data.roundCountDate),
                })
              : tn(data.roundCount, '{count} round', '{count} rounds')}
          </Text>
        )}
      </Group>
      <Tabs defaultValue="firearm">
        <Tabs.List mb="sm">
          <Tabs.Tab value="firearm">{t('Firearm')}</Tabs.Tab>
          <Tabs.Tab value="optics">{t('Optics ({count})', { count: data.optics.length })}</Tabs.Tab>
          <Tabs.Tab value="configurations">
            {t('Configurations ({count})', { count: data.configurations.length })}
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="firearm">
          <SimpleGrid
            className="firearm-grid"
            cols={{ base: 1, sm: 2 }}
            spacing="lg"
            verticalSpacing="sm"
          >
            <TextInput
              label={t('Name')}
              required
              maxLength={200}
              value={data.name}
              onChange={(e) => patch({ name: e.currentTarget.value })}
              onBlur={() => setNameLeft(true)}
              error={nameLeft && !data.name ? t('Enter a name.') : undefined}
            />
            <div className="firearm-row">
              <span className="firearm-label" aria-hidden="true">
                {t('Cartridge')}
              </span>
              <RecordSearch<CartridgeSummary>
                kind="cartridges"
                label={t('Cartridge')}
                chosen={cartridgeName(data.cartridge) ?? t('Search cartridges')}
                picked={cartridgeName(data.cartridge) !== undefined}
                describe={(c) => c.name}
                onSelect={(c) => {
                  setCartridgeNames((n) => ({ ...n, [c.id]: c.name }))
                  patch({ cartridge: `catalogue:${c.id}` })
                }}
                noneText={t('No cartridge found')}
                unreachableText={t(
                  'The database is unreachable; the cartridge can be chosen later.',
                )}
              />
            </div>
            <ManufacturerInput
              label={t('Manufacturer')}
              value={data.manufacturer}
              manufacturers={manufacturers}
              onChange={(manufacturer) => patch({ manufacturer })}
            />
            <TextInput
              label={t('Model')}
              maxLength={200}
              value={data.model ?? ''}
              onChange={(e) => patch({ model: e.currentTarget.value })}
            />
            <NativeSelect
              label={t('Kind of firearm')}
              description={t(
                'A revolver takes a cylinder gap and gets the cylinder gap note of the powder fit.',
              )}
              data={[
                { value: '', label: t('Not stated') },
                { value: 'rifle', label: t('Rifle') },
                { value: 'pistol', label: t('Pistol') },
                { value: 'revolver', label: t('Revolver') },
              ]}
              value={data.action ?? ''}
              onChange={(e) => {
                const action = (e.currentTarget.value || undefined) as Firearm['action']
                // only a revolver holds these: another action would fail the schema
                patch({
                  action,
                  ...(action !== 'revolver' && {
                    barrelLengthFrom: undefined,
                    cylinderGap: undefined,
                  }),
                })
              }}
            />
            {data.action === 'revolver' && (
              <>
                <NativeSelect
                  label={t('Barrel length measured from')}
                  description={t('From the forcing cone, the travel adds the cylinder run.')}
                  data={[
                    { value: 'breechFace', label: t('Breech face') },
                    { value: 'forcingCone', label: t('Forcing cone') },
                  ]}
                  value={data.barrelLengthFrom ?? 'breechFace'}
                  onChange={(e) =>
                    patch({
                      barrelLengthFrom:
                        e.currentTarget.value === 'forcingCone' ? 'forcingCone' : undefined,
                    })
                  }
                />
                <EditorSiField
                  spec={cylinderGapField}
                  system={system}
                  si={fieldSi(cylinderGapField, data.cylinderGap)}
                  onChange={(si) =>
                    patch({ cylinderGap: si === undefined ? undefined : storedOf('length', si) })
                  }
                />
              </>
            )}
            {firearmFields.map((spec) => (
              <EditorSiField
                key={spec.key}
                spec={spec}
                system={system}
                si={fieldSi(spec, data[spec.key])}
                onChange={(si) => patch({ [spec.key]: fieldStored(spec, si) })}
              />
            ))}
            <div className="firearm-row">
              <span className="firearm-label" aria-hidden="true">
                {t('Bullet of the lands contact')}
              </span>
              <RecordSearch<BulletSummary>
                kind="bullets"
                label={t('Bullet of the lands contact')}
                chosen={bulletName(data.landsBullet) ?? t('Search bullets')}
                picked={data.landsBullet !== undefined}
                describe={(b) => b.name}
                onSelect={(b) => {
                  setBulletNames((n) => ({ ...n, [b.id]: b.name }))
                  patch({ landsBullet: `catalogue:${b.id}` })
                }}
                noneText={t('No bullet found')}
                unreachableText={t('The database is unreachable; the bullet can be chosen later.')}
              />
            </div>
            <div className="firearm-row">
              <span className="firearm-label" id="firearm-twist-hand">
                {t('Twist direction')}
              </span>
              <SegmentedControl
                size={controlSize.row.toggle}
                aria-labelledby="firearm-twist-hand"
                value={data.twistHand}
                onChange={(v) => patch({ twistHand: v as 'right' | 'left' })}
                data={[
                  { value: 'right', label: t('Right') },
                  { value: 'left', label: t('Left') },
                ]}
              />
            </div>
            <Textarea
              className="wide"
              label={t('Chamber and other notes')}
              autosize
              minRows={1}
              maxRows={4}
              maxLength={10000}
              value={data.notes ?? ''}
              onChange={(e) => patch({ notes: e.currentTarget.value })}
            />
          </SimpleGrid>
        </Tabs.Panel>

        <Tabs.Panel value="optics">
          {data.optics.length > 0 && (
            <Table.ScrollContainer minWidth={760}>
              <Table className="firearm-table" withRowBorders={false}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t('Kind')}</Table.Th>
                    <Table.Th>{t('Name')}</Table.Th>
                    <Table.Th>{t('Turret marking')}</Table.Th>
                    <Table.Th>{t('Click value')}</Table.Th>
                    <Table.Th>{t('Turret travel')}</Table.Th>
                    <Table.Th>{t('Magnification, lowest')}</Table.Th>
                    <Table.Th>{t('Magnification, highest')}</Table.Th>
                    <Table.Th>{t('Reticle')}</Table.Th>
                    <Table.Th>
                      <span className="visually-hidden">{t('Remove')}</span>
                    </Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.optics.map((o, i) => (
                    <Table.Tr key={o.id}>
                      <Table.Td>
                        <NativeSelect
                          label={t('Kind, optic {n}', { n: i + 1 })}
                          data={opticKinds.map((k) => ({ value: k.value, label: t(k.label) }))}
                          value={o.kind}
                          onChange={(e) =>
                            setOptic(i, { kind: e.currentTarget.value as Optic['kind'] })
                          }
                        />
                      </Table.Td>
                      <Table.Td>
                        <TextInput
                          label={t('Name, optic {n}', { n: i + 1 })}
                          maxLength={200}
                          placeholder={t('Optic {n}', { n: i + 1 })}
                          value={o.name}
                          onChange={(e) => setOptic(i, { name: e.currentTarget.value })}
                        />
                      </Table.Td>
                      <Table.Td>
                        <NativeSelect
                          label={t('Turret marking, optic {n}', { n: i + 1 })}
                          data={[
                            { value: '', label: t('Not set') },
                            { value: 'mrad', label: 'mrad' },
                            { value: 'MOA', label: 'MOA' },
                          ]}
                          value={o.clickUnit ?? ''}
                          onChange={(e) =>
                            setOptic(i, {
                              clickUnit: (e.currentTarget.value || undefined) as Optic['clickUnit'],
                            })
                          }
                        />
                      </Table.Td>
                      {opticFields.map((spec) => (
                        <Table.Td key={spec.key}>
                          <EditorSiField
                            spec={{
                              ...spec,
                              label: {
                                ...rowLabel.optic,
                                values: { label: i18n._(spec.label), n: i + 1 },
                              },
                            }}
                            system={system}
                            si={fieldSi(spec, o[spec.key])}
                            onChange={(si) => setOptic(i, { [spec.key]: fieldStored(spec, si) })}
                            error={crossError('optics', i, spec.key)}
                          />
                        </Table.Td>
                      ))}
                      <Table.Td>
                        <TextInput
                          label={t('Reticle, optic {n}', { n: i + 1 })}
                          maxLength={200}
                          value={o.reticle ?? ''}
                          onChange={(e) => setOptic(i, { reticle: e.currentTarget.value })}
                        />
                      </Table.Td>
                      <Table.Td>
                        <ActionIcon
                          size={controlSize.row.icon}
                          variant="subtle"
                          color="red"
                          disabled={mounted(o.id)}
                          aria-label={
                            mounted(o.id)
                              ? t('Remove {name}, mounted in a configuration', {
                                  name: opticName(o.id),
                                })
                              : t('Remove {name}', { name: opticName(o.id) })
                          }
                          title={mounted(o.id) ? t('Mounted in a configuration') : undefined}
                          onClick={() => patch({ optics: data.optics.filter((x) => x !== o) })}
                        >
                          <Trash size={16} aria-hidden="true" />
                        </ActionIcon>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          <Button
            variant="default"
            size={controlSize.row.button}
            leftSection={<Plus size={14} aria-hidden="true" />}
            onClick={() => {
              const id = freeId(
                'o',
                data.optics.map((o) => o.id),
              )
              patch({ optics: [...data.optics, { id, kind: 'scope', name: '' }] })
            }}
          >
            {t('Add optic')}
          </Button>
        </Tabs.Panel>

        <Tabs.Panel value="configurations">
          {data.configurations.map((c, i) => {
            const title = c.name || t('Configuration {n}', { n: i + 1 })
            const mountCells = (
              specs: typeof mountFields | typeof zeroFields,
              m: OpticMount,
              k: number,
            ) =>
              specs.map((spec: (typeof specs)[number]) => (
                <Table.Td key={spec.key}>
                  <EditorSiField
                    spec={{
                      ...spec,
                      label: {
                        ...rowLabel.mount,
                        values: { label: i18n._(spec.label), name: title, n: k + 1 },
                      },
                    }}
                    system={system}
                    si={fieldSi(spec, m[spec.key])}
                    onChange={(si) => setMount(i, k, { [spec.key]: fieldStored(spec, si) })}
                  />
                </Table.Td>
              ))
            return (
              <Card key={c.id} withBorder padding="xs" mb="sm">
                <Group justify="space-between" wrap="nowrap" mb={4}>
                  <Title order={3} size="h6" m={0}>
                    {title}
                  </Title>
                  <ActionIcon
                    size={controlSize.row.icon}
                    variant="subtle"
                    color="red"
                    aria-label={t('Remove {name}', { name: title })}
                    onClick={() =>
                      patch({
                        configurations: data.configurations.filter((x) => x !== c),
                        active: data.active === c.id ? undefined : data.active,
                      })
                    }
                  >
                    <Trash size={16} aria-hidden="true" />
                  </ActionIcon>
                </Group>
                <SimpleGrid
                  className="firearm-grid"
                  cols={{ base: 1, sm: 2 }}
                  spacing="lg"
                  verticalSpacing="sm"
                >
                  <TextInput
                    label={t('Configuration name')}
                    maxLength={200}
                    value={c.name}
                    onChange={(e) => setConfig(i, { name: e.currentTarget.value })}
                  />
                  <Checkbox
                    className="firearm-check"
                    label={t('Active, on the firearm now')}
                    checked={data.active === c.id}
                    onChange={(e) => patch({ active: e.currentTarget.checked ? c.id : undefined })}
                  />
                  <TextInput
                    label={t('Mounted on')}
                    type="date"
                    value={c.mounted ?? ''}
                    onChange={(e) => setConfig(i, { mounted: e.currentTarget.value || undefined })}
                  />
                  <TextInput
                    label={t('Removed on')}
                    type="date"
                    value={c.removed ?? ''}
                    error={crossError('configurations', i, 'removed')}
                    onChange={(e) => setConfig(i, { removed: e.currentTarget.value || undefined })}
                  />
                </SimpleGrid>
                <Table.ScrollContainer minWidth={720} mt="xs">
                  <Table
                    className="firearm-table"
                    withRowBorders={false}
                    aria-label={t('Mounts of {name}', { name: title })}
                  >
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>{t('Optic')}</Table.Th>
                        <Table.Th>{t('Sight height')}</Table.Th>
                        <Table.Th>{t('Offset')}</Table.Th>
                        <Table.Th>{t('Cant')}</Table.Th>
                        <Table.Th>{t('Zero range')}</Table.Th>
                        <Table.Th>{t('Zero notes')}</Table.Th>
                        <Table.Th>
                          <span className="visually-hidden">{t('Remove')}</span>
                        </Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {c.mounts.map((m, k) => (
                        // oxlint-disable-next-line react/no-array-index-key -- mounts have no id and keep their order
                        <Table.Tr key={k}>
                          <Table.Td>
                            <NativeSelect
                              label={t('Optic, {name} mount {n}', { name: title, n: k + 1 })}
                              data={data.optics.map((o) => ({
                                value: o.id,
                                label: opticName(o.id),
                              }))}
                              value={m.optic}
                              onChange={(e) => setMount(i, k, { optic: e.currentTarget.value })}
                            />
                          </Table.Td>
                          {mountCells(mountFields, m, k)}
                          <Table.Td>
                            <TextInput
                              label={t('Zero conditions and ammunition, {name} mount {n}', {
                                name: title,
                                n: k + 1,
                              })}
                              maxLength={1000}
                              value={m.zeroNotes ?? ''}
                              onChange={(e) => setMount(i, k, { zeroNotes: e.currentTarget.value })}
                            />
                          </Table.Td>
                          <Table.Td>
                            <ActionIcon
                              size={controlSize.row.icon}
                              variant="subtle"
                              color="red"
                              disabled={c.mounts.length === 1}
                              aria-label={t('Remove {name} mount {n}', { name: title, n: k + 1 })}
                              onClick={() =>
                                setConfig(i, { mounts: c.mounts.filter((x) => x !== m) })
                              }
                            >
                              <Trash size={16} aria-hidden="true" />
                            </ActionIcon>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
                <Table.ScrollContainer minWidth={720}>
                  <Table
                    className="firearm-table"
                    withRowBorders={false}
                    aria-label={t('Zero air and drag factor of {name}', { name: title })}
                  >
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>{t('Optic')}</Table.Th>
                        {zeroFields.map((spec) => (
                          <Table.Th key={spec.key}>{i18n._(spec.label)}</Table.Th>
                        ))}
                        <Table.Th>{t('Drag factor source')}</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {c.mounts.map((m, k) => (
                        // oxlint-disable-next-line react/no-array-index-key -- mounts have no id and keep their order
                        <Table.Tr key={k}>
                          <Table.Th scope="row">{opticName(m.optic)}</Table.Th>
                          {mountCells(zeroFields, m, k)}
                          <Table.Td>
                            <TextInput
                              label={t('Drag factor source, {name} mount {n}', {
                                name: title,
                                n: k + 1,
                              })}
                              maxLength={200}
                              value={m.dragFactorSource ?? ''}
                              onChange={(e) =>
                                setMount(i, k, {
                                  dragFactorSource: e.currentTarget.value || undefined,
                                })
                              }
                            />
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
                {c.truing?.length ? (
                  <Table.ScrollContainer minWidth={720}>
                    <Table
                      className="firearm-table"
                      withRowBorders={false}
                      aria-label={t('Truing results of {name}', { name: title })}
                    >
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>{t('Stored on')}</Table.Th>
                          <Table.Th>{t('Bullet')}</Table.Th>
                          <Table.Th>{t('Strings')}</Table.Th>
                          <Table.Th>{t('Identified values')}</Table.Th>
                          <Table.Th>
                            <span className="visually-hidden">{t('Remove')}</span>
                          </Table.Th>
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {c.truing.map((entry, k) => {
                          const { strings, values } = truingSummary(entry, system, t)
                          return (
                            // oxlint-disable-next-line react/no-array-index-key -- results have no id and keep their order
                            <Table.Tr key={k}>
                              <Table.Th scope="row">{entry.date}</Table.Th>
                              <Table.Td>{entry.bullet}</Table.Td>
                              <Table.Td>{strings}</Table.Td>
                              <Table.Td>{values}</Table.Td>
                              <Table.Td>
                                <ActionIcon
                                  size={controlSize.row.icon}
                                  variant="subtle"
                                  color="red"
                                  aria-label={t('Remove truing result {n} of {name}', {
                                    name: title,
                                    n: k + 1,
                                  })}
                                  onClick={() =>
                                    setConfig(i, {
                                      truing: (c.truing ?? []).filter((x) => x !== entry),
                                    })
                                  }
                                >
                                  <Trash size={16} aria-hidden="true" />
                                </ActionIcon>
                              </Table.Td>
                            </Table.Tr>
                          )
                        })}
                      </Table.Tbody>
                    </Table>
                  </Table.ScrollContainer>
                ) : null}
                <Button
                  variant="default"
                  size={controlSize.row.button}
                  leftSection={<Plus size={14} aria-hidden="true" />}
                  disabled={c.mounts.length >= 4}
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => {
                    const optic =
                      data.optics.find((o) => !c.mounts.some((m) => m.optic === o.id)) ??
                      data.optics[0]
                    if (!optic) return
                    setConfig(i, {
                      mounts: [
                        ...c.mounts,
                        {
                          optic: optic.id,
                          sightHeight: empty,
                          zeroRange: empty,
                        },
                      ],
                    })
                  }}
                >
                  {t('Add mount')}
                </Button>
              </Card>
            )
          })}
          <Group gap="sm">
            <Button
              variant="default"
              size={controlSize.row.button}
              leftSection={<Plus size={14} aria-hidden="true" />}
              disabled={!data.optics.length}
              onClick={() => {
                const [firstOptic] = data.optics
                if (!firstOptic) return
                const id = freeId(
                  'c',
                  data.configurations.map((c) => c.id),
                )
                patch({
                  configurations: [
                    ...data.configurations,
                    {
                      id,
                      name: '',
                      mounts: [{ optic: firstOptic.id, sightHeight: empty, zeroRange: empty }],
                    },
                  ],
                  active: data.active ?? id,
                })
              }}
            >
              {t('Add configuration')}
            </Button>
            {!data.optics.length && (
              <Text size="sm" c="dimmed">
                {t('Add an optic first.')}
              </Text>
            )}
          </Group>
        </Tabs.Panel>
      </Tabs>
    </section>
  )
}
