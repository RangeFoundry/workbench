import { DropdownMenuCheckboxItem, DropdownMenuDivider, DropdownMenuGroup } from '@astryxdesign/core/DropdownMenu'
import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from '../i18n/language.ts'
import {
  allSections,
  omittedSections,
  type PrintChoice,
  type PrintSection,
  parsePrintChoice,
  printSections,
  printSectionsKey,
} from '../lib/print-sections.ts'
import { storedChoice } from '../lib/stored-choice.ts'

const printChoice = storedChoice(printSectionsKey, parsePrintChoice, (c) => JSON.stringify(c))

const setSection = (key: PrintSection, on: boolean) => printChoice.set({ ...printChoice.read(), [key]: on })

/** Remembered in this browser; while mounted, `<html data-report-omit>` names those left out for the print rules. */
export function usePrintChoice(): PrintChoice {
  const choice = useSyncExternalStore(printChoice.subscribe, printChoice.read, () => allSections)
  const omit = omittedSections(choice)
  useEffect(() => {
    const html = document.documentElement
    if (omit) html.dataset.reportOmit = omit
    else delete html.dataset.reportOmit
    return () => {
      delete html.dataset.reportOmit
    }
  }, [omit])
  return choice
}

/** The Print menu's tick-boxes of the report's sections using Astryx DropdownMenuCheckboxItem. */
export function PrintSectionItems() {
  const { t } = useTranslation()
  const choice = useSyncExternalStore(printChoice.subscribe, printChoice.read, () => allSections)
  return (
    <>
      <DropdownMenuDivider />
      <DropdownMenuGroup title={t('Report sections')}>
        {printSections.map((s) => (
          <DropdownMenuCheckboxItem
            key={s.key}
            label={t(s.label)}
            value={choice[s.key]}
            onChange={(on) => setSection(s.key, on)}
          />
        ))}
      </DropdownMenuGroup>
    </>
  )
}
