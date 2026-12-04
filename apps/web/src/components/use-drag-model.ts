import { useSyncExternalStore } from 'react'
import { storedChoice } from '../lib/stored-choice.ts'

export type DragModel = 'G7' | 'G1'

/** The drag model of the BC a load shows and uses, G7 unless this browser chose G1. */
const dragModel = storedChoice<DragModel>(
  'workbenchDragModel',
  (text) => (text === 'G1' ? 'G1' : 'G7'),
  String,
)

/** The choice, kept per browser, and its setter; the Bullet card's BC row and the Trajectory tab follow it. */
export function useDragModel() {
  const model = useSyncExternalStore(dragModel.subscribe, dragModel.read, () => 'G7' as const)
  return [model, dragModel.set] as const
}
