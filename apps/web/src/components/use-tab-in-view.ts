import { useLingui } from '@lingui/react'
import { type RefObject, useEffect } from 'react'

/** Centers the selected tab of a tab list that scrolls sideways where it is wider than the page; `horizontal` false skips a vertical list, and its change to true scrolls again. */
export function useTabInView(
  list: RefObject<HTMLDivElement | null>,
  selected: string,
  horizontal = true,
) {
  const { i18n } = useLingui()
  useEffect(() => {
    const box = list.current
    const tab = box?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (horizontal && box && tab)
      box.scrollLeft = tab.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2
    // the German labels load after the page and widen the tabs
  }, [list, selected, horizontal, i18n.locale])
}
