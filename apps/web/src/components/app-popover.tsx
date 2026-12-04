import { Popover, type PopoverProps } from '@mantine/core'

/** `min(<size>, calc(100vw - 2rem))`: a width that leaves 1rem at each side of a narrow window. */
const fitViewport = (size: string) => `min(${size}, calc(100vw - 2rem))`

/** The widths of the popovers, each by what it holds; the others take the width of their content. */
export const popoverWidth = {
  notes: 320,
  fields: 380,
  /** A result chip's change menu above the target photo: the side column's width. */
  chip: fitViewport('19rem'),
  help: fitViewport('24rem'),
  list: fitViewport('36rem'),
  table: fitViewport('760px'),
}

/** Focus returns to the trigger; not theme defaults, as Mantine's Select and Menu use `Popover` too. */
export function AppPopover(props: PopoverProps) {
  return <Popover returnFocus shadow="md" {...props} />
}
