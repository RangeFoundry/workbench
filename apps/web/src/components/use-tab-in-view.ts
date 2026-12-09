import { useLingui } from '@lingui/react'
import { type RefObject, useEffect } from 'react'

/** Centers the selected tab of a tab list that scrolls sideways where it is wider than the page. */
export function useTabInView(list: RefObject<HTMLDivElement | null>, selected: string) {
  const { i18n } = useLingui()
  useEffect(() => {
    const box = list.current
    const tab = box?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (box && tab) box.scrollLeft = tab.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2
    // the German labels load after the page and widen the tabs
  }, [list, selected, i18n.locale])
}
