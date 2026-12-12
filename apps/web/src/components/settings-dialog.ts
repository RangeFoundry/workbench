import { createContext } from 'react'

/** The tabs of the settings dialog. */
export type SettingsTab = 'general' | 'units' | 'workbench' | 'data'

/** Opens the settings dialog over the current page (`Providers`) on a tab, Workbench on /workbench or General elsewhere when none is given; Settings has no page of its own. */
export const SettingsDialog = createContext<(tab?: SettingsTab) => void>(() => {})
