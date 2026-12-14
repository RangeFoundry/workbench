import { useFocusTrap, useMergedRef } from '@mantine/hooks'
import { chargeLadder } from '@rangefoundry/ballistics'
import { type ComponentProps, useState } from 'react'
import { useTranslation } from '../i18n/language.ts'
import type { LadderDirection } from '../lib/seating-ladder.ts'
import { stepLabel } from '../lib/workbench.ts'
import { Loading } from './states.tsx'
import { TargetEditor } from './target-editor.tsx'
import { useDropSlope } from './use-drop-slope.ts'

/** The editor in the page's flow; Expand shows the same editor as a dialog, not mounted again, and Esc or Close returns the focus to Expand. */
export function GroupsTab({
  ladder,
  trajectoryLoad,
  ...props
}: Omit<ComponentProps<typeof TargetEditor>, 'charges' | 'stepLabels' | 'slopeAt'> & {
  /** The load the Trajectory tab starts from: the drop slope of the point of impact per charge. */
  trajectoryLoad: Parameters<typeof useDropSlope>[0]
  /** The load's charge ladder, as the API runs it; its charges label the ladder steps. */
  ladder?: { charge: number; step: number; steps: number; direction: LadderDirection } | undefined
}) {
  const { t } = useTranslation()
  let charges: number[] | undefined
  try {
    charges = ladder && chargeLadder(ladder.charge, ladder.step, ladder.steps, ladder.direction)
  } catch {}
  const slopeAt = useDropSlope(trajectoryLoad)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const [expanded, setExpanded] = useState(false)
  const trap = useFocusTrap(expanded)
  const ref = useMergedRef<HTMLDivElement>((n: HTMLDivElement | null) => setBox(n), trap)
  const close = () => {
    setExpanded(false)
    requestAnimationFrame(() => box?.querySelector<HTMLElement>('[data-expand]')?.focus())
  }
  // wait for client mount to assign the active draft's load id rather than requiring a manual Save
  if (props.load === undefined) return <Loading what="the shot groups" tab />
  return (
    <div
      ref={ref}
      className="groups-tab"
      data-expanded={expanded || undefined}
      role="presentation"
      {...(expanded && { role: 'dialog', 'aria-modal': true, 'aria-label': t('Shot groups') })}
      onKeyDown={(e) => {
        // not when the editor used the key, nor from a popover outside the box
        if (expanded && e.key === 'Escape' && !e.defaultPrevented && e.currentTarget.contains(e.target as Node)) close()
      }}
    >
      <TargetEditor
        {...props}
        charges={charges}
        slopeAt={slopeAt}
        stepLabels={charges?.map((_, i) => stepLabel(i))}
        expand={{ expanded, onChange: (on) => (on ? setExpanded(true) : close()) }}
      />
    </div>
  )
}
