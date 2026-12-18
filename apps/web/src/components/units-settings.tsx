import type { MessageDescriptor } from '@lingui/core'
import { useLingui } from '@lingui/react'
import { Button, NativeSelect, SegmentedControl, SimpleGrid, Stack, Tooltip } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { Ruler } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { onLanguageChange } from '../i18n/language.ts'
import { loadEnglish } from '../i18n/lingui.ts'
import { type FieldSpec, type Fields, switchFields } from '../lib/field-spec.ts'
import { controlSize } from '../lib/theme.ts'
import {
  type PresetId,
  parseUnitChoice,
  presetFromLink,
  presetNames,
  presetUnitIds,
  type Quantity,
  resolveUnits,
  type UnitChoice,
  type UnitSystem,
  unitsOf,
} from '../lib/units.ts'
import englishMessages from '../locales/en/components/units-settings.json' with { type: 'json' }
import { SettingsDialog } from './settings-dialog.ts'
import { Loading } from './states.tsx'

loadEnglish(englishMessages)

/** `localStorage` key of the viewer's unit choice. */
const unitsKey = 'units'
/** `localStorage` key of the saved custom variant: kept while a preset is chosen. */
const customUnitsKey = 'units-custom'

type Units = {
  choice: UnitChoice
  system: UnitSystem
  choose: (choice: UnitChoice, options?: { saveCustom?: boolean }) => void
  /** The saved custom variant: the last choice with overrides; a preset choice keeps it. */
  custom: UnitChoice | undefined
  /** The stored or linked choice has been read (after mounting). */
  ready: boolean
}

const initial: UnitChoice = { preset: 'metric-grains', overrides: {} }

/** A context whose value never changes: a changed one made React client-render the streamed Suspense boundary of a page still waiting for its reveal, which left a hidden server copy of the page in the DOM. */
type UnitsStore = {
  get: () => Units
  /** The snapshot of the server render and of hydration. */
  server: Units
  subscribe: (listener: () => void) => () => void
}

const serverUnits: Units = {
  choice: initial,
  system: resolveUnits(initial),
  choose: () => {},
  custom: undefined,
  ready: false,
}

const UnitsContext = createContext<UnitsStore>({
  get: () => serverUnits,
  server: serverUnits,
  subscribe: () => () => {},
})

const hasOverrides = (c: UnitChoice) => Object.keys(c.overrides).length > 0

function createUnitsStore() {
  const listeners = new Set<() => void>()
  let units = serverUnits
  const set = (patch: Partial<Pick<Units, 'choice' | 'custom' | 'ready'>>) => {
    units = { ...units, ...patch, system: patch.choice ? resolveUnits(patch.choice) : units.system }
    for (const l of listeners) l()
  }
  const choose = (next: UnitChoice, options?: { saveCustom?: boolean }) => {
    const overrides: UnitChoice['overrides'] = Object.fromEntries(
      Object.entries(next.overrides).filter(([q, id]) => presetUnitIds[next.preset][q as Quantity] !== id),
    )
    const choice: UnitChoice = { preset: next.preset, overrides }
    // a choice with overrides is the custom variant: saved apart, so a preset does not lose it
    const saveCustom = options?.saveCustom !== false && hasOverrides(choice)
    set(saveCustom ? { choice, custom: choice } : { choice })
    try {
      localStorage.setItem(unitsKey, JSON.stringify(choice))
      if (saveCustom) localStorage.setItem(customUnitsKey, JSON.stringify(choice))
    } catch {}
  }
  units = { ...units, choose }
  const store: UnitsStore = {
    get: () => units,
    server: units,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return { store, set }
}

/** Server and first render use "Metric, grains"; after mounting a link's `units` (not stored), else the stored choice, else "Metric, grains" for every browser language. */
export function UnitsProvider({ children }: { children: ReactNode }) {
  const [{ store, set }] = useState(createUnitsStore)
  useEffect(() => {
    const linked = presetFromLink(new URLSearchParams(window.location.search).get('units'))
    let stored: UnitChoice | undefined
    let custom: UnitChoice | undefined
    try {
      stored = parseUnitChoice(localStorage.getItem(unitsKey))
      custom = parseUnitChoice(localStorage.getItem(customUnitsKey))
      // a choice with overrides stored before the custom variant was kept apart is that variant
      if (!custom && stored && hasOverrides(stored)) {
        custom = stored
        localStorage.setItem(customUnitsKey, JSON.stringify(custom))
      }
    } catch {}
    set({
      ready: true,
      custom,
      choice: linked ? { preset: linked, overrides: {} } : (stored ?? initial),
    })
    // a change in another tab applies here too
    const follow = (e: StorageEvent) => {
      if (e.key === customUnitsKey) set({ custom: parseUnitChoice(e.newValue) })
      if (e.key !== unitsKey) return
      const next = parseUnitChoice(e.newValue)
      set({ choice: next ?? initial })
      if (next && hasOverrides(next)) set({ custom: next })
    }
    window.addEventListener('storage', follow)
    // a change of language makes a new `UnitSystem` of the same units, so every view that formats with it (the memoised results too) writes it again in the language shown
    const unlisten = onLanguageChange(() => set({ choice: store.get().choice }))
    return () => {
      window.removeEventListener('storage', follow)
      unlisten()
    }
  }, [set, store])
  return <UnitsContext value={store}>{children}</UnitsContext>
}

const noSubscription = () => () => {}

/** Changes arrive as state updates in the lane of the effect that made them, not as `useSyncExternalStore`'s own urgent updates, which no longer batch with the mount effects' updates that a form's unit switch relies on. */
export function useUnits() {
  const s = useContext(UnitsContext)
  const first = useSyncExternalStore(noSubscription, s.get, () => s.server)
  // the store a later snapshot came from: a new store (`LengthOverride`) starts at its own live units
  const [later, setLater] = useState<{ from: UnitsStore; units: Units }>()
  useEffect(() => s.subscribe(() => setLater({ from: s, units: s.get() })), [s])
  return later?.from === s ? later.units : first
}

/** Not stored: the cartridge record's drawing unit switch, so its drawing, strip and table agree. */
export function LengthOverride({ unit, children }: { unit?: 'mm' | 'in' | undefined; children: ReactNode }) {
  const parent = useContext(UnitsContext)
  const value = useMemo(() => {
    if (unit === undefined) return parent
    // one derived snapshot per parent snapshot: useSyncExternalStore needs a stable result
    const over = (u: Units): Units => ({
      ...u,
      system: resolveUnits({ ...u.choice, overrides: { ...u.choice.overrides, length: unit } }),
    })
    let from: Units | undefined
    let to: Units
    return {
      get: () => {
        const u = parent.get()
        if (u !== from) {
          from = u
          to = over(u)
        }
        return to
      },
      server: over(parent.server),
      subscribe: parent.subscribe,
    }
  }, [parent, unit])
  return <UnitsContext value={value}>{children}</UnitsContext>
}

/** Rewrites the text of the fields whose unit changed, from their SI values. */
export function useFieldUnits(
  specs: readonly FieldSpec[],
  system: UnitSystem,
  setValues: (update: (fields: Partial<Fields>) => Fields) => void,
  /** The texts after a switch: `roundedFieldText` in the calculators. */
  text?: Parameters<typeof switchFields>[3],
) {
  const shown = useRef(system)
  useEffect(() => {
    const changed = specs.filter((s) => shown.current[s.quantity] !== system[s.quantity])
    shown.current = system
    if (changed.length > 0) setValues((fields) => switchFields(fields as Fields, changed, system, text))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs on a unit change only
  }, [system])
}

/** Quantities with a unit choice, in the order of the presets table. */
const choices: [Quantity, MessageDescriptor][] = [
  ['charge', /*i18n*/ { id: 'units.quantity.charge', message: 'Powder charge' }],
  ['mass', /*i18n*/ { id: 'units.quantity.mass', message: 'Bullet mass' }],
  ['length', /*i18n*/ { id: 'units.quantity.length', message: 'Lengths' }],
  ['twist', /*i18n*/ { id: 'units.quantity.twist', message: 'Barrel twist' }],
  ['barrelLength', /*i18n*/ { id: 'units.quantity.barrelLength', message: 'Barrel length' }],
  ['area', /*i18n*/ { id: 'units.quantity.area', message: 'Areas' }],
  ['capacity', /*i18n*/ { id: 'units.quantity.capacity', message: 'Case capacity' }],
  ['velocity', /*i18n*/ { id: 'units.quantity.velocity', message: 'Velocity' }],
  ['pressure', /*i18n*/ { id: 'units.quantity.pressure', message: 'Pressure' }],
  ['energy', /*i18n*/ { id: 'units.quantity.energy', message: 'Energy' }],
  ['temperature', /*i18n*/ { id: 'units.quantity.temperature', message: 'Temperature' }],
  ['range', /*i18n*/ { id: 'units.quantity.range', message: 'Range, distance' }],
  ['lineOfSightOffset', /*i18n*/ { id: 'units.quantity.lineOfSightOffset', message: 'Drop, windage' }],
  ['windSpeed', /*i18n*/ { id: 'units.quantity.windSpeed', message: 'Wind speed' }],
  ['altitude', /*i18n*/ { id: 'units.quantity.altitude', message: 'Altitude' }],
  ['airPressure', /*i18n*/ { id: 'units.quantity.airPressure', message: 'Air pressure' }],
  ['correction', /*i18n*/ { id: 'units.quantity.correction', message: 'Corrections' }],
  ['firearmMass', /*i18n*/ { id: 'units.quantity.firearmMass', message: 'Firearm mass' }],
]

/** The unit settings of the settings dialog: the preset, one unit per quantity and "Reset to preset"; every change is stored. */
export function UnitsForm() {
  const { choice, choose, custom, ready } = useUnits()
  const { i18n } = useLingui()
  // four segments do not fit a phone in a row
  const narrow = useMediaQuery('(width < 36em)')
  const isCustom = hasOverrides(choice)
  const set = (preset: PresetId, overrides: UnitChoice['overrides']) => choose({ preset, overrides })
  // the server cannot know the stored choice: no form showing another preset until it is read
  if (!ready) return <Loading what="the unit settings" />
  return (
    <Stack gap="sm" maw="40rem">
      <div>
        <p className="segment-label" id="units-preset">
          {i18n._({ id: 'units.preset', message: 'Preset' })}
        </p>
        <SegmentedControl
          aria-labelledby="units-preset"
          orientation={narrow ? 'vertical' : 'horizontal'}
          fullWidth={narrow}
          value={isCustom ? 'custom' : choice.preset}
          // a preset gives its own units; Custom gives back the saved custom variant
          onChange={(v) => (v === 'custom' ? custom && choose(custom) : set(v as PresetId, {}))}
          // alphabetical, the custom variant last
          data={[
            ...(Object.keys(presetNames) as PresetId[])
              .sort((a, b) => i18n._(presetNames[a]).localeCompare(i18n._(presetNames[b])))
              .map((p) => ({ value: p, label: i18n._(presetNames[p]) })),
            {
              value: 'custom',
              label: i18n._({ id: 'units.custom', message: 'Custom' }),
              disabled: !custom && !isCustom,
            },
          ]}
        />
      </div>
      <SimpleGrid minColWidth="9rem" spacing="0.75rem" verticalSpacing="0.25rem">
        {choices.map(([q, label]) => (
          <NativeSelect
            key={q}
            label={i18n._(label)}
            size={controlSize.row.input}
            value={choice.overrides[q] ?? presetUnitIds[choice.preset][q]}
            data={Object.entries(unitsOf[q]).map(([id, u]) => ({
              value: id,
              label: u.symbol,
            }))}
            onChange={(e) => set(choice.preset, { ...choice.overrides, [q]: e.currentTarget.value })}
          />
        ))}
      </SimpleGrid>
      <Button
        variant="default"
        size={controlSize.row.button}
        w="fit-content"
        disabled={!hasOverrides(choice)}
        onClick={() => set(choice.preset, {})}
      >
        {i18n._({ id: 'units.reset', message: 'Reset to preset' })}
      </Button>
    </Stack>
  )
}

/** "Units: <preset>", ", custom" with an override: the name of the Units buttons, and the preset's own. */
function useUnitsName() {
  const { choice } = useUnits()
  const { i18n } = useLingui()
  const preset = i18n._(presetNames[choice.preset])
  const name = hasOverrides(choice)
    ? i18n._({ id: 'units.nameCustom', message: 'Units: {preset}, custom', values: { preset } })
    : i18n._({ id: 'units.name', message: 'Units: {preset}', values: { preset } })
  return { name, preset }
}

/** Named "Units: <preset>", shown on hover and focus; the phone panel's row shows the whole name (page-bar.css). */
export function UnitsIconButton() {
  const open = useContext(SettingsDialog)
  const { name, preset } = useUnitsName()
  return (
    <Tooltip label={name}>
      <Button
        variant="default"
        className="units-link"
        leftSection={<Ruler size={18} aria-hidden="true" />}
        aria-label={name}
        aria-haspopup="dialog"
        onClick={() => open('units')}
      >
        <span className="units-preset">{preset}</span>
        <span className="units-full">{name}</span>
      </Button>
    </Tooltip>
  )
}
