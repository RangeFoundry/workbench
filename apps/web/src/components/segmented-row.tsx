import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Tooltip } from '@astryxdesign/core/Tooltip'

/** One choice of a `SegmentedRow`; with a `reason` it is unavailable. */
export interface Segment<T extends string> {
  value: T
  label: string
  reason?: string | undefined
}

/** Astryx SegmentedControl with unavailable options disabled and explained via Astryx Tooltip. */
export function SegmentedRow<T extends string>({
  legend,
  value,
  segments,
  onChange,
}: {
  /** The group's name for screen readers. */
  legend: string
  name: string
  value: T
  segments: readonly Segment<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div className="segmented-row">
      <SegmentedControl
        label={legend}
        size="sm"
        layout="fill"
        value={value}
        onChange={(next) => {
          const item = segments.find((s) => s.value === next)
          if (item && !item.reason) onChange(item.value)
        }}
      >
        {segments.map((s) => {
          const item = (
            <SegmentedControlItem key={s.value} value={s.value} label={s.label} isDisabled={Boolean(s.reason)} />
          )
          return s.reason ? (
            <Tooltip key={s.value} content={s.reason}>
              <span>{item}</span>
            </Tooltip>
          ) : (
            item
          )
        })}
      </SegmentedControl>
    </div>
  )
}
