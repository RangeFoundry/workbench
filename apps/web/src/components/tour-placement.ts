/** Space between the fixed top bar and a popover beside its target, px. */
const barGap = 8

/** driver.js places it after this hook and again on a scroll or resize; beside a target that starts under the fixed top bar it would cover the page actions; above or below its target, or beside one in the bar, it is left, and never moves past the window's foot. */
export function keepBelowTopBar(wrapper: HTMLElement) {
  const place = () => {
    if (!/driver-popover-side-(left|right)/.test(wrapper.className)) return
    const bars = Array.from(
      document.querySelectorAll<HTMLElement>('.astryx-app-shell-header, .mantine-AppShell-header, .page-bar'),
    ).filter((el) => el.getClientRects().length > 0)
    const bar = bars.length > 0 ? Math.max(...bars.map((el) => el.getBoundingClientRect().bottom)) : 0
    // below 75em the top bar scrolls away with the page: its foot is then above the window
    if (!bar || bar <= 0) return
    const below = Math.ceil(bar) + barGap
    const target = document.querySelector('.driver-active-element')?.getBoundingClientRect()
    if (!target || target.bottom <= below) return
    const top = Number.parseFloat(wrapper.style.top)
    const lowest = window.innerHeight - wrapper.offsetHeight - barGap
    const next = Math.min(below, lowest)
    // a whole pixel up or down: the written top reads back the same, so no further change follows
    if (Number.isNaN(top) || top >= next - 0.5) return
    wrapper.style.top = `${next}px`
  }
  new MutationObserver(place).observe(wrapper, {
    attributes: true,
    attributeFilter: ['style', 'class'],
  })
}
